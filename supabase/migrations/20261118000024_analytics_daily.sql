-- Napi Vercel-forgalom tárolva: a lezárt napokat nem kérjük le újra (a Vercel óránként max. 400 kérést enged).
-- A napi számok összeadhatók, mert a Vercel látogató-azonosítója naponta újraindul.
-- Csak a SEO_WRITER_SECRET-tel hívott RPC-k érik el; a hívó (szerver) előtte requireSite-tal ellenőriz.
create table public.analytics_daily (
  site_id uuid not null references public.sites on delete cascade,
  day date not null,
  visitors int not null default 0,
  pageviews int not null default 0,
  visitors_google int not null default 0,
  cta int not null default 0,
  cta_visitors int not null default 0,
  cta_google int not null default 0,
  cta_google_visitors int not null default 0,
  synced_at timestamptz not null default now(),
  primary key (site_id, day)
);

alter table public.analytics_daily enable row level security;
revoke all on public.analytics_daily from public, anon, authenticated;

-- A szinkron listája: aktív site-ok Vercel-projekttel.
create or replace function public.analytics_list_sites(p_secret text)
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
      'vercel_project_id', s.vercel_project_id,
      'vercel_team_id', s.vercel_team_id,
      'cta_buttons', s.cta_buttons
    ))
    from public.sites s
    where s.status = 'active' and s.vercel_project_id is not null
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.analytics_list_sites(text) from public, authenticated;
grant execute on function public.analytics_list_sites(text) to anon;

-- Mentés: a napot felülírja (az utolsó napokat a szinkron újra lekéri, a Vercel utólag pontosíthat).
create or replace function public.analytics_save_daily(p_secret text, p_site uuid, p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.seo_require_writer(p_secret);
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 400 then
    raise exception 'érvénytelen napi adat';
  end if;
  insert into public.analytics_daily (site_id, day, visitors, pageviews, visitors_google, cta, cta_visitors, cta_google, cta_google_visitors, synced_at)
  select p_site, (r->>'day')::date,
    coalesce((r->>'visitors')::int, 0), coalesce((r->>'pageviews')::int, 0), coalesce((r->>'visitors_google')::int, 0),
    coalesce((r->>'cta')::int, 0), coalesce((r->>'cta_visitors')::int, 0),
    coalesce((r->>'cta_google')::int, 0), coalesce((r->>'cta_google_visitors')::int, 0), now()
  from jsonb_array_elements(p_rows) r
  on conflict (site_id, day) do update set
    visitors = excluded.visitors, pageviews = excluded.pageviews, visitors_google = excluded.visitors_google,
    cta = excluded.cta, cta_visitors = excluded.cta_visitors, cta_google = excluded.cta_google,
    cta_google_visitors = excluded.cta_google_visitors, synced_at = excluded.synced_at;
end;
$$;
revoke all on function public.analytics_save_daily(text, uuid, jsonb) from public, authenticated;
grant execute on function public.analytics_save_daily(text, uuid, jsonb) to anon;

-- Olvasás egy időszakra (max. 400 nap). A hiányzó napot a hívó ismeri fel (nincs sora).
create or replace function public.analytics_read_daily(p_secret text, p_site uuid, p_start date, p_end date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.seo_require_writer(p_secret);
  if p_end < p_start or p_end - p_start > 400 then
    raise exception 'érvénytelen időszak';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'day', d.day, 'visitors', d.visitors, 'pageviews', d.pageviews, 'visitors_google', d.visitors_google,
      'cta', d.cta, 'cta_visitors', d.cta_visitors, 'cta_google', d.cta_google, 'cta_google_visitors', d.cta_google_visitors
    ) order by d.day)
    from public.analytics_daily d
    where d.site_id = p_site and d.day between p_start and p_end
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.analytics_read_daily(text, uuid, date, date) from public, authenticated;
grant execute on function public.analytics_read_daily(text, uuid, date, date) to anon;
