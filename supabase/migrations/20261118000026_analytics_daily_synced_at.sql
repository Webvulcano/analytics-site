-- A pótló futásokhoz: az olvasás a frissítés idejét is visszaadja, így a ma már frissített napot nem kérjük újra.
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
      'cta', d.cta, 'cta_visitors', d.cta_visitors, 'cta_google', d.cta_google, 'cta_google_visitors', d.cta_google_visitors,
      'synced_at', d.synced_at
    ) order by d.day)
    from public.analytics_daily d
    where d.site_id = p_site and d.day between p_start and p_end
  ), '[]'::jsonb);
end;
$$;
