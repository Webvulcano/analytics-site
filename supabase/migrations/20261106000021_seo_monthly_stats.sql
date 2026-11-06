-- Lezárt hónapok statisztikája és a kézi mérföldkövek, az előtte-utána összevetéshez.
-- A Vercel 366, a Search Console kb. 16 hónapra enged vissza, ezért tároljuk.
create table public.seo_monthly_stats (
  site_id uuid not null references public.sites on delete cascade,
  month date not null check (extract(day from month) = 1),
  impressions int,
  search_clicks int,
  visitors_all int,
  visitors_google int,
  cta_all int,
  cta_google int,
  traffic_partial boolean not null default false,
  saved_at timestamptz not null default now(),
  primary key (site_id, month)
);

create table public.seo_milestones (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites on delete cascade,
  date date not null,
  title text not null check (char_length(title) between 1 and 120),
  created_at timestamptz not null default now()
);
create index seo_milestones_site_idx on public.seo_milestones (site_id, date desc);

alter table public.seo_monthly_stats enable row level security;
alter table public.seo_milestones enable row level security;
revoke all on public.seo_monthly_stats, public.seo_milestones from public, anon, authenticated;
grant select on public.seo_monthly_stats, public.seo_milestones to authenticated;

-- Tag csak akkor látja, ha már van közzétett riportja, így a vázlat alatt rejtve marad.
create policy seo_monthly_stats_select on public.seo_monthly_stats
  for select to authenticated
  using (
    site_id in (select private.my_site_ids())
    and (private.is_superadmin() or exists (
      select 1 from public.seo_reports r where r.site_id = seo_monthly_stats.site_id and r.published_at is not null
    ))
  );

create policy seo_milestones_select on public.seo_milestones
  for select to authenticated
  using (
    site_id in (select private.my_site_ids())
    and (private.is_superadmin() or exists (
      select 1 from public.seo_reports r where r.site_id = seo_milestones.site_id and r.published_at is not null
    ))
  );

-- Csak lezárt hónap kerül be. Mentett értéket nem ír felül, csak a hiányzót tölti ki.
create or replace function public.seo_save_monthly_stats(p_secret text, p_site uuid, p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.seo_require_writer(p_secret);
  if octet_length(p_rows::text) > 65536 then
    raise exception 'túl nagy statisztika';
  end if;
  insert into public.seo_monthly_stats as t
    (site_id, month, impressions, search_clicks, visitors_all, visitors_google, cta_all, cta_google, traffic_partial)
  select p_site, x.month, x.impressions, x.search_clicks, x.visitors_all, x.visitors_google, x.cta_all, x.cta_google, coalesce(x.traffic_partial, false)
  from jsonb_to_recordset(p_rows) as x(
    month date, impressions int, search_clicks int, visitors_all int, visitors_google int,
    cta_all int, cta_google int, traffic_partial boolean
  )
  where x.month < date_trunc('month', now() at time zone 'UTC')::date
  on conflict (site_id, month) do update set
    impressions = coalesce(t.impressions, excluded.impressions),
    search_clicks = coalesce(t.search_clicks, excluded.search_clicks),
    visitors_all = coalesce(t.visitors_all, excluded.visitors_all),
    visitors_google = coalesce(t.visitors_google, excluded.visitors_google),
    cta_all = coalesce(t.cta_all, excluded.cta_all),
    cta_google = coalesce(t.cta_google, excluded.cta_google);
end;
$$;
revoke all on function public.seo_save_monthly_stats(text, uuid, jsonb) from public, authenticated;
grant execute on function public.seo_save_monthly_stats(text, uuid, jsonb) to anon;

create or replace function public.seo_is_superadmin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$ select private.is_superadmin() $$;
revoke all on function public.seo_is_superadmin() from public, anon;
grant execute on function public.seo_is_superadmin() to authenticated;

create or replace function public.seo_add_milestone(p_site uuid, p_date date, p_title text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not private.is_superadmin() then
    raise exception 'tiltott' using errcode = '42501';
  end if;
  insert into public.seo_milestones (site_id, date, title)
  values (p_site, p_date, btrim(p_title))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.seo_add_milestone(uuid, date, text) from public, anon;
grant execute on function public.seo_add_milestone(uuid, date, text) to authenticated;

create or replace function public.seo_delete_milestone(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_superadmin() then
    raise exception 'tiltott' using errcode = '42501';
  end if;
  delete from public.seo_milestones where id = p_id;
  return found;
end;
$$;
revoke all on function public.seo_delete_milestone(uuid) from public, anon;
grant execute on function public.seo_delete_milestone(uuid) to authenticated;

-- A cronnak a havi statisztikához a Vercel-projekt és a CTA-nevek is kellenek.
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
      'vercel_project_id', s.vercel_project_id,
      'vercel_team_id', s.vercel_team_id,
      'cta_buttons', s.cta_buttons,
      'gsc_property', c.gsc_property,
      'brand_terms', c.brand_terms,
      'keywords', c.keywords,
      'location_code', c.location_code,
      'location_label', c.location_label,
      'excluded_domains', c.excluded_domains,
      'measurements', coalesce((
        select jsonb_agg(to_jsonb(m) - 'site_id' - 'location_code')
        from public.seo_keyword_measurements m
        where m.site_id = s.id and m.location_code = c.location_code
      ), '[]'::jsonb)
    ))
    from public.sites s
    join public.seo_settings c on c.site_id = s.id
    where s.status = 'active'
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.seo_list_sites(text) from public, authenticated;
grant execute on function public.seo_list_sites(text) to anon;
