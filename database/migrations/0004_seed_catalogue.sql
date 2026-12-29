-- =============================================================================
-- FrailtyMap 0004: questionnaire and exercise library
--
-- review_status = 'agreed'        wording supplied in the project brief
-- review_status = 'needs_review'  DRAFT wording: the brief named the topic but not
--                                 the question or answers. See docs/QUESTIONNAIRE_REVIEW.md
--
-- Existing rows are left alone (ON CONFLICT DO NOTHING), so edits made in the
-- Supabase dashboard survive if this file is run again.
-- "rank" is only the order of answers on a chart. It is not a clinical score.
-- =============================================================================

insert into public.checkin_sections (key, title, description, sort_order) values
  ('mobility',  'Mobility',                'How you moved around today',   1),
  ('fatigue',   'Tiredness',               'How much energy you had',      2),
  ('appetite',  'Appetite and food',       'How you ate today',            3),
  ('sleep',     'Sleep',                   'How you slept last night',     4),
  ('hydration', 'Water',                   'How much water you drank',     5),
  ('wellbeing', 'Mind and mood',           'How you felt in yourself',     6)
on conflict (key) do nothing;

insert into public.checkin_questions
  (key, section_key, sort_order, short_title, question_text, help_text, input_type, options,
   min_value, max_value, unit, is_required, show_when, show_in_trends, review_status)
values
-- Mobility: agreed wording, copied exactly from the brief --------------------
('mobility_walking', 'mobility', 1, 'Walking', 'How long did you walk today?', null, 'single_choice',
 '[{"value":"none","label":"I didn''t take a walk today.","short_label":"No walk","rank":1},
   {"value":"10_20","label":"Around 10–20 minutes.","short_label":"10–20 min","rank":2},
   {"value":"20_40","label":"Around 20–40 minutes.","short_label":"20–40 min","rank":3},
   {"value":"over_40","label":"More than 40 minutes.","short_label":"Over 40 min","rank":4}]',
 null, null, null, true, null, true, 'agreed'),
('mobility_balance', 'mobility', 2, 'Balance', 'How steady did you feel while walking today?', null, 'single_choice',
 '[{"value":"walker_or_stick","label":"Needed a walker or stick.","short_label":"Walker or stick","rank":1},
   {"value":"caregiver_help","label":"Needed caregiver''s help.","short_label":"Caregiver''s help","rank":2},
   {"value":"initial_help","label":"Needed help initially but managed later.","short_label":"Help at first","rank":3},
   {"value":"independent","label":"Completely independent and steady.","short_label":"Steady alone","rank":4}]',
 null, null, null, true, '{"question":"mobility_walking","in":["10_20","20_40","over_40"]}', true, 'agreed'),
('mobility_movement', 'mobility', 3, 'Daily movement', 'How much time did you spend moving around today?', null, 'single_choice',
 '[{"value":"sedentary","label":"Almost all day sitting or lying down.","short_label":"Mostly sitting","rank":1},
   {"value":"very_little","label":"Very little movement.","short_label":"Very little","rank":2},
   {"value":"some","label":"Some movement throughout the day.","short_label":"Some","rank":3},
   {"value":"active","label":"Active throughout the day.","short_label":"Active all day","rank":4}]',
 null, null, null, true, null, true, 'agreed'),
('mobility_independence', 'mobility', 4, 'Everyday tasks', 'How easily could you complete everyday tasks such as dressing or bathing?', null, 'single_choice',
 '[{"value":"complete_assistance","label":"Needed complete assistance.","short_label":"Full help","rank":1},
   {"value":"most_tasks","label":"Needed help with most tasks.","short_label":"Help with most","rank":2},
   {"value":"few_tasks","label":"Needed help with a few tasks.","short_label":"Help with a few","rank":3},
   {"value":"independent","label":"Completed them independently.","short_label":"On my own","rank":4}]',
 null, null, null, true, null, true, 'agreed'),

-- Fatigue: DRAFT ------------------------------------------------------------
('fatigue_level', 'fatigue', 1, 'Tiredness', 'How tired did you feel today?', null, 'single_choice',
 '[{"value":"not_tired","label":"Not tired","short_label":"Not tired","rank":1},
   {"value":"a_little","label":"A little tired","short_label":"A little","rank":2},
   {"value":"quite","label":"Quite tired","short_label":"Quite tired","rank":3},
   {"value":"very","label":"Very tired","short_label":"Very tired","rank":4}]',
 null, null, null, true, null, true, 'needs_review'),
('fatigue_impact', 'fatigue', 2, 'Effect of tiredness', 'Did tiredness stop you doing things you wanted to do?', null, 'single_choice',
 '[{"value":"no","label":"No","short_label":"No","rank":1},
   {"value":"some_things","label":"Yes, some things","short_label":"Some things","rank":2},
   {"value":"most_things","label":"Yes, most things","short_label":"Most things","rank":3}]',
 null, null, null, false, '{"question":"fatigue_level","in":["a_little","quite","very"]}', true, 'needs_review'),

-- Appetite: DRAFT -----------------------------------------------------------
('appetite_level', 'appetite', 1, 'Appetite', 'How was your appetite today?', null, 'single_choice',
 '[{"value":"none","label":"I did not feel like eating","short_label":"None","rank":1},
   {"value":"less","label":"Less than usual","short_label":"Less","rank":2},
   {"value":"usual","label":"Same as usual","short_label":"Usual","rank":3},
   {"value":"more","label":"More than usual","short_label":"More","rank":4}]',
 null, null, null, true, null, true, 'needs_review'),
('appetite_reason', 'appetite', 2, 'Reason for eating less', 'What made it harder to eat?', null, 'single_choice',
 '[{"value":"not_hungry","label":"I was not hungry"},
   {"value":"taste","label":"Food did not taste good"},
   {"value":"chewing","label":"Chewing or swallowing was hard"},
   {"value":"unwell","label":"I felt unwell"},
   {"value":"other","label":"Something else"}]',
 null, null, null, false, '{"question":"appetite_level","in":["none","less"]}', false, 'needs_review'),
('appetite_meals', 'appetite', 3, 'Proper meals', 'How many proper meals did you eat today?', 'Count breakfast, lunch and dinner. Do not count snacks.', 'number',
 '[]', 0, 6, 'meals', true, null, true, 'needs_review'),

-- Sleep: DRAFT --------------------------------------------------------------
('sleep_disturbance', 'sleep', 1, 'Sleep disturbance', 'Was your sleep disturbed last night?', null, 'single_choice',
 '[{"value":"none","label":"No, I slept well","short_label":"Not disturbed","rank":1},
   {"value":"a_little","label":"Yes, a little","short_label":"A little","rank":2},
   {"value":"a_lot","label":"Yes, a lot","short_label":"A lot","rank":3}]',
 null, null, null, true, null, true, 'needs_review'),
('sleep_wakings', 'sleep', 2, 'Times awake', 'How many times did you wake up during the night?', 'Your best guess is fine.', 'number',
 '[]', 0, 15, 'times', true, null, true, 'needs_review'),
('sleep_reason', 'sleep', 3, 'Reason for waking', 'What woke you up most?', null, 'single_choice',
 '[{"value":"toilet","label":"I needed the toilet"},
   {"value":"pain","label":"Pain or discomfort"},
   {"value":"worry","label":"Worry or thoughts"},
   {"value":"noise","label":"Noise or light"},
   {"value":"other","label":"Something else"}]',
 null, null, null, false, '{"question":"sleep_wakings","min":1}', false, 'needs_review'),

-- Hydration: water in glasses is agreed; the wording is DRAFT -----------------
('hydration_glasses', 'hydration', 1, 'Water', 'How many glasses of water did you drink today?', 'Use the buttons to add or remove a glass.', 'number',
 '[]', 0, 20, 'glasses', true, null, true, 'needs_review'),

-- Mental and emotional well-being: DRAFT -------------------------------------
('wellbeing_mood', 'wellbeing', 1, 'Mood', 'How was your mood today?', null, 'single_choice',
 '[{"value":"very_low","label":"Very low","short_label":"Very low","rank":1},
   {"value":"low","label":"A little low","short_label":"A little low","rank":2},
   {"value":"okay","label":"Okay","short_label":"Okay","rank":3},
   {"value":"good","label":"Good","short_label":"Good","rank":4}]',
 null, null, null, true, null, true, 'needs_review'),
('wellbeing_memory', 'wellbeing', 2, 'Memory', 'How was your memory today?', null, 'single_choice',
 '[{"value":"forgot_many","label":"I forgot many things","short_label":"Forgot many","rank":1},
   {"value":"forgot_some","label":"I forgot some things","short_label":"Forgot some","rank":2},
   {"value":"forgot_few","label":"I forgot one or two small things","short_label":"One or two","rank":3},
   {"value":"usual","label":"I remembered things as usual","short_label":"As usual","rank":4}]',
 null, null, null, false, null, true, 'needs_review'),
('wellbeing_social', 'wellbeing', 3, 'Time with others', 'Did you talk to or spend time with other people today?', 'Phone calls count too.', 'single_choice',
 '[{"value":"not_at_all","label":"Not at all","short_label":"Not at all","rank":1},
   {"value":"a_little","label":"A little","short_label":"A little","rank":2},
   {"value":"some","label":"Some of the day","short_label":"Some","rank":3},
   {"value":"a_lot","label":"A lot","short_label":"A lot","rank":4}]',
 null, null, null, false, null, true, 'needs_review'),
('wellbeing_interest', 'wellbeing', 4, 'Interest', 'Did you enjoy the things you usually like doing?', null, 'single_choice',
 '[{"value":"not_at_all","label":"Not at all","short_label":"Not at all","rank":1},
   {"value":"a_little","label":"A little","short_label":"A little","rank":2},
   {"value":"mostly","label":"Mostly","short_label":"Mostly","rank":3},
   {"value":"as_usual","label":"Yes, as usual","short_label":"As usual","rank":4}]',
 null, null, null, false, null, true, 'needs_review')
on conflict (key) do nothing;

insert into public.exercises
  (slug, name, description, instructions, safety_note, recommended_frequency, review_status, sort_order)
values
('sit-to-stand', 'Sit to stand', 'Standing up from a chair and sitting down again.',
 array['Sit near the front of a firm chair that cannot slide.',
       'Place your feet flat on the floor, a little apart.',
       'Lean forward slowly and stand up. Hold the chair arms if you need to.',
       'Stand still for a moment until you feel steady.',
       'Lower yourself slowly back onto the chair.'],
 'Keep the chair against a wall. Have someone with you if you feel unsteady.', null, 'needs_review', 1),
('seated-knee-extension', 'Seated knee extension', 'Straightening one leg at a time while sitting.',
 array['Sit up tall on a firm chair with both feet on the floor.',
       'Slowly lift one foot and straighten that knee as far as is comfortable.',
       'Hold for a moment while you breathe normally.',
       'Lower your foot slowly to the floor.',
       'Do the same with the other leg.'],
 'Move slowly. Do not push into pain.', null, 'needs_review', 2),
('seated-marching', 'Seated marching', 'Lifting your knees one at a time, as if marching, while sitting.',
 array['Sit up tall on a firm chair with both feet on the floor.',
       'Hold the sides of the chair lightly.',
       'Lift one knee a little way, then lower it slowly.',
       'Lift the other knee, then lower it slowly.',
       'Keep going at a pace that lets you talk comfortably.'],
 'Keep your back supported if you need to.', null, 'needs_review', 3)
on conflict (slug) do nothing;
