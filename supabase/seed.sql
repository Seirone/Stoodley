-- Local test seed: demo learner Maya Reyes (docs/database.md section 10).
-- NEVER run against production. Run as postgres / superuser (bypasses RLS and column grants).

insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
values (
  '11111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'maya@example.com', now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{"full_name":"Maya Reyes"}'::jsonb)
on conflict (id) do nothing;
-- The on_auth_user_created trigger has now created her profile and a free entitlement.

do $$
declare
  v_uid  uuid := (select id from auth.users where email = 'maya@example.com');
  v_calc uuid; v_bio uuid; v_psy uuid; v_his uuid;
  v_pdf  uuid; v_set uuid;
  v_t_krebs uuid; v_t_deriv uuid; v_t_chain uuid; v_t_limits uuid;
  v_exam_calc uuid;
begin
  update public.profiles set
    study_level = 'college', subjects = array['Biology', 'Calculus', 'Psychology', 'World History'],
    goals = array['ace_exams', 'daily_habit'], daily_goal_minutes = 30, timezone = 'America/Los_Angeles',
    onboarded_at = now(), podcast_default_speed = 1.25
  where id = v_uid;

  -- Pro first, otherwise the Free 2-course limit blocks the 4 courses.
  update public.entitlements set plan = 'pro', billing_period = 'yearly', store = 'app_store',
    status = 'active', current_period_end = '2027-01-12', will_renew = true
  where user_id = v_uid;

  insert into public.courses (user_id, name, code, instructor, color, term, mastery)
  values (v_uid, 'Calculus I', 'MATH 151', 'Prof. Okafor', 'violet', 'Fall 2026', 72) returning id into v_calc;
  insert into public.courses (user_id, name, code, instructor, color, term, mastery)
  values (v_uid, 'Biology 101', 'BIO 101', 'Dr. Alvarez', 'green', 'Fall 2026', 64) returning id into v_bio;
  insert into public.courses (user_id, name, code, instructor, color, term, mastery)
  values (v_uid, 'Intro to Psychology', 'PSYC 110', 'Dr. Chen', 'pink', 'Fall 2026', 48) returning id into v_psy;
  insert into public.courses (user_id, name, code, instructor, color, term, mastery)
  values (v_uid, 'World History', 'HIST 120', 'Prof. Martin', 'orange', 'Fall 2026', 30) returning id into v_his;

  -- add_to_planner = false so the seed does not queue generate_plan jobs; sessions are seeded below.
  insert into public.exams (user_id, course_id, name, starts_at, has_time, score_percent, add_to_planner) values
    (v_uid, v_calc, 'Final exam', '2026-12-10 14:00 America/Los_Angeles', true,  null, false),
    (v_uid, v_bio,  'Final exam', '2026-12-14 09:00 America/Los_Angeles', true,  null, false),
    (v_uid, v_bio,  'Midterm',    '2026-10-22 09:00 America/Los_Angeles', true,  84,   false),
    (v_uid, v_psy,  'Final exam', '2026-12-17 00:00 America/Los_Angeles', false, null, false),
    (v_uid, v_his,  'Final exam', '2026-12-19 00:00 America/Los_Angeles', false, null, false);
  select id into v_exam_calc from public.exams where course_id = v_calc and name = 'Final exam';

  insert into public.topics (user_id, course_id, name, mastery) values
    (v_uid, v_bio, 'Glycolysis', 92), (v_uid, v_bio, 'Electron transport chain', 41),
    (v_uid, v_calc, 'Derivative rules', 83), (v_uid, v_calc, 'Related rates', 50),
    (v_uid, v_psy, 'Memory models', 48);
  insert into public.topics (user_id, course_id, name, mastery) values (v_uid, v_bio,  'Krebs cycle', 64) returning id into v_t_krebs;
  insert into public.topics (user_id, course_id, name, mastery) values (v_uid, v_calc, 'Chain rule', 60) returning id into v_t_chain;
  insert into public.topics (user_id, course_id, name, mastery) values (v_uid, v_calc, 'Limits & continuity', 100) returning id into v_t_limits;
  select id into v_t_deriv from public.topics where course_id = v_calc and name = 'Derivative rules';

  -- Materials
  insert into public.materials (user_id, course_id, kind, status, title, page_count, size_bytes, progress, processed_at)
  values (v_uid, v_bio, 'pdf', 'ready', 'Lecture 12 – Cellular Respiration', 46, 4404019, 100, now())
  returning id into v_pdf;
  insert into public.materials (user_id, course_id, kind, status, title, page_count, size_bytes, progress, processed_at) values
    (v_uid, v_bio, 'slides', 'processing', 'Week 6 Slides – Krebs Cycle', 32, 9332326, 64, null),
    (v_uid, v_bio, 'pdf',    'ready', 'Ch. 9 – Photosynthesis (textbook)', 28, 3100000, 100, now()),
    (v_uid, v_bio, 'doc',    'ready', 'Lab notes – Enzymes', 4, 319488, 100, now()),
    (v_uid, v_bio, 'image',  'ready', 'Whiteboard – ATP synthase', null, 2100000, 100, now());
  insert into public.materials (user_id, course_id, kind, status, title, duration_seconds, recorded_at, progress, processed_at)
  values (v_uid, v_bio, 'recording', 'ready', 'Lecture recording · Nov 30', 3060, '2026-11-30 10:00 America/Los_Angeles', 100, now());
  insert into public.materials (user_id, course_id, kind, status, title, text_content, progress, processed_at)
  values (v_uid, v_psy, 'text', 'ready', 'Typed notes – Memory', 'Atkinson-Shiffrin: sensory, short-term, long-term.', 100, now());

  -- Notes set
  insert into public.study_sets (user_id, course_id, kind, status, title, difficulty, item_count, content, last_studied_at)
  values (v_uid, v_bio, 'notes', 'ready', 'Cellular Respiration', 'medium', 4, jsonb_build_object(
    'summary', 'Cells convert glucose into ATP through glycolysis, the Krebs cycle and the electron transport chain.',
    'key_points', jsonb_build_array('Glycolysis happens in the cytoplasm', 'Krebs cycle runs in the mitochondrial matrix', 'ETC makes most of the ATP'),
    'sections', jsonb_build_array(
      jsonb_build_object('title', 'Overview', 'body', 'Cellular respiration releases energy from glucose.', 'page', 2),
      jsonb_build_object('title', 'Glycolysis', 'body', 'Glucose is split into two pyruvate.', 'page', 8),
      jsonb_build_object('title', 'Krebs cycle', 'body', 'Acetyl-CoA is oxidised, producing NADH and FADH2.', 'page', 19, 'exam_hint', 'Know the inputs and outputs.'),
      jsonb_build_object('title', 'Electron transport chain', 'body', 'A proton gradient drives ATP synthase.', 'page', 31)),
    'key_terms', jsonb_build_array(jsonb_build_object('term', 'ATP', 'definition', 'The cell''s energy currency.'))),
    now() - interval '1 day')
  returning id into v_set;
  insert into public.study_set_materials (study_set_id, material_id, user_id) values (v_set, v_pdf, v_uid);

  -- Flashcard deck, 8 cards (item_count is kept in sync by trigger)
  insert into public.study_sets (user_id, course_id, kind, status, title, difficulty, last_studied_at)
  values (v_uid, v_bio, 'flashcards', 'ready', 'Krebs Cycle', 'medium', now() - interval '2 hours')
  returning id into v_set;
  insert into public.study_set_materials (study_set_id, material_id, user_id) values (v_set, v_pdf, v_uid);
  insert into public.flashcards (user_id, study_set_id, topic_id, position, front, back, memory_tip, state, reps, stability, difficulty, due, last_review)
  select v_uid, v_set, v_t_krebs, g.n, g.f, g.b, g.tip,
         case when g.n <= 3 then 2 when g.n <= 5 then 1 else 0 end,
         case when g.n <= 5 then 3 else 0 end,
         case when g.n <= 3 then 6.5 else 0 end,
         case when g.n <= 3 then 5.0 else 0 end,
         now() + case when g.n <= 3 then interval '3 days' else interval '0' end,
         case when g.n <= 5 then now() - interval '1 day' end
  from (values
    (1, 'Where does the Krebs cycle take place?', 'In the mitochondrial matrix.', null),
    (2, 'What 2-carbon molecule enters the Krebs cycle?', 'Acetyl-CoA.', null),
    (3, 'How many CO2 are released per turn of the cycle?', 'Two.', 'Two out, two in.'),
    (4, 'Net ATP (or GTP) made per turn?', 'One.', null),
    (5, 'Which electron carriers are produced?', 'NADH and FADH2.', null),
    (6, 'What 4-carbon molecule is regenerated?', 'Oxaloacetate.', null),
    (7, 'Which enzyme makes citrate?', 'Citrate synthase.', null),
    (8, 'Where does the electron transport chain sit?', 'The inner mitochondrial membrane.', null)
  ) as g(n, f, b, tip);

  -- Quiz, 5 questions
  insert into public.study_sets (user_id, course_id, kind, status, title, difficulty, settings, last_studied_at)
  values (v_uid, v_calc, 'quiz', 'ready', 'Derivative Rules', 'medium',
          '{"question_count":10,"timed":false}'::jsonb, now() - interval '5 hours')
  returning id into v_set;
  insert into public.quiz_questions (user_id, study_set_id, topic_id, position, prompt, choices, correct_index, explanation, source_label)
  select v_uid, v_set, g.t, g.n, g.p, g.c::jsonb, g.i, g.e, 'Lecture 10 slides, p. ' || (g.n + 3)
  from (values
    (1, v_t_deriv,  'd/dx of x^3?', '["x^2","3x^2","3x","x^3"]', 1, 'Power rule: bring the exponent down.'),
    (2, v_t_deriv,  'd/dx of sin x?', '["cos x","-cos x","-sin x","tan x"]', 0, 'The derivative of sine is cosine.'),
    (3, v_t_chain,  'd/dx of (2x+1)^3?', '["3(2x+1)^2","6(2x+1)^2","6(2x+1)","(2x+1)^2"]', 1, 'Chain rule: outer derivative times inner derivative 2.'),
    (4, v_t_deriv,  'd/dx of e^x?', '["x e^(x-1)","e^x","e","1"]', 1, 'e^x is its own derivative.'),
    (5, v_t_limits, 'lim x->0 of sin(x)/x?', '["0","1","infinity","undefined"]', 1, 'A standard limit equal to 1.')
  ) as g(n, t, p, c, i, e);
  update public.study_sets set item_count = 5 where id = v_set;
  insert into public.quiz_attempts (user_id, study_set_id, question_count, correct_count, score_percent, duration_seconds, started_at, finished_at)
  values (v_uid, v_set, 5, 4, 80, 342, now() - interval '5 hours', now() - interval '5 hours' + interval '342 seconds');

  -- Today's plan (Dec 1): 2 of 4 done
  insert into public.study_sessions (user_id, course_id, exam_id, day, start_time, kind, title, duration_minutes, done) values
    (v_uid, v_bio,  null,        '2026-12-01', null,    'flashcards',   'Flashcards · Cellular Respiration', 15, true),
    (v_uid, v_calc, v_exam_calc, '2026-12-01', '16:00', 'quiz',         'Quiz · Derivative rules',           10, true),
    (v_uid, v_calc, null,        '2026-12-01', null,    'written_test', 'Written test · Limits & continuity', 20, false),
    (v_uid, v_psy,  null,        '2026-12-01', '19:30', 'lesson',       'Lesson · Memory models',            20, false);

  -- 12-day current streak (Nov 20 - Dec 1) and a 19-day best (Oct 1 - Oct 19)
  insert into public.study_activity (user_id, day, minutes_studied, cards_reviewed)
  select v_uid, d::date, 30 + (random() * 40)::int, (random() * 40)::int
  from generate_series(date '2026-11-20', date '2026-12-01', interval '1 day') d
  union all
  select v_uid, d::date, 25, 20
  from generate_series(date '2026-10-01', date '2026-10-19', interval '1 day') d;

  insert into public.user_badges (user_id, badge) values
    (v_uid, 'streak_7'), (v_uid, 'perfect_quiz'), (v_uid, 'cards_1000'), (v_uid, 'night_owl');
end $$;
