-- Lezárt (tegnapig tartó) időszakok kész Vercel-eredménye: listák és konverzió-bontás.
-- Egy lezárt ablak eredménye nem változik, ezért elég egyszer lekérni (a Vercel óránként max. 400 kérést enged).
-- Csak a SEO_WRITER_SECRET-tel hívott RPC-k érik el; a hívó (szerver) előtte requireSite-tal ellenőriz.
create table public.analytics_snapshots (
  site_id uuid not null references public.sites on delete cascade,
  kind text not null check (kind in ('breakdowns', 'analytics')),
  start_day date not null,
  end_day date not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  primary key (site_id, kind, start_day, end_day)
);

alter table public.analytics_snapshots enable row level security;
revoke all on public.analytics_snapshots from public, anon, authenticated;

create or replace function public.analytics_snapshot_get(p_secret text, p_site uuid, p_kind text, p_start date, p_end date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.seo_require_writer(p_secret);
  return (
    select s.data from public.analytics_snapshots s
    where s.site_id = p_site and s.kind = p_kind and s.start_day = p_start and s.end_day = p_end
  );
end;
$$;
revoke all on function public.analytics_snapshot_get(text, uuid, text, date, date) from public, authenticated;
grant execute on function public.analytics_snapshot_get(text, uuid, text, date, date) to anon;

-- Mentéskor a 40 napnál régebbi pillanatképek törlődnek (a gördülő ablakok naponta újat kérnek).
create or replace function public.analytics_snapshot_save(p_secret text, p_site uuid, p_kind text, p_start date, p_end date, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.seo_require_writer(p_secret);
  if octet_length(p_data::text) > 524288 then
    raise exception 'túl nagy pillanatkép';
  end if;
  insert into public.analytics_snapshots (site_id, kind, start_day, end_day, data)
  values (p_site, p_kind, p_start, p_end, p_data)
  on conflict (site_id, kind, start_day, end_day) do update set data = excluded.data, created_at = now();
  delete from public.analytics_snapshots
  where site_id = p_site and created_at < now() - interval '40 days';
end;
$$;
revoke all on function public.analytics_snapshot_save(text, uuid, text, date, date, jsonb) from public, authenticated;
grant execute on function public.analytics_snapshot_save(text, uuid, text, date, date, jsonb) to anon;
