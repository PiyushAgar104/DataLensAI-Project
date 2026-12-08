create table if not exists public.user_profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    email text,
    full_name text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.datasets (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    name text not null,
    created_at timestamptz not null default now(),
    unique (id, user_id)
);

create table if not exists public.dataset_files (
    id uuid primary key default gen_random_uuid(),
    dataset_id uuid not null,
    user_id uuid not null references auth.users(id) on delete cascade,
    storage_path text not null unique,
    original_name text not null,
    content_type text not null,
    file_size bigint not null check (file_size >= 0),
    created_at timestamptz not null default now(),
    foreign key (dataset_id, user_id)
        references public.datasets(id, user_id) on delete cascade
);

create table if not exists public.analysis_history (
    id uuid primary key default gen_random_uuid(),
    dataset_id uuid,
    user_id uuid not null references auth.users(id) on delete cascade,
    event_type text not null,
    question text not null default '',
    answer jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    foreign key (dataset_id, user_id)
        references public.datasets(id, user_id) on delete cascade
);

create index if not exists datasets_user_created_idx
    on public.datasets (user_id, created_at desc);
create index if not exists dataset_files_owner_dataset_idx
    on public.dataset_files (user_id, dataset_id);
create index if not exists analysis_history_owner_created_idx
    on public.analysis_history (user_id, created_at desc);

grant select, insert, update, delete
    on public.user_profiles, public.datasets, public.dataset_files, public.analysis_history
    to authenticated;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists user_profiles_updated_at on public.user_profiles;
create trigger user_profiles_updated_at
    before update on public.user_profiles
    for each row execute function public.set_updated_at();

create or replace function public.create_user_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.user_profiles as profile (id, email, full_name)
    values (
        new.id,
        new.email,
        coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')
    )
    on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(excluded.full_name, profile.full_name);
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.create_user_profile();

alter table public.user_profiles enable row level security;
alter table public.datasets enable row level security;
alter table public.dataset_files enable row level security;
alter table public.analysis_history enable row level security;

drop policy if exists "Users read own profile" on public.user_profiles;
create policy "Users read own profile" on public.user_profiles
    for select to authenticated using (id = (select auth.uid()));
drop policy if exists "Users insert own profile" on public.user_profiles;
create policy "Users insert own profile" on public.user_profiles
    for insert to authenticated with check (id = (select auth.uid()));
drop policy if exists "Users update own profile" on public.user_profiles;
create policy "Users update own profile" on public.user_profiles
    for update to authenticated using (id = (select auth.uid()))
    with check (id = (select auth.uid()));

drop policy if exists "Users manage own datasets" on public.datasets;
create policy "Users manage own datasets" on public.datasets
    for all to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()));

drop policy if exists "Users manage own dataset files" on public.dataset_files;
create policy "Users manage own dataset files" on public.dataset_files
    for all to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()));

drop policy if exists "Users manage own analysis history" on public.analysis_history;
create policy "Users manage own analysis history" on public.analysis_history
    for all to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public)
values ('datasets', 'datasets', false)
on conflict (id) do update set public = false;

drop policy if exists "Users read own dataset files" on storage.objects;
create policy "Users read own dataset files" on storage.objects
    for select to authenticated
    using (
        bucket_id = 'datasets'
        and (storage.foldername(name))[1] = (select auth.uid())::text
    );
drop policy if exists "Users upload own dataset files" on storage.objects;
create policy "Users upload own dataset files" on storage.objects
    for insert to authenticated
    with check (
        bucket_id = 'datasets'
        and (storage.foldername(name))[1] = (select auth.uid())::text
    );
drop policy if exists "Users delete own dataset files" on storage.objects;
create policy "Users delete own dataset files" on storage.objects
    for delete to authenticated
    using (
        bucket_id = 'datasets'
        and (storage.foldername(name))[1] = (select auth.uid())::text
    );
