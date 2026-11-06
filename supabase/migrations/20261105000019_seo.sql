-- 0019 SEO modul: havi riport (Search Console + DataForSEO), Lehel jóváhagyásával jut az ügyfélhez.
-- A cron nem kap service-role kulcsot: a publishable kulccsal hívja az író RPC-ket, amelyek egy külön
-- secretet ellenőriznek. A DB-ben csak a secret SHA-256 hash-e van (ugyanaz a minta, mint a 0017-ben).
-- A hash-t kézzel kell beírni a private.seo_writer_secret táblába, nem a migráció része.
-- A modul csak ott fut, ahol van seo_settings sor.

create table public.seo_settings (
  site_id uuid primary key references public.sites on delete cascade,
  gsc_property text check (gsc_property ~ '^(sc-domain:|https?://)'),
  brand_terms text[] not null default '{}',
  keywords text[] not null default '{}' check (cardinality(keywords) <= 20),
  location_code int not null,
  location_label text not null,
  excluded_domains text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table public.seo_serp_runs (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites on delete cascade,
  run_at timestamptz not null default now(),
  location_code int not null,
  data jsonb not null,
  cost numeric not null default 0
);
create index seo_serp_runs_site_idx on public.seo_serp_runs (site_id, run_at desc);

create table public.seo_reports (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites on delete cascade,
  period_start date not null,
  period_end date not null,
  status text not null check (status in ('ok', 'partial', 'failed')),
  error text,
  data jsonb not null default '{}'::jsonb,
  findings jsonb not null default '[]'::jsonb,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (site_id, period_start),
  check (period_end >= period_start),
  check (published_at is null or status <> 'failed')
);

create table private.seo_writer_secret (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$')
);

alter table public.seo_settings enable row level security;
alter table public.seo_serp_runs enable row level security;
alter table public.seo_reports enable row level security;
alter table private.seo_writer_secret enable row level security;

-- Beállításhoz és nyers SERP-futáshoz nincs policy: csak a service role és az RPC-k érik el.
revoke all on public.seo_settings, public.seo_serp_runs from public, anon, authenticated;
revoke all on public.seo_reports from public, anon, authenticated;
revoke all on private.seo_writer_secret from public, anon, authenticated;
grant select on public.seo_reports to authenticated;

create or replace function private.is_superadmin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.superadmins a
    where a.email = lower(auth.jwt() ->> 'email')
  )
$$;
revoke all on function private.is_superadmin() from public, anon;
grant execute on function private.is_superadmin() to authenticated;

-- A tag csak a közzétett riportot látja, a superadmin a vázlatot is.
create policy seo_reports_select on public.seo_reports
  for select to authenticated
  using (
    site_id in (select private.my_site_ids())
    and (published_at is not null or private.is_superadmin())
  );

create or replace function private.seo_require_writer(p_secret text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from private.seo_writer_secret s
    where s.token_hash = encode(extensions.digest(coalesce(p_secret, ''), 'sha256'), 'hex')
  ) then
    raise exception 'tiltott' using errcode = '42501';
  end if;
end;
$$;
revoke all on function private.seo_require_writer(text) from public, anon, authenticated;

-- Cron: aktív site-ok seo_settings sorral, az utolsó SERP-futással együtt.
create or replace function public.seo_list_sites(p_secret text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.seo_require_writer(p_secret);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'site_id', s.id,
      'slug', s.slug,
      'site_url', s.site_url,
      'gsc_property', c.gsc_property,
      'brand_terms', c.brand_terms,
      'keywords', c.keywords,
      'location_code', c.location_code,
      'location_label', c.location_label,
      'excluded_domains', c.excluded_domains,
      'last_serp', (
        select jsonb_build_object('run_at', r.run_at, 'data', r.data)
        from public.seo_serp_runs r
        where r.site_id = s.id
        order by r.run_at desc
        limit 1
      )
    ))
    from public.sites s
    join public.seo_settings c on c.site_id = s.id
    where s.status = 'active'
  ), '[]'::jsonb);
end;
$$;
-- A Supabase az authenticated szerepnek külön is ad execute jogot, ezért azt is vissza kell vonni.
revoke all on function public.seo_list_sites(text) from public, authenticated;
grant execute on function public.seo_list_sites(text) to anon;

create or replace function public.seo_save_serp(
  p_secret text, p_site uuid, p_location int, p_data jsonb, p_cost numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.seo_require_writer(p_secret);
  if octet_length(p_data::text) > 262144 then
    raise exception 'túl nagy SERP-adat';
  end if;
  insert into public.seo_serp_runs (site_id, location_code, data, cost)
  values (p_site, p_location, p_data, coalesce(p_cost, 0))
  returning id into v_id;
  delete from public.seo_serp_runs
  where site_id = p_site and run_at < now() - interval '24 months';
  return v_id;
end;
$$;
revoke all on function public.seo_save_serp(text, uuid, int, jsonb, numeric) from public, authenticated;
grant execute on function public.seo_save_serp(text, uuid, int, jsonb, numeric) to anon;

-- Újrafuttatás: közzétett riport nem változik, és hibás futás nem ír felül jó vázlatot.
create or replace function public.seo_save_report(
  p_secret text, p_site uuid, p_start date, p_end date,
  p_status text, p_error text, p_data jsonb, p_findings jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.seo_require_writer(p_secret);
  if octet_length(p_data::text) + octet_length(p_findings::text) > 524288 then
    raise exception 'túl nagy riport';
  end if;
  insert into public.seo_reports as t (site_id, period_start, period_end, status, error, data, findings)
  values (p_site, p_start, p_end, p_status, left(p_error, 1000), p_data, p_findings)
  on conflict (site_id, period_start) do update set
    period_end = excluded.period_end,
    status = excluded.status,
    error = excluded.error,
    data = excluded.data,
    findings = excluded.findings,
    updated_at = now()
  where t.published_at is null and (excluded.status <> 'failed' or t.status = 'failed')
  returning t.id into v_id;
  delete from public.seo_reports
  where site_id = p_site and period_start < (now() - interval '24 months')::date;
  return v_id;
end;
$$;
revoke all on function public.seo_save_report(text, uuid, date, date, text, text, jsonb, jsonb) from public, authenticated;
grant execute on function public.seo_save_report(text, uuid, date, date, text, text, jsonb, jsonb) to anon;

-- Lehel jóváhagyása: ettől kezdve látja az ügyfél.
create or replace function public.seo_publish_report(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_superadmin() then
    raise exception 'tiltott' using errcode = '42501';
  end if;
  update public.seo_reports
  set published_at = now()
  where id = p_id and published_at is null and status <> 'failed';
  return found;
end;
$$;
revoke all on function public.seo_publish_report(uuid) from public, anon;
grant execute on function public.seo_publish_report(uuid) to authenticated;
