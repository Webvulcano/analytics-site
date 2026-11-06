-- Checklista: a gép havi eredménye a riport mellé kerül, így a közzététel kapuzza és megmarad az előzmény.
-- A kézi jelölés (kész, rejtett) külön él, ezt a cron nem írja felül.
alter table public.seo_reports add column tasks jsonb not null default '[]'::jsonb;

create table public.seo_task_overrides (
  site_id uuid not null references public.sites on delete cascade,
  key text not null check (char_length(key) between 1 and 200),
  override text not null check (override in ('done', 'hidden')),
  updated_at timestamptz not null default now(),
  primary key (site_id, key)
);

alter table public.seo_task_overrides enable row level security;
revoke all on public.seo_task_overrides from public, anon, authenticated;
grant select on public.seo_task_overrides to authenticated;

create policy seo_task_overrides_select on public.seo_task_overrides
  for select to authenticated
  using (
    site_id in (select private.my_site_ids())
    and (private.is_superadmin() or exists (
      select 1 from public.seo_reports r where r.site_id = seo_task_overrides.site_id and r.published_at is not null
    ))
  );

-- p_override null: a jelölés törlése.
create or replace function public.seo_set_task_override(p_site uuid, p_key text, p_override text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_superadmin() then
    raise exception 'tiltott' using errcode = '42501';
  end if;
  if p_override is null then
    delete from public.seo_task_overrides where site_id = p_site and key = p_key;
    return;
  end if;
  insert into public.seo_task_overrides as t (site_id, key, override)
  values (p_site, p_key, p_override)
  on conflict (site_id, key) do update set override = excluded.override, updated_at = now();
end;
$$;
revoke all on function public.seo_set_task_override(uuid, text, text) from public, anon;
grant execute on function public.seo_set_task_override(uuid, text, text) to authenticated;

-- Új paraméter: p_tasks. Újrafuttatás: közzétett riport nem változik, hibás futás nem ír felül jó vázlatot.
drop function public.seo_save_report(text, uuid, date, date, text, text, jsonb, jsonb);
create function public.seo_save_report(
  p_secret text, p_site uuid, p_start date, p_end date,
  p_status text, p_error text, p_data jsonb, p_findings jsonb, p_tasks jsonb default '[]'::jsonb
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
  if octet_length(p_data::text) + octet_length(p_findings::text) + octet_length(p_tasks::text) > 1048576 then
    raise exception 'túl nagy riport';
  end if;
  insert into public.seo_reports as t (site_id, period_start, period_end, status, error, data, findings, tasks)
  values (p_site, p_start, p_end, p_status, left(p_error, 1000), p_data, p_findings, p_tasks)
  on conflict (site_id, period_start) do update set
    period_end = excluded.period_end,
    status = excluded.status,
    error = excluded.error,
    data = excluded.data,
    findings = excluded.findings,
    tasks = excluded.tasks,
    updated_at = now()
  where t.published_at is null and (excluded.status <> 'failed' or t.status = 'failed')
  returning t.id into v_id;
  delete from public.seo_reports
  where site_id = p_site and period_start < (now() - interval '24 months')::date;
  return v_id;
end;
$$;
revoke all on function public.seo_save_report(text, uuid, date, date, text, text, jsonb, jsonb, jsonb) from public, authenticated;
grant execute on function public.seo_save_report(text, uuid, date, date, text, text, jsonb, jsonb, jsonb) to anon;
