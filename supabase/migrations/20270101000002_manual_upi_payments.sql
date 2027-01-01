create table if not exists public.datalensai_upi_payment_requests (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    plan text not null check (plan in ('pro', 'business')),
    amount integer not null check (
        (plan = 'pro' and amount = 39900)
        or (plan = 'business' and amount = 99900)
    ),
    currency text not null default 'INR' check (currency = 'INR'),
    utr text not null check (length(utr) between 6 and 64),
    utr_key text not null unique,
    status text not null default 'pending'
        check (status in ('pending', 'approved', 'rejected')),
    evidence_path text,
    evidence_mime text,
    submitted_at timestamptz not null default now(),
    reviewed_at timestamptz,
    reviewed_by uuid references auth.users (id),
    review_note text,
    subscription_start timestamptz,
    subscription_end timestamptz,
    check (
        (evidence_path is null and evidence_mime is null)
        or (
            evidence_path is not null
            and evidence_mime is not null
            and evidence_mime in ('image/png', 'image/jpeg', 'image/webp')
        )
    ),
    check (
        (status = 'pending' and reviewed_at is null and reviewed_by is null)
        or (status <> 'pending' and reviewed_at is not null and reviewed_by is not null)
    )
);

create index if not exists datalensai_upi_payment_requests_user_submitted_idx
    on public.datalensai_upi_payment_requests (user_id, submitted_at desc);
create index if not exists datalensai_upi_payment_requests_status_submitted_idx
    on public.datalensai_upi_payment_requests (status, submitted_at desc);

alter table public.datalensai_upi_payment_requests enable row level security;
drop policy if exists "Users can read their own UPI payment requests"
    on public.datalensai_upi_payment_requests;
create policy "Users can read their own UPI payment requests"
    on public.datalensai_upi_payment_requests for select
    to authenticated using (auth.uid() = user_id);
revoke all on public.datalensai_upi_payment_requests from anon, authenticated;
grant select on public.datalensai_upi_payment_requests to authenticated;

insert into storage.buckets (
    id, name, public, file_size_limit, allowed_mime_types
)
values (
    'upi-payment-evidence',
    'upi-payment-evidence',
    false,
    5242880,
    array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update set
    public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

alter table public.datalensai_subscriptions
    add column if not exists last_payment_request_id uuid
        references public.datalensai_upi_payment_requests (id);
alter table public.datalensai_subscriptions
    drop column if exists razorpay_payment_id;

create or replace function public.datalensai_get_usage()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_plan text := 'free';
    v_status text := 'inactive';
    v_usage integer := 0;
    v_limit integer;
    v_month_start timestamptz :=
        date_trunc('month', now() at time zone 'UTC') at time zone 'UTC';
    v_month_end timestamptz :=
        (date_trunc('month', now() at time zone 'UTC') + interval '1 month') at time zone 'UTC';
    v_period_end timestamptz;
    v_cancel_at_period_end boolean := false;
    v_subscription_found boolean;
begin
    if v_user_id is null then
        raise exception 'Authentication required' using errcode = '42501';
    end if;

    select s.plan, s.status, s.current_period_end, s.cancel_at_period_end
      into v_plan, v_status, v_period_end, v_cancel_at_period_end
      from public.datalensai_subscriptions s
     where s.user_id = v_user_id;
    v_subscription_found := found;

    if not v_subscription_found
       or v_plan is null
       or v_plan not in ('pro', 'business')
       or v_status not in ('active', 'trialing')
       or v_period_end <= now() then
        v_plan := 'free';
        v_status := case when v_subscription_found then 'expired' else 'inactive' end;
        v_cancel_at_period_end := false;
    elsif v_cancel_at_period_end then
        v_status := 'canceling';
    end if;

    v_limit := case v_plan
        when 'pro' then 100
        when 'business' then 500
        else 5
    end;

    select count(*)::integer into v_usage
      from public.datalensai_analysis_usage u
     where u.user_id = v_user_id
       and u.billing_month = v_month_start::date
       and u.analyzed_at >= v_month_start
       and u.analyzed_at < v_month_end;

    return jsonb_build_object(
        'plan', v_plan,
        'status', v_status,
        'usage', v_usage,
        'limit', v_limit,
        'remaining', greatest(v_limit - v_usage, 0),
        'period_start', v_month_start,
        'resets_at', v_month_end,
        'renews_at', case when v_plan = 'free' then null else v_period_end end,
        'cancel_at_period_end', v_cancel_at_period_end
    );
end;
$$;

create or replace function public.datalensai_create_upi_payment_request(
    p_id uuid,
    p_user_id uuid,
    p_plan text,
    p_utr text,
    p_evidence_path text default null,
    p_evidence_mime text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_amount integer;
    v_utr text := trim(p_utr);
    v_utr_key text;
    v_request public.datalensai_upi_payment_requests%rowtype;
begin
    if p_id is null or p_user_id is null or p_plan is null
       or p_plan not in ('pro', 'business')
       or v_utr is null
       or v_utr !~ '^[A-Za-z0-9][A-Za-z0-9-]{5,63}$' then
        raise exception 'Invalid UPI payment request' using errcode = '22023';
    end if;

    v_amount := case p_plan when 'pro' then 39900 else 99900 end;
    v_utr_key := upper(regexp_replace(v_utr, '\s+', '', 'g'));

    if (p_evidence_path is null) is distinct from (p_evidence_mime is null)
       or (p_evidence_path is not null
           and (p_evidence_path !~ ('^' || p_user_id::text || '/' || p_id::text || '/[0-9a-f-]+\.(png|jpe?g|webp)$')
                or p_evidence_mime is null
                or p_evidence_mime not in ('image/png', 'image/jpeg', 'image/webp'))) then
        raise exception 'Invalid payment evidence reference' using errcode = '22023';
    end if;

    insert into public.datalensai_upi_payment_requests (
        id, user_id, plan, amount, utr, utr_key, evidence_path, evidence_mime
    )
    values (
        p_id, p_user_id, p_plan, v_amount, v_utr, v_utr_key,
        p_evidence_path, p_evidence_mime
    )
    on conflict (utr_key) do nothing
    returning * into v_request;

    if not found then
        return jsonb_build_object('created', false, 'reason', 'duplicate_utr');
    end if;

    return jsonb_build_object(
        'created', true,
        'id', v_request.id,
        'plan', v_request.plan,
        'amount', v_request.amount,
        'currency', v_request.currency,
        'status', v_request.status,
        'submitted_at', v_request.submitted_at
    );
end;
$$;

drop trigger if exists datalensai_issue_invoice_after_capture
    on public.datalensai_payment_orders;
drop function if exists public.datalensai_issue_invoice_after_capture();

alter table public.datalensai_invoices
    alter column order_id drop not null;
alter table public.datalensai_invoices
    add column if not exists payment_request_id uuid
        references public.datalensai_upi_payment_requests (id);
create unique index if not exists datalensai_invoices_payment_request_uidx
    on public.datalensai_invoices (payment_request_id)
    where payment_request_id is not null;

create or replace function public.datalensai_review_upi_payment_request(
    p_request_id uuid,
    p_decision text,
    p_admin_user_id uuid,
    p_review_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_request public.datalensai_upi_payment_requests%rowtype;
    v_now timestamptz := now();
    v_start timestamptz;
    v_end timestamptz;
    v_invoice_number text;
    v_email text;
begin
    if p_admin_user_id is null or p_decision is null
       or p_decision not in ('approved', 'rejected')
       or length(coalesce(p_review_note, '')) > 1000 then
        raise exception 'Invalid payment review decision' using errcode = '22023';
    end if;

    select * into v_request
      from public.datalensai_upi_payment_requests
     where id = p_request_id
     for update;
    if not found then
        raise exception 'Payment request was not found' using errcode = 'P0002';
    end if;
    if v_request.status <> 'pending' then
        return jsonb_build_object(
            'updated', false,
            'status', v_request.status,
            'request_id', v_request.id
        );
    end if;

    perform 1 from auth.users where id = v_request.user_id for update;

    if p_decision = 'approved' then
        select s.current_period_end into v_end
          from public.datalensai_subscriptions s
         where s.user_id = v_request.user_id
           and s.plan = v_request.plan
           and s.status in ('active', 'trialing')
           and s.current_period_end > v_now
         for update;

        if found then
            v_start := v_end;
            v_end := v_end + interval '1 month';
        else
            v_start := v_now;
            v_end := v_now + interval '1 month';
        end if;

        update public.datalensai_upi_payment_requests
           set status = 'approved',
               reviewed_at = v_now,
               reviewed_by = p_admin_user_id,
               review_note = nullif(trim(p_review_note), ''),
               subscription_start = v_start,
               subscription_end = v_end
         where id = p_request_id;

        insert into public.datalensai_subscriptions (
            user_id, plan, status, current_period_start, current_period_end,
            cancel_at_period_end, last_payment_request_id, updated_at
        )
        values (
            v_request.user_id, v_request.plan, 'active', v_start, v_end,
            false, v_request.id, v_now
        )
        on conflict (user_id) do update set
            plan = excluded.plan,
            status = 'active',
            current_period_start = excluded.current_period_start,
            current_period_end = excluded.current_period_end,
            cancel_at_period_end = false,
            last_payment_request_id = excluded.last_payment_request_id,
            updated_at = v_now;

        select u.email into v_email
          from auth.users u
         where u.id = v_request.user_id;
        v_invoice_number :=
            'DL-' ||
            to_char(v_now at time zone 'UTC', 'YYYYMM') ||
            '-' ||
            lpad(nextval('public.datalensai_invoice_number_seq')::text, 7, '0');

        insert into public.datalensai_invoices (
            invoice_number, user_id, order_id, payment_id, payment_request_id,
            plan, amount, currency, customer_email, issued_at
        )
        values (
            v_invoice_number, v_request.user_id, null, v_request.utr, v_request.id,
            v_request.plan, v_request.amount, 'INR', v_email, v_now
        );
    else
        update public.datalensai_upi_payment_requests
           set status = 'rejected',
               reviewed_at = v_now,
               reviewed_by = p_admin_user_id,
               review_note = nullif(trim(p_review_note), '')
         where id = p_request_id;
    end if;

    return jsonb_build_object(
        'updated', true,
        'request_id', p_request_id,
        'status', p_decision,
        'plan', v_request.plan,
        'amount', v_request.amount,
        'subscription_start', v_start,
        'subscription_end', v_end
    );
end;
$$;

revoke all on function public.datalensai_create_upi_payment_request(uuid, uuid, text, text, text, text)
    from public, anon, authenticated;
revoke all on function public.datalensai_review_upi_payment_request(uuid, text, uuid, text)
    from public, anon, authenticated;
grant execute on function public.datalensai_create_upi_payment_request(uuid, uuid, text, text, text, text)
    to service_role;
grant execute on function public.datalensai_review_upi_payment_request(uuid, text, uuid, text)
    to service_role;

drop function if exists public.datalensai_capture_payment(text, text, uuid, integer, text, text, text);
drop function if exists public.datalensai_fail_payment(text, text, text);
drop function if exists public.datalensai_prepare_payment_order(uuid, text, text, integer);
drop function if exists public.datalensai_get_payment_order(text);
drop table if exists public.datalensai_webhook_events;
