-- Realtime publication
-- Source: docs/database.md section 8

alter publication supabase_realtime add table
  public.jobs,            -- progress bars, "Building your study kit... 64%"
  public.materials,       -- uploaded -> processing (progress) -> ready / failed
  public.study_sets,      -- queued -> generating -> ready / failed
  public.tutor_messages,  -- assistant reply pending -> streaming -> complete
  public.test_answers;    -- submitted -> graded (feedback appears)

