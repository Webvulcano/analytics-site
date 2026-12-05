-- Lezárt hónaponként a Search Console keresései (átlagos helyezés, megjelenés, kattintás), a SEO-oldal
-- „Helyezés havonta” táblázatához. A Google kb. 16 hónapot őriz meg, ezért tároljuk: így a trend ennél tovább is látszik.
-- Csak a SEO_WRITER_SECRET-tel hívott RPC-k érik el; a hívó (szerver) előtte requireSite-tal ellenőriz.
create table public.seo_keyword_monthly (
  site_id uuid not null references public.sites on delete cascade,
  month date not null check (extract(day from month) = 1),
  impressions integer not null,
  clicks integer not null,
  rows jsonb not null,
  saved_at timestamptz not null default now(),
  primary key (site_id, month)
);

alter table public.seo_keyword_monthly enable row level security;
revoke all on public.seo_keyword_monthly from public, anon, authenticated;

-- Csak lezárt hónap kerül be, és a mentett hónapot nem írja felül (a Google adata a hónap után már nem változik).
create or replace function public.seo_keyword_monthly_save(
  p_secret text, p_site uuid, p_month date, p_impressions integer, p_clicks integer, p_rows jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.seo_require_writer(p_secret);
  if jsonb_typeof(p_rows) <> 'array' or octet_length(p_rows::text) > 524288 then
    raise exception 'hibás vagy túl nagy kulcsszólista';
  end if;
  if p_month >= date_trunc('month', now() at time zone 'UTC')::date then
    raise exception 'csak lezárt hónap menthető';
  end if;
  insert into public.seo_keyword_monthly (site_id, month, impressions, clicks, rows)
  values (p_site, p_month, p_impressions, p_clicks, p_rows)
  on conflict (site_id, month) do nothing;
end;
$$;
revoke all on function public.seo_keyword_monthly_save(text, uuid, date, integer, integer, jsonb) from public, authenticated;
grant execute on function public.seo_keyword_monthly_save(text, uuid, date, integer, integer, jsonb) to anon;

-- A cronnak: mely hónapok vannak már mentve (sorok nélkül, hogy kicsi legyen).
create or replace function public.seo_keyword_monthly_months(p_secret text, p_site uuid)
returns date[]
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.seo_require_writer(p_secret);
  return coalesce((
    select array_agg(m.month order by m.month)
    from public.seo_keyword_monthly m
    where m.site_id = p_site
  ), '{}');
end;
$$;
revoke all on function public.seo_keyword_monthly_months(text, uuid) from public, authenticated;
grant execute on function public.seo_keyword_monthly_months(text, uuid) to anon;

-- A SEO-oldalnak: a mentett hónapok (régebbivel kezdve) és a figyelt kulcsszólista a márkaszavakkal.
create or replace function public.seo_keyword_monthly_read(p_secret text, p_site uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.seo_require_writer(p_secret);
  return jsonb_build_object(
    'months', coalesce((
      select jsonb_agg(jsonb_build_object(
        'month', m.month, 'impressions', m.impressions, 'clicks', m.clicks, 'rows', m.rows
      ) order by m.month)
      from public.seo_keyword_monthly m
      where m.site_id = p_site
    ), '[]'::jsonb),
    'keywords', coalesce((select to_jsonb(c.keywords) from public.seo_settings c where c.site_id = p_site), '[]'::jsonb),
    'brand_terms', coalesce((select to_jsonb(c.brand_terms) from public.seo_settings c where c.site_id = p_site), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.seo_keyword_monthly_read(text, uuid) from public, authenticated;
grant execute on function public.seo_keyword_monthly_read(text, uuid) to anon;
