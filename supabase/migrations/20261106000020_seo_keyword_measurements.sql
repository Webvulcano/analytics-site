-- Kulcsszavanként az utolsó mérés és keresésszám a saját dátumával, hogy ugyanazt ne fizessük ki kétszer.
-- A listából kivett kulcsszó sora megmarad. A seo_serp_runs marad előzménynek.
create table public.seo_keyword_measurements (
  site_id uuid not null references public.sites on delete cascade,
  keyword text not null,
  location_code int not null,
  rank int,
  measurements jsonb,
  competitors jsonb,
  maps jsonb,
  measured_at timestamptz,
  volume int,
  volume_at timestamptz,
  primary key (site_id, keyword, location_code)
);

-- Nincs policy: csak az RPC-k érik el, az ügyfél a közzétett riportból látja az adatot.
alter table public.seo_keyword_measurements enable row level security;
revoke all on public.seo_keyword_measurements from public, anon, authenticated;

-- A meglévő futások áttöltése. Egy futás a korábbi méréseket is tartalmazza, ezért a mérés dátuma
-- az a legkorábbi futás, amelyben ugyanez az eredmény szerepel.
with measured as (
  select r.site_id, r.location_code, r.run_at, k
  from public.seo_serp_runs r
  cross join lateral jsonb_array_elements(r.data->'keywords') k
  where coalesce((k->>'error')::boolean, false) = false
),
latest as (
  select distinct on (site_id, location_code, k->>'keyword') site_id, location_code, run_at, k
  from measured
  order by site_id, location_code, k->>'keyword', run_at desc
)
insert into public.seo_keyword_measurements
  (site_id, keyword, location_code, rank, measurements, competitors, maps, measured_at, volume, volume_at)
select
  l.site_id,
  l.k->>'keyword',
  l.location_code,
  (l.k->>'rank')::int,
  l.k->'measurements',
  l.k->'competitors',
  l.k->'maps',
  (
    select min(o.run_at)
    from measured o
    where o.site_id = l.site_id
      and o.location_code = l.location_code
      and o.k->>'keyword' = l.k->>'keyword'
      and o.k->'measurements' is not distinct from l.k->'measurements'
      and o.k->'competitors' is not distinct from l.k->'competitors'
      and o.k->'maps' is not distinct from l.k->'maps'
  ),
  (l.k->>'volume')::int,
  case when l.k ? 'volume' then l.run_at end
from latest l;

-- Cron: aktív site-ok seo_settings sorral, a tárolt kulcsszó-mérésekkel együtt.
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

create or replace function public.seo_save_keyword_measurements(
  p_secret text, p_site uuid, p_location int, p_rows jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.seo_require_writer(p_secret);
  if octet_length(p_rows::text) > 262144 then
    raise exception 'túl nagy mérési adat';
  end if;
  insert into public.seo_keyword_measurements as t
    (site_id, keyword, location_code, rank, measurements, competitors, maps, measured_at, volume, volume_at)
  select p_site, x.keyword, p_location, x.rank, x.measurements, x.competitors, x.maps, x.measured_at, x.volume, x.volume_at
  from jsonb_to_recordset(p_rows) as x(
    keyword text, rank int, measurements jsonb, competitors jsonb, maps jsonb,
    measured_at timestamptz, volume int, volume_at timestamptz
  )
  on conflict (site_id, keyword, location_code) do update set
    rank = excluded.rank,
    measurements = excluded.measurements,
    competitors = excluded.competitors,
    maps = excluded.maps,
    measured_at = excluded.measured_at,
    volume = excluded.volume,
    volume_at = excluded.volume_at;
end;
$$;
revoke all on function public.seo_save_keyword_measurements(text, uuid, int, jsonb) from public, authenticated;
grant execute on function public.seo_save_keyword_measurements(text, uuid, int, jsonb) to anon;
