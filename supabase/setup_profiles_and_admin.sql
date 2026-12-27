-- ============================================================================
-- Tatable: Hızlı Giriş Profilleri, Üye Dizini ve Admin Yetkilendirme Kurulumu
-- (Supabase veritabanına apply_migration ile uygulandı)
-- ============================================================================

-- 1. actual_salaries tablosuna brüt ve net sütunlarını ekle
alter table public.actual_salaries
    add column if not exists gross_amount numeric,
    add column if not exists net_amount numeric;

-- 2. Mesai ve maaş tablolarında sıkı RLS (TO authenticated + USING + WITH CHECK)
drop policy if exists "Users can crud their own shifts" on public.shifts;
create policy "Users can crud their own shifts"
    on public.shifts
    for all
    to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

drop policy if exists "Users can crud their own salaries" on public.actual_salaries;
create policy "Users can crud their own salaries"
    on public.actual_salaries
    for all
    to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

drop policy if exists "Users can crud their own templates" on public.shift_templates;
create policy "Users can crud their own templates"
    on public.shift_templates
    for all
    to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

drop policy if exists "Users can crud their own goals" on public.attendance_goals;
create policy "Users can crud their own goals"
    on public.attendance_goals
    for all
    to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

-- 3. Hızlı Giriş Profilleri Tablosu (Yalnızca atakandal@hotmail.com yönetir)
create table if not exists public.quick_profiles (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    email text not null unique,
    color text not null default 'bg-indigo-500',
    sort_order integer not null default 0,
    created_at timestamptz not null default now()
);

create index if not exists quick_profiles_sort_order_idx
    on public.quick_profiles (sort_order, created_at);

alter table public.quick_profiles enable row level security;

grant select on public.quick_profiles to anon, authenticated;
grant insert, update, delete on public.quick_profiles to authenticated;

drop policy if exists "quick_profiles_public_read" on public.quick_profiles;
create policy "quick_profiles_public_read"
    on public.quick_profiles
    for select
    to anon, authenticated
    using (true);

drop policy if exists "quick_profiles_admin_insert" on public.quick_profiles;
create policy "quick_profiles_admin_insert"
    on public.quick_profiles
    for insert
    to authenticated
    with check ((select lower(auth.jwt() ->> 'email')) = 'atakandal@hotmail.com');

drop policy if exists "quick_profiles_admin_update" on public.quick_profiles;
create policy "quick_profiles_admin_update"
    on public.quick_profiles
    for update
    to authenticated
    using ((select lower(auth.jwt() ->> 'email')) = 'atakandal@hotmail.com')
    with check ((select lower(auth.jwt() ->> 'email')) = 'atakandal@hotmail.com');

drop policy if exists "quick_profiles_admin_delete" on public.quick_profiles;
create policy "quick_profiles_admin_delete"
    on public.quick_profiles
    for delete
    to authenticated
    using ((select lower(auth.jwt() ->> 'email')) = 'atakandal@hotmail.com');

insert into public.quick_profiles (name, email, color, sort_order)
values
    ('Atakan Dal', 'atakandal@hotmail.com', 'bg-indigo-500', 1),
    ('Ahmet Emre Demir', 'ahmetemre.demir@outlook.com', 'bg-orange-500', 2),
    ('Furkan Payer', 'furkanpayer.35@outlook.com', 'bg-emerald-500', 3),
    ('Elif Görkem Güler', 'elif.gorkeguler@gmail.com', 'bg-pink-500', 4),
    ('Mert Kaan Arslan', 'arslanmertkaan09@gmail.com', 'bg-cyan-500', 5)
on conflict (email) do nothing;

-- 4. Kayıtlı Üyeler Tablosu (Sadece temel üyelik bilgileri, mesai verisi içermez)
create table if not exists public.user_profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    email text not null,
    full_name text,
    created_at timestamptz not null default now(),
    last_sign_in_at timestamptz
);

create index if not exists user_profiles_created_at_idx
    on public.user_profiles (created_at desc);

alter table public.user_profiles enable row level security;

grant select, insert, update, delete on public.user_profiles to authenticated;

drop policy if exists "user_profiles_select" on public.user_profiles;
create policy "user_profiles_select"
    on public.user_profiles
    for select
    to authenticated
    using (
        (select auth.uid()) = id
        or (select lower(auth.jwt() ->> 'email')) = 'atakandal@hotmail.com'
    );

drop policy if exists "user_profiles_insert" on public.user_profiles;
create policy "user_profiles_insert"
    on public.user_profiles
    for insert
    to authenticated
    with check (
        (select auth.uid()) = id
        or (select lower(auth.jwt() ->> 'email')) = 'atakandal@hotmail.com'
    );

drop policy if exists "user_profiles_update" on public.user_profiles;
create policy "user_profiles_update"
    on public.user_profiles
    for update
    to authenticated
    using (
        (select auth.uid()) = id
        or (select lower(auth.jwt() ->> 'email')) = 'atakandal@hotmail.com'
    )
    with check (
        (select auth.uid()) = id
        or (select lower(auth.jwt() ->> 'email')) = 'atakandal@hotmail.com'
    );

drop policy if exists "user_profiles_admin_delete" on public.user_profiles;
create policy "user_profiles_admin_delete"
    on public.user_profiles
    for delete
    to authenticated
    using ((select lower(auth.jwt() ->> 'email')) = 'atakandal@hotmail.com');

-- 5. Otomatik Üye Senkronizasyonu Trigger'ları
create or replace function public.handle_new_user_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.user_profiles (id, email, full_name, created_at, last_sign_in_at)
    values (
        new.id,
        lower(new.email),
        coalesce(
            new.raw_user_meta_data ->> 'full_name',
            new.raw_user_meta_data ->> 'name',
            (select qp.name from public.quick_profiles qp where lower(qp.email) = lower(new.email) limit 1),
            split_part(new.email, '@', 1)
        ),
        coalesce(new.created_at, now()),
        new.last_sign_in_at
    )
    on conflict (id) do update
        set email = excluded.email,
            full_name = coalesce(excluded.full_name, public.user_profiles.full_name),
            last_sign_in_at = coalesce(excluded.last_sign_in_at, public.user_profiles.last_sign_in_at);
    return new;
end;
$$;

revoke all on function public.handle_new_user_profile() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
    after insert on auth.users
    for each row execute function public.handle_new_user_profile();

create or replace function public.handle_user_login_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    update public.user_profiles
    set last_sign_in_at = new.last_sign_in_at,
        email = lower(new.email),
        full_name = coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', full_name)
    where id = new.id;
    return new;
end;
$$;

revoke all on function public.handle_user_login_profile() from public, anon, authenticated;

drop trigger if exists on_auth_user_login_profile on auth.users;
create trigger on_auth_user_login_profile
    after update of last_sign_in_at, raw_user_meta_data on auth.users
    for each row execute function public.handle_user_login_profile();

-- 6. Mevcut üyeleri public.user_profiles tablosuna aktar
insert into public.user_profiles (id, email, full_name, created_at, last_sign_in_at)
select
    u.id,
    lower(u.email),
    coalesce(
        u.raw_user_meta_data ->> 'full_name',
        u.raw_user_meta_data ->> 'name',
        qp.name,
        split_part(u.email, '@', 1)
    ),
    coalesce(u.created_at, now()),
    u.last_sign_in_at
from auth.users u
left join public.quick_profiles qp on lower(qp.email) = lower(u.email)
where u.email is not null
on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(excluded.full_name, public.user_profiles.full_name),
        last_sign_in_at = excluded.last_sign_in_at;
