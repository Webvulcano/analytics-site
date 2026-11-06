-- SEO pilot: a StillSoul beállításai. Kézzel futtatandó a 0019 migráció után. Újrafuttatható.
insert into public.seo_settings (site_id, gsc_property, brand_terms, keywords, location_code, location_label, excluded_domains)
select
  s.id,
  'sc-domain:stillsoulproduction.hu',
  array['stillsoul', 'still soul'],
  array[
    'esküvői fotós',
    'esküvői videós',
    'esküvői fotós árak',
    'esküvői fotós budapest',
    'esküvői videós árak',
    'rendezvényfotózás',
    'esküvői videós budapest',
    'esküvői fotós és videós',
    'esküvői film',
    'reklámfilm készítés'
  ],
  1007633,
  'Budapest',
  array[
    'joszaki.hu', 'starofservice.hu', 'tudjukki.hu', 'eskuvohelyszin.hu', 'eskuvo-center.hu', 'eskuvopedia.hu',
    'capcut.com', 'facebook.com', 'youtube.com', 'instagram.com', 'tiktok.com', 'google.com',
    'mywed.com', 'qjob.hu', 'canva.com', 'szakmaportal.hu', 'frendexapp.com'
  ]
from public.sites s
where s.slug = 'stillsoulproduction'
on conflict (site_id) do update set
  gsc_property = excluded.gsc_property,
  brand_terms = excluded.brand_terms,
  keywords = excluded.keywords,
  location_code = excluded.location_code,
  location_label = excluded.location_label,
  excluded_domains = excluded.excluded_domains,
  updated_at = now();
