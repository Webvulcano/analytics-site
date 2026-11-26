-- Napi Search Console-kulcsszólista (melyik keresésre jelent meg az oldal), időszakonként (1m / 3m / 1y).
-- A reggeli cron menti; az előzményből számolja a SEO-oldal az „Új” és „Eltűnt” jelölést.
-- Csak a SEO_WRITER_SECRET-tel hívott RPC-k érik el; a hívó (szerver) előtte requireSite-tal ellenőriz.
create table public.seo_keyword_snapshots (
  site_id uuid not null references public.sites on delete cascade,
  taken_on date not null,
  range text not null check (range in ('1m', '3m', '1y')),
  start_day date not null,
  end_day date not null,
  impressions integer not null,
  clicks integer not null,
  rows jsonb not null,
  created_at timestamptz not null default now(),
  primary key (site_id, taken_on, range)
);

alter table public.seo_keyword_snapshots enable row level security;
revoke all on public.seo_keyword_snapshots from public, anon, authenticated;

-- Mentéskor a 400 napnál régebbi sorok törlődnek.
create or replace function public.seo_keyword_snapshot_save(
  p_secret text, p_site uuid, p_taken_on date, p_range text, p_start date, p_end date,
  p_impressions integer, p_clicks integer, p_rows jsonb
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
  insert into public.seo_keyword_snapshots (site_id, taken_on, range, start_day, end_day, impressions, clicks, rows)
  values (p_site, p_taken_on, p_range, p_start, p_end, p_impressions, p_clicks, p_rows)
  on conflict (site_id, taken_on, range) do update set
    start_day = excluded.start_day, end_day = excluded.end_day, impressions = excluded.impressions,
    clicks = excluded.clicks, rows = excluded.rows, created_at = now();
  delete from public.seo_keyword_snapshots
  where site_id = p_site and taken_on < p_taken_on - 400;
end;
$$;
revoke all on function public.seo_keyword_snapshot_save(text, uuid, date, text, date, date, integer, integer, jsonb) from public, authenticated;
grant execute on function public.seo_keyword_snapshot_save(text, uuid, date, text, date, date, integer, integer, jsonb) to anon;

-- Időszakonként a legfrissebb mentés és az összevetési mentés (a legutolsó, ami legalább p_compare_days nappal régebbi).
-- Formátum: { "1m": { "latest": {...}, "compare": {...} | null }, ... }
create or replace function public.seo_keyword_snapshots_read(p_secret text, p_site uuid, p_compare_days integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.seo_require_writer(p_secret);
  return coalesce((
    select jsonb_object_agg(l.range, jsonb_build_object(
      'latest', to_jsonb(l) - 'site_id' - 'created_at',
      'compare', (
        select to_jsonb(c) - 'site_id' - 'created_at'
        from public.seo_keyword_snapshots c
        where c.site_id = p_site and c.range = l.range and c.taken_on <= l.taken_on - p_compare_days
        order by c.taken_on desc
        limit 1
      )
    ))
    from (
      select distinct on (s.range) s.*
      from public.seo_keyword_snapshots s
      where s.site_id = p_site
      order by s.range, s.taken_on desc
    ) l
  ), '{}'::jsonb);
end;
$$;
revoke all on function public.seo_keyword_snapshots_read(text, uuid, integer) from public, authenticated;
grant execute on function public.seo_keyword_snapshots_read(text, uuid, integer) to anon;
