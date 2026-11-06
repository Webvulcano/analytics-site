-- Kulcsszókezelő: a lista SQL nélkül szerkeszthető, a fizetős javaslat utolsó eredménye megmarad.
-- Minden csak superadminnak fut, az ügyfél ebből semmit nem lát.
create table public.seo_keyword_suggestions (
  site_id uuid primary key references public.sites on delete cascade,
  created_at timestamptz not null default now(),
  source text not null check (source in ('seeds', 'site')),
  seeds text[] not null default '{}',
  items jsonb not null,
  cost numeric not null default 0
);

alter table public.seo_keyword_suggestions enable row level security;
revoke all on public.seo_keyword_suggestions from public, anon, authenticated;

-- Null, ha a site-nak nincs seo_settings sora.
create or replace function public.seo_keyword_settings(p_site uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not private.is_superadmin() then
    raise exception 'tiltott' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'keywords', c.keywords,
    'brand_terms', c.brand_terms,
    'location_label', c.location_label,
    'measurements', coalesce((
      select jsonb_agg(jsonb_build_object('keyword', m.keyword, 'rank', m.rank, 'measured_at', m.measured_at, 'volume', m.volume))
      from public.seo_keyword_measurements m
      where m.site_id = c.site_id and m.location_code = c.location_code
    ), '[]'::jsonb),
    'suggestions', (
      select to_jsonb(s) - 'site_id'
      from public.seo_keyword_suggestions s
      where s.site_id = c.site_id
    )
  )
  into v_result
  from public.seo_settings c
  where c.site_id = p_site;
  return v_result;
end;
$$;
revoke all on function public.seo_keyword_settings(uuid) from public, anon;
grant execute on function public.seo_keyword_settings(uuid) to authenticated;

create or replace function public.seo_set_keywords(p_site uuid, p_keywords text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_superadmin() then
    raise exception 'tiltott' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(p_keywords) k where char_length(k) not between 1 and 80) then
    raise exception 'érvénytelen kulcsszó';
  end if;
  if (select count(distinct k) from unnest(p_keywords) k) <> coalesce(cardinality(p_keywords), 0) then
    raise exception 'ismétlődő kulcsszó';
  end if;
  update public.seo_settings
  set keywords = p_keywords, updated_at = now()
  where site_id = p_site;
  if not found then
    raise exception 'nincs SEO-beállítás';
  end if;
end;
$$;
revoke all on function public.seo_set_keywords(uuid, text[]) from public, anon;
grant execute on function public.seo_set_keywords(uuid, text[]) to authenticated;

create or replace function public.seo_save_keyword_suggestions(
  p_site uuid, p_source text, p_seeds text[], p_items jsonb, p_cost numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_superadmin() then
    raise exception 'tiltott' using errcode = '42501';
  end if;
  if octet_length(p_items::text) > 65536 then
    raise exception 'túl nagy javaslatlista';
  end if;
  insert into public.seo_keyword_suggestions as t (site_id, source, seeds, items, cost)
  values (p_site, p_source, p_seeds, p_items, p_cost)
  on conflict (site_id) do update set
    created_at = now(),
    source = excluded.source,
    seeds = excluded.seeds,
    items = excluded.items,
    cost = excluded.cost;
end;
$$;
revoke all on function public.seo_save_keyword_suggestions(uuid, text, text[], jsonb, numeric) from public, anon;
grant execute on function public.seo_save_keyword_suggestions(uuid, text, text[], jsonb, numeric) to authenticated;
