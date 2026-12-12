-- Local test harness. NOT part of the schema and never applied to a Supabase project.
--
-- Supabase provides the `auth` schema and the anon / authenticated / service_role roles
-- before any of our migrations run. A bare Postgres container does not, so the
-- migrations cannot be applied — and therefore cannot be tested — without this.
-- It creates the smallest surface our migrations actually touch, and nothing else:
--
--   * roles anon, authenticated, service_role
--   * schema auth
--   * auth.users, with the columns the tests insert
--   * a stand-in for Supabase Storage (storage.buckets, storage.objects, two path helpers)
--
-- Run against an empty database, before the migrations:
--   psql "$DATABASE_URL" -f supabase/tests/local_harness.sql

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

grant usage on schema public to anon, authenticated, service_role;

create schema if not exists auth;

create table auth.users (
  id          uuid primary key,
  instance_id uuid,
  aud         varchar(255),
  role        varchar(255),
  email       varchar(255),
  raw_user_meta_data jsonb,  -- read by private.handle_new_user() (migration 20261002000001)
  created_at  timestamptz,
  updated_at  timestamptz
);

-- Stand-in for the Supabase helper. Real one resolves the JWT subject; nothing in the
-- current schema calls it, so a null-returning stub is honest rather than a guess.
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;

-- The part of Supabase Storage the attachments migrations touch (20261002000003,
-- 20261212000001), so their bucket and policies are applied and tested here too:
-- storage.buckets, storage.objects (RLS on, the columns the policies read) and the two
-- path helpers, as Supabase defines them.
create schema if not exists storage;
grant usage on schema storage to authenticated;

create table storage.buckets (
  id                 text primary key,
  name               text not null,
  public             boolean default false,
  file_size_limit    bigint,
  allowed_mime_types text[]
);

create table storage.objects (
  id        uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name      text,
  owner_id  text
);
alter table storage.objects enable row level security;
grant select, insert on storage.objects to authenticated;

-- 'a/b/c.pdf' -> {a,b}
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
-- 'a/b/c.PDF' -> 'PDF'
create function storage.extension(name text) returns text language sql immutable as $$
  select reverse(split_part(reverse(name), '.', 1)) $$;
