create table if not exists public.datalensai_ai_chat_usage (
    user_id uuid not null references auth.users (id) on delete cascade,
    usage_month date not null,
    request_count integer not null default 0 check (request_count >= 0),
    updated_at timestamptz not null default now(),
    primary key (user_id, usage_month)
);

alter table public.datalensai_ai_chat_usage enable row level security;
revoke all on table public.datalensai_ai_chat_usage from public, anon, authenticated;

create or replace function public.datalensai_ai_chat_usage(
    p_user_id uuid,
    p_pro_monthly_cap integer,
    p_business_monthly_cap integer,
    p_reserve boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_plan text := 'free';
    v_status text;
    v_period_end timestamptz;
    v_cap integer := 0;
    v_used integer := 0;
    v_allowed boolean := false;
    v_month_start date :=
        date_trunc('month', now() at time zone 'UTC')::date;
    v_month_end timestamptz :=
        (date_trunc('month', now() at time zone 'UTC') + interval '1 month')
        at time zone 'UTC';
begin
    if coalesce(auth.role(), '') <> 'service_role' then
        raise exception 'Service role required' using errcode = '42501';
    end if;
    if p_user_id is null
       or p_pro_monthly_cap is null
       or p_business_monthly_cap is null
       or p_pro_monthly_cap < 0 or p_pro_monthly_cap > 1000
       or p_business_monthly_cap < 0 or p_business_monthly_cap > 1000 then
        raise exception 'Invalid AI chat usage request' using errcode = '22023';
    end if;

    select s.plan, s.status, s.current_period_end
      into v_plan, v_status, v_period_end
      from public.datalensai_subscriptions s
     where s.user_id = p_user_id
     for update;

    if not found
       or v_plan not in ('pro', 'business')
       or v_status not in ('active', 'trialing')
       or v_period_end <= now() then
        v_plan := 'free';
    end if;

    v_cap := case v_plan
        when 'pro' then p_pro_monthly_cap
        when 'business' then p_business_monthly_cap
        else 0
    end;

    if v_cap > 0 and p_reserve then
        insert into public.datalensai_ai_chat_usage (
            user_id, usage_month, request_count, updated_at
        )
        values (p_user_id, v_month_start, 1, now())
        on conflict (user_id, usage_month) do update
            set request_count = public.datalensai_ai_chat_usage.request_count + 1,
                updated_at = now()
            where public.datalensai_ai_chat_usage.request_count < v_cap
        returning request_count into v_used;

        if found then
            v_allowed := true;
        else
            select coalesce(u.request_count, 0)
              into v_used
              from public.datalensai_ai_chat_usage u
             where u.user_id = p_user_id
               and u.usage_month = v_month_start;
            v_allowed := false;
        end if;
    else
        select coalesce(u.request_count, 0)
          into v_used
          from public.datalensai_ai_chat_usage u
         where u.user_id = p_user_id
           and u.usage_month = v_month_start;
        if not found then
            v_used := 0;
        end if;
        v_allowed := v_cap > 0 and v_used < v_cap;
    end if;

    return jsonb_build_object(
        'plan', v_plan,
        'used', v_used,
        'limit', v_cap,
        'remaining', greatest(v_cap - v_used, 0),
        'allowed', v_allowed,
        'resets_at', v_month_end
    );
end;
$$;

revoke all on function public.datalensai_ai_chat_usage(uuid, integer, integer, boolean)
    from public, anon, authenticated, service_role;
grant execute on function public.datalensai_ai_chat_usage(uuid, integer, integer, boolean)
    to service_role;
