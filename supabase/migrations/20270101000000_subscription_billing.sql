
create table if not exists public.datalensai_subscriptions (
    user_id uuid primary key references auth.users (id) on delete cascade,
    plan text not null check (plan in ('pro', 'business')),
    status text not null default 'active'
        check (status in ('active', 'trialing', 'cancelled')),
    current_period_start timestamptz not null,
    current_period_end timestamptz not null,
    cancel_at_period_end boolean not null default false,
    razorpay_payment_id text,
    updated_at timestamptz not null default now()
);

alter table public.datalensai_subscriptions
    add column if not exists plan text;
alter table public.datalensai_subscriptions
    add column if not exists status text;
alter table public.datalensai_subscriptions
    add column if not exists current_period_start timestamptz not null default now();
alter table public.datalensai_subscriptions
    add column if not exists current_period_end timestamptz not null default now();
alter table public.datalensai_subscriptions
    add column if not exists cancel_at_period_end boolean not null default false;
alter table public.datalensai_subscriptions
    add column if not exists razorpay_payment_id text;
alter table public.datalensai_subscriptions
    add column if not exists updated_at timestamptz not null default now();

create unique index if not exists datalensai_subscriptions_user_uidx
    on public.datalensai_subscriptions (user_id);

create table if not exists public.datalensai_analysis_usage (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users (id) on delete cascade,
    dataset_id uuid not null,
    analyzed_at timestamptz not null default now(),
    billing_month date not null
);

alter table public.datalensai_analysis_usage
    add column if not exists analyzed_at timestamptz not null default now();
alter table public.datalensai_analysis_usage
    add column if not exists dataset_id uuid;
alter table public.datalensai_analysis_usage
    add column if not exists billing_month date;

update public.datalensai_analysis_usage
   set dataset_id = gen_random_uuid()
 where dataset_id is null;

update public.datalensai_analysis_usage
   set billing_month = date_trunc('month', analyzed_at at time zone 'UTC')::date
 where billing_month is null;

alter table public.datalensai_analysis_usage
    drop constraint if exists datalensai_analysis_usage_user_id_dataset_id_key;

alter table public.datalensai_analysis_usage
    alter column dataset_id set not null;
alter table public.datalensai_analysis_usage
    alter column billing_month set not null;

create unique index if not exists datalensai_analysis_usage_dataset_month_uidx
    on public.datalensai_analysis_usage (user_id, dataset_id, billing_month);

create index if not exists datalensai_analysis_usage_month_idx
    on public.datalensai_analysis_usage (user_id, billing_month, analyzed_at);

create table if not exists public.datalensai_payment_orders (
    order_id text primary key,
    user_id uuid not null references auth.users (id) on delete cascade,
    plan text not null check (plan in ('pro', 'business')),
    amount integer not null check (amount in (39900, 99900)),
    currency text not null default 'INR' check (currency = 'INR'),
    status text not null default 'pending'
        check (status in ('pending', 'captured', 'failed')),
    payment_id text unique,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists datalensai_payment_orders_user_idx
    on public.datalensai_payment_orders (user_id, created_at desc);

create table if not exists public.datalensai_webhook_events (
    event_id text primary key,
    event_type text not null,
    received_at timestamptz not null default now()
);

alter table public.datalensai_subscriptions enable row level security;
alter table public.datalensai_analysis_usage enable row level security;
alter table public.datalensai_payment_orders enable row level security;
alter table public.datalensai_webhook_events enable row level security;

drop policy if exists "Users can read their subscription"
    on public.datalensai_subscriptions;

create policy "Users can read their subscription"
    on public.datalensai_subscriptions
    for select to authenticated
    using (auth.uid() = user_id);

drop policy if exists "Users can read their own analysis usage"
    on public.datalensai_analysis_usage;

create policy "Users can read their own analysis usage"
    on public.datalensai_analysis_usage
    for select to authenticated
    using (auth.uid() = user_id);

drop policy if exists "Users can read their own payment history"
    on public.datalensai_payment_orders;

create policy "Users can read their own payment history"
    on public.datalensai_payment_orders
    for select to authenticated
    using (auth.uid() = user_id);

revoke all on public.datalensai_subscriptions from anon, authenticated;
revoke all on public.datalensai_analysis_usage from anon, authenticated;
revoke all on public.datalensai_payment_orders from anon, authenticated;
revoke all on public.datalensai_webhook_events from anon, authenticated;

grant select on public.datalensai_subscriptions to authenticated;
grant select on public.datalensai_analysis_usage to authenticated;
grant select on public.datalensai_payment_orders to authenticated;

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
       or v_period_end <= now()
       or not exists (
           select 1
             from public.datalensai_subscriptions verified
            where verified.user_id = v_user_id
              and verified.razorpay_payment_id is not null
       ) then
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

create or replace function public.datalensai_consume_analysis(p_dataset_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_account jsonb;
    v_usage integer;
    v_limit integer;
begin
    if v_user_id is null then
        raise exception 'Authentication required' using errcode = '42501';
    end if;

    if p_dataset_id is null then
        raise exception 'Dataset id is required' using errcode = '22023';
    end if;

    perform 1 from auth.users where id = v_user_id for update;

    if exists (
        select 1 from public.datalensai_analysis_usage
         where user_id = v_user_id
           and dataset_id = p_dataset_id
           and billing_month = (
               date_trunc('month', now() at time zone 'UTC')::date
           )
    ) then
        v_account := public.datalensai_get_usage();
        return v_account || jsonb_build_object('allowed', true, 'duplicate', true);
    end if;

    v_account := public.datalensai_get_usage();
    v_usage := (v_account ->> 'usage')::integer;
    v_limit := (v_account ->> 'limit')::integer;

    if v_usage >= v_limit then
        return v_account || jsonb_build_object(
            'allowed', false,
            'duplicate', false,
            'message', 'Your monthly analysis limit has been reached. Upgrade your plan or try again next month.'
        );
    end if;

    insert into public.datalensai_analysis_usage (user_id, dataset_id, billing_month)
    values (
        v_user_id,
        p_dataset_id,
        date_trunc('month', now() at time zone 'UTC')::date
    );

    v_account := public.datalensai_get_usage();
    return v_account || jsonb_build_object('allowed', true, 'duplicate', false);
end;
$$;

create or replace function public.datalensai_prepare_payment_order(
    p_user_id uuid,
    p_order_id text,
    p_plan text,
    p_amount integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if p_plan not in ('pro', 'business')
       or p_amount <> (case p_plan when 'pro' then 39900 else 99900 end)
       or p_order_id is null or length(p_order_id) > 100 then
        raise exception 'Invalid subscription order' using errcode = '22023';
    end if;

    insert into public.datalensai_payment_orders (order_id, user_id, plan, amount)
    values (p_order_id, p_user_id, p_plan, p_amount);
end;
$$;

create or replace function public.datalensai_get_payment_order(p_order_id text)
returns jsonb
language sql
security definer
set search_path = ''
as $$
    select to_jsonb(o)
      from public.datalensai_payment_orders o
     where o.order_id = p_order_id
$$;

create or replace function public.datalensai_capture_payment(
    p_order_id text,
    p_payment_id text,
    p_user_id uuid,
    p_amount integer,
    p_currency text,
    p_event_id text default null,
    p_event_type text default 'payment.captured'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_order public.datalensai_payment_orders%rowtype;
    v_start timestamptz;
    v_end timestamptz;
begin
    select * into v_order
      from public.datalensai_payment_orders
     where order_id = p_order_id
     for update;

    if not found or v_order.user_id <> p_user_id
       or v_order.amount <> p_amount or v_order.currency <> p_currency then
        raise exception 'Payment does not match the recorded order' using errcode = '22023';
    end if;

    if v_order.status = 'captured' then
        if v_order.payment_id = p_payment_id then
            return jsonb_build_object('activated', true, 'duplicate', true);
        end if;
        raise exception 'This order was already captured with another payment' using errcode = '23505';
    end if;

    if v_order.status <> 'pending' then
        raise exception 'This payment order is not pending' using errcode = '22023';
    end if;

    if exists (
        select 1 from public.datalensai_payment_orders
         where payment_id = p_payment_id and order_id <> p_order_id
    ) then
        raise exception 'This payment was already applied to another order' using errcode = '23505';
    end if;

    if p_event_id is not null then
        insert into public.datalensai_webhook_events (event_id, event_type)
        values (p_event_id, p_event_type)
        on conflict (event_id) do nothing;

        if not found then
            return jsonb_build_object('activated', true, 'duplicate', true);
        end if;
    end if;

    update public.datalensai_payment_orders
       set status = 'captured',
           payment_id = p_payment_id,
           updated_at = now()
     where order_id = p_order_id;

    select greatest(s.current_period_end, now())
      into v_end
      from public.datalensai_subscriptions s
     where s.user_id = p_user_id
       and s.plan = v_order.plan
       and s.status in ('active', 'trialing')
       and s.current_period_end > now();

    if found then
        v_start := v_end;
        v_end := v_end + interval '1 month';
    else
        v_start := now();
        v_end := now() + interval '1 month';
    end if;

    insert into public.datalensai_subscriptions (
        user_id, plan, status, current_period_start, current_period_end,
        cancel_at_period_end, razorpay_payment_id, updated_at
    )
    values (
        p_user_id, v_order.plan, 'active', v_start, v_end,
        false, p_payment_id, now()
    )
    on conflict (user_id) do update set
        plan = excluded.plan,
        status = 'active',
        current_period_start = excluded.current_period_start,
        current_period_end = excluded.current_period_end,
        cancel_at_period_end = false,
        razorpay_payment_id = excluded.razorpay_payment_id,
        updated_at = now();

    return jsonb_build_object('activated', true, 'duplicate', false);
end;
$$;

create or replace function public.datalensai_fail_payment(
    p_order_id text,
    p_event_id text,
    p_event_type text default 'payment.failed'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
    if p_event_id is not null then
        insert into public.datalensai_webhook_events (event_id, event_type)
        values (p_event_id, p_event_type)
        on conflict (event_id) do nothing;

        if not found then
            return jsonb_build_object('updated', false, 'duplicate', true);
        end if;
    end if;

    update public.datalensai_payment_orders
       set status = 'failed', updated_at = now()
     where order_id = p_order_id and status = 'pending';

    return jsonb_build_object('updated', found, 'duplicate', false);
end;
$$;

create or replace function public.datalensai_cancel_subscription()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
begin
    if v_user_id is null then
        raise exception 'Authentication required' using errcode = '42501';
    end if;

    update public.datalensai_subscriptions
       set cancel_at_period_end = true, updated_at = now()
     where user_id = v_user_id
       and status in ('active', 'trialing')
       and current_period_end > now();

    if not found then
        raise exception 'No active subscription to cancel' using errcode = 'P0002';
    end if;

    return public.datalensai_get_usage();
end;
$$;

revoke all on function public.datalensai_get_usage() from public, anon;
revoke all on function public.datalensai_consume_analysis(uuid) from public, anon;
revoke all on function public.datalensai_prepare_payment_order(uuid, text, text, integer) from public, anon, authenticated;
revoke all on function public.datalensai_get_payment_order(text) from public, anon, authenticated;
revoke all on function public.datalensai_capture_payment(text, text, uuid, integer, text, text, text) from public, anon, authenticated;
revoke all on function public.datalensai_fail_payment(text, text, text) from public, anon, authenticated;
revoke all on function public.datalensai_cancel_subscription() from public, anon;

grant execute on function public.datalensai_get_usage() to authenticated;
grant execute on function public.datalensai_consume_analysis(uuid) to authenticated;
grant execute on function public.datalensai_cancel_subscription() to authenticated;
grant execute on function public.datalensai_prepare_payment_order(uuid, text, text, integer) to service_role;
grant execute on function public.datalensai_get_payment_order(text) to service_role;
grant execute on function public.datalensai_capture_payment(text, text, uuid, integer, text, text, text) to service_role;
grant execute on function public.datalensai_fail_payment(text, text, text) to service_role;
