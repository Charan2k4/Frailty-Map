-- =============================================================================
-- FrailtyMap 0009: suggestions worded for the person themselves
--
-- "suggestion" speaks to a caregiver ("Ask how walking feels"). Older adults see the
-- same alert on their own pages, so each rule also gets wording that speaks to them.
-- PENDING PROFESSIONAL VALIDATION, like the rest of alert_rules.
-- =============================================================================

alter table public.alert_rules add column if not exists own_suggestion text;
comment on column public.alert_rules.own_suggestion is
  'Shown to the person themselves. When empty, they see "suggestion", which is worded for caregivers.';

-- Only fills in what is still empty, so later corrections are kept.
update public.alert_rules r
set own_suggestion = v.own_suggestion
from (values
  ('walking', 'Think about what has made walking harder lately. If this carries on, mention it to your doctor or physiotherapist.'),
  ('balance', 'Keep the paths at home clear and well lit, and mention it to your doctor or physiotherapist.'),
  ('movement', 'Look for a small activity you enjoy, and tell someone if something is making it harder to move about.'),
  ('everyday_tasks', 'Tell someone you trust which tasks are harder. If this carries on, mention it to your doctor or physiotherapist.'),
  ('tiredness', 'Take time to rest, and tell someone how your days have been. If this carries on, mention it to your doctor.'),
  ('appetite', 'Choose foods you enjoy, and eat with someone if you can. If this carries on, mention it to your doctor.'),
  ('meals', 'Tell someone if cooking or shopping has been difficult. If this carries on, mention it to your doctor.'),
  ('sleep', 'Look back at what woke you up. If this carries on, mention it to your doctor.'),
  ('water', 'Keep water within reach and have a drink with meals, unless your doctor has asked you to limit fluids.'),
  ('mood', 'A phone call, a visit or something you enjoy may help. If this carries on, talk to someone you trust or your doctor.'),
  ('time_with_others', 'Call someone you like, or ask a friend or neighbour to drop in.')
) as v (key, own_suggestion)
where r.key = v.key and r.own_suggestion is null;
