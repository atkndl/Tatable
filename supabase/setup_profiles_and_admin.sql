-- ============================================================================
-- Tatable: Hızlı Giriş Profilleri, Üye Dizini ve Admin Yetkilendirme Kurulumu
-- Bu dosyayı Supabase Dashboard > SQL Editor kısmında bir kez çalıştırın.
-- Ayrıca Authentication > Providers > Email bölümünden "Confirm email"
-- seçeneğini KAPALI (OFF) yapın ki kullanıcılar e-posta onayı olmadan
-- hemen şifre belirleyip üye olabilsin.
-- ============================================================================

-- 1. HIZLI GİRİŞ PROFİLLERİ TABLOSU (Giriş ekranındaki kartlar)
create table if not exists public.quick_profiles (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    email text not null unique,
    color text not null default 'bg-indigo-500',
    sort_order integer not null default 0,
    created_at timestamptz not null default now()
);

alter table public.quick_profiles enable row level security;

-- Herkes giriş ekranında hızlı profilleri görebilir
drop policy if exists "quick_profiles_public_read" on public.quick_profiles;
create policy "quick_profiles_public_read"
    on public.quick_profiles
    for select
    to anon, authenticated
    using (true);

-- Yalnızca atakandal@hotmail.com hızlı profilleri ekleyebilir, düzenleyebilir ve silebilir
drop policy if exists "quick_profiles_admin_insert" on public.quick_profiles;
create policy "quick_profiles_admin_insert"
    on public.quick_profiles
    for insert
    to authenticated
    with check (lower(auth.jwt() ->> 'email') = 'atakandal@hotmail.com');

drop policy if exists "quick_profiles_admin_update" on public.quick_profiles;
create policy "quick_profiles_admin_update"
    on public.quick_profiles
    for update
    to authenticated
    using (lower(auth.jwt() ->> 'email') = 'atakandal@hotmail.com')
    with check (lower(auth.jwt() ->> 'email') = 'atakandal@hotmail.com');

drop policy if exists "quick_profiles_admin_delete" on public.quick_profiles;
create policy "quick_profiles_admin_delete"
    on public.quick_profiles
    for delete
    to authenticated
    using (lower(auth.jwt() ->> 'email') = 'atakandal@hotmail.com');

-- Mevcut 5 başlangıç profilini ekle (zaten varsa atlar)
insert into public.quick_profiles (name, email, color, sort_order)
values
    ('Atakan Dal', 'atakandal@hotmail.com', 'bg-indigo-500', 1),
    ('Ahmet Emre Demir', 'ahmetemre.demir@outlook.com', 'bg-orange-500', 2),
    ('Furkan Payer', 'furkanpayer.35@outlook.com', 'bg-emerald-500', 3),
    ('Elif Görkem Güler', 'elif.gorkeguler@gmail.com', 'bg-pink-500', 4),
    ('Mert Kaan Arslan', 'arslanmertkaan09@gmail.com', 'bg-cyan-500', 5)
on conflict (email) do nothing;


-- 2. KAYITLI ÜYELER TABLOSU (Admin panelinden ve Supabase'den üyeleri görmek için)
-- Not: Bu tablo yalnızca üye adını, e-postasını ve kayıt/giriş tarihlerini tutar.
-- Mesai, saat ve maaş verileri bu tabloda yer almaz ve başka kullanıcılarca görülemez.
create table if not exists public.user_profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    email text not null,
    full_name text,
    created_at timestamptz not null default now(),
    last_sign_in_at timestamptz
);

alter table public.user_profiles enable row level security;

-- Kullanıcı kendi profilini görebilir; atakandal@hotmail.com tüm üyeleri görebilir
drop policy if exists "user_profiles_select" on public.user_profiles;
create policy "user_profiles_select"
    on public.user_profiles
    for select
    to authenticated
    using (
        auth.uid() = id
        or lower(auth.jwt() ->> 'email') = 'atakandal@hotmail.com'
    );

drop policy if exists "user_profiles_insert" on public.user_profiles;
create policy "user_profiles_insert"
    on public.user_profiles
    for insert
    to authenticated
    with check (
        auth.uid() = id
        or lower(auth.jwt() ->> 'email') = 'atakandal@hotmail.com'
    );

drop policy if exists "user_profiles_update" on public.user_profiles;
create policy "user_profiles_update"
    on public.user_profiles
    for update
    to authenticated
    using (
        auth.uid() = id
        or lower(auth.jwt() ->> 'email') = 'atakandal@hotmail.com'
    )
    with check (
        auth.uid() = id
        or lower(auth.jwt() ->> 'email') = 'atakandal@hotmail.com'
    );

drop policy if exists "user_profiles_admin_delete" on public.user_profiles;
create policy "user_profiles_admin_delete"
    on public.user_profiles
    for delete
    to authenticated
    using (lower(auth.jwt() ->> 'email') = 'atakandal@hotmail.com');


-- 3. OTOMATİK ÜYE SENKRONİZASYONU (auth.users -> public.user_profiles Trigger)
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
        coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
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

drop trigger if exists on_auth_user_login_profile on auth.users;
create trigger on_auth_user_login_profile
    after update of last_sign_in_at, raw_user_meta_data on auth.users
    for each row execute function public.handle_user_login_profile();

-- Daha önce üye olmuş tüm kullanıcıları public.user_profiles tablosuna aktar
insert into public.user_profiles (id, email, full_name, created_at, last_sign_in_at)
select
    id,
    lower(email),
    coalesce(raw_user_meta_data ->> 'full_name', raw_user_meta_data ->> 'name', split_part(email, '@', 1)),
    coalesce(created_at, now()),
    last_sign_in_at
from auth.users
where email is not null
on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(public.user_profiles.full_name, excluded.full_name),
        last_sign_in_at = excluded.last_sign_in_at;


-- 4. VERİ GİZLİLİĞİ GÜVENCESİ (Mesai ve maaş tablolarında sıkı kullanıcı izolasyonu)
-- Her kullanıcı yalnızca kendi user_id'sine ait mesai, maaş ve şablon verilerini görebilir.
do $$
declare
    tbl text;
begin
    foreach tbl in array array['shifts', 'actual_salaries', 'shift_templates', 'attendance_goals'] loop
        if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = tbl) then
            execute format('alter table public.%I enable row level security', tbl);
        end if;
    end loop;
end $$;
