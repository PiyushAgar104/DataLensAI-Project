create table if not exists public.datalensai_dataset_history (
    user_id uuid not null references auth.users (id) on delete cascade,
    dataset_id uuid not null,
    name text not null,
    profile jsonb not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (user_id, dataset_id),
    check (jsonb_typeof(profile) = 'object')
);

create index if not exists datalensai_dataset_history_user_created_idx
    on public.datalensai_dataset_history (user_id, created_at desc);

alter table public.datalensai_dataset_history enable row level security;
drop policy if exists "Users can read their own dataset history"
    on public.datalensai_dataset_history;
create policy "Users can read their own dataset history"
    on public.datalensai_dataset_history for select
    to authenticated using (auth.uid() = user_id);
revoke all on public.datalensai_dataset_history from anon, authenticated;
grant select on public.datalensai_dataset_history to authenticated;

create or replace function public.datalensai_consume_analysis_with_history(
    p_dataset_id uuid,
    p_name text,
    p_profile jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_result jsonb;
    v_saved boolean := false;
begin
    if v_user_id is null then
        raise exception 'Authentication required' using errcode = '42501';
    end if;
    if p_name is null or length(trim(p_name)) = 0 or length(p_name) > 500
       or p_profile is null or jsonb_typeof(p_profile) <> 'object'
       or octet_length(p_profile::text) > 2000000 then
        raise exception 'Invalid dataset history record' using errcode = '22023';
    end if;

    v_result := public.datalensai_consume_analysis(p_dataset_id);
    if coalesce((v_result ->> 'allowed')::boolean, false)
       and v_result ->> 'plan' in ('pro', 'business') then
        insert into public.datalensai_dataset_history (
            user_id, dataset_id, name, profile, updated_at
        )
        values (v_user_id, p_dataset_id, trim(p_name), p_profile, now())
        on conflict (user_id, dataset_id) do update set
            name = excluded.name,
            profile = excluded.profile,
            updated_at = now();
        v_saved := true;
    end if;

    return v_result || jsonb_build_object('history_persisted', v_saved);
end;
$$;

create table if not exists public.datalensai_saved_reports (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    dataset_id uuid not null,
    title text not null check (length(title) between 1 and 160),
    report_data jsonb not null check (jsonb_typeof(report_data) = 'object'),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists datalensai_saved_reports_user_created_idx
    on public.datalensai_saved_reports (user_id, created_at desc);

alter table public.datalensai_saved_reports enable row level security;
drop policy if exists "Users can read their own saved reports"
    on public.datalensai_saved_reports;
create policy "Users can read their own saved reports"
    on public.datalensai_saved_reports for select
    to authenticated using (auth.uid() = user_id);
revoke all on public.datalensai_saved_reports from anon, authenticated;
grant select on public.datalensai_saved_reports to authenticated;

create or replace function public.datalensai_save_report(
    p_dataset_id uuid,
    p_title text,
    p_report_data jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_report_id uuid;
    v_usage jsonb;
begin
    if v_user_id is null then
        raise exception 'Authentication required' using errcode = '42501';
    end if;

    v_usage := public.datalensai_get_usage();
    if v_usage ->> 'plan' not in ('pro', 'business') then
        raise exception 'Saved reports require Pro or Business' using errcode = '42501';
    end if;
    if not exists (
        select 1
          from public.datalensai_dataset_history h
         where h.user_id = v_user_id
           and h.dataset_id = p_dataset_id
    ) then
        raise exception 'Dataset was not found' using errcode = 'P0002';
    end if;
    if p_title is null or length(trim(p_title)) = 0 or length(p_title) > 160
       or p_report_data is null or jsonb_typeof(p_report_data) <> 'object'
       or octet_length(p_report_data::text) > 2000000 then
        raise exception 'Invalid saved report' using errcode = '22023';
    end if;

    insert into public.datalensai_saved_reports (
        user_id, dataset_id, title, report_data
    )
    values (v_user_id, p_dataset_id, trim(p_title), p_report_data)
    returning id into v_report_id;

    return jsonb_build_object('id', v_report_id, 'title', trim(p_title));
end;
$$;

create or replace function public.datalensai_delete_saved_report(p_report_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_usage jsonb;
begin
    if v_user_id is null then
        raise exception 'Authentication required' using errcode = '42501';
    end if;
    v_usage := public.datalensai_get_usage();
    if v_usage ->> 'plan' not in ('pro', 'business') then
        raise exception 'Saved reports require Pro or Business' using errcode = '42501';
    end if;

    delete from public.datalensai_saved_reports
     where id = p_report_id and user_id = v_user_id;
    return jsonb_build_object('deleted', found);
end;
$$;

create sequence if not exists public.datalensai_invoice_number_seq;
revoke all on sequence public.datalensai_invoice_number_seq from public, anon, authenticated;

create table if not exists public.datalensai_invoices (
    invoice_number text primary key,
    user_id uuid not null references auth.users (id) on delete cascade,
    order_id text not null unique references public.datalensai_payment_orders (order_id),
    payment_id text not null,
    plan text not null check (plan in ('pro', 'business')),
    amount integer not null check (amount in (39900, 99900)),
    currency text not null check (currency = 'INR'),
    customer_email text,
    issued_at timestamptz not null default now()
);

create index if not exists datalensai_invoices_user_issued_idx
    on public.datalensai_invoices (user_id, issued_at desc);

alter table public.datalensai_invoices enable row level security;
drop policy if exists "Users can read their own invoices"
    on public.datalensai_invoices;
create policy "Users can read their own invoices"
    on public.datalensai_invoices for select
    to authenticated using (auth.uid() = user_id);
revoke all on public.datalensai_invoices from anon, authenticated;
grant select on public.datalensai_invoices to authenticated;

create or replace function public.datalensai_issue_invoice_after_capture()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_email text;
    v_invoice_number text;
begin
    if old.status = 'captured' or new.status <> 'captured' then
        return new;
    end if;

    select u.email into v_email
      from auth.users u
     where u.id = new.user_id;

    v_invoice_number :=
        'DL-' ||
        to_char(now() at time zone 'UTC', 'YYYYMM') ||
        '-' ||
        lpad(nextval('public.datalensai_invoice_number_seq')::text, 7, '0');

    insert into public.datalensai_invoices (
        invoice_number, user_id, order_id, payment_id, plan,
        amount, currency, customer_email
    )
    values (
        v_invoice_number, new.user_id, new.order_id, new.payment_id, new.plan,
        new.amount, new.currency, v_email
    )
    on conflict (order_id) do nothing;

    return new;
end;
$$;

drop trigger if exists datalensai_issue_invoice_after_capture
    on public.datalensai_payment_orders;
create trigger datalensai_issue_invoice_after_capture
    after update of status on public.datalensai_payment_orders
    for each row
    when (old.status is distinct from new.status and new.status = 'captured')
    execute function public.datalensai_issue_invoice_after_capture();

revoke all on function public.datalensai_consume_analysis_with_history(uuid, text, jsonb) from public, anon;
revoke all on function public.datalensai_save_report(uuid, text, jsonb) from public, anon;
revoke all on function public.datalensai_delete_saved_report(uuid) from public, anon;
revoke all on function public.datalensai_issue_invoice_after_capture() from public, anon, authenticated;

grant execute on function public.datalensai_consume_analysis_with_history(uuid, text, jsonb) to authenticated;
grant execute on function public.datalensai_save_report(uuid, text, jsonb) to authenticated;
grant execute on function public.datalensai_delete_saved_report(uuid) to authenticated;
