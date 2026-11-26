-- SEO-oldal „Gombok” szekciója: gombonkénti (eseménynév szerinti) kattintásszám lezárt ablakra, pillanatképként.
alter table public.analytics_snapshots drop constraint analytics_snapshots_kind_check;
alter table public.analytics_snapshots add constraint analytics_snapshots_kind_check check (kind in ('breakdowns', 'analytics', 'cta'));
