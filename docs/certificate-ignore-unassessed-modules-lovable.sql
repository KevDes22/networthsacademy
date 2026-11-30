-- Apply this patch in the Lovable Supabase SQL editor for an existing
-- Networths Academy deployment. It does not recreate tables or alter learner
-- progress/certificate records.
--
-- Policy: only published course sections that have a quiz configured are
-- assessed for certificate eligibility. Published orientation/information
-- sections without a quiz are excluded from the required-module count.
-- A course must still have at least one assessed module, and every assessed
-- module must be completed and passed on its current quiz revision.
--
-- Existing issued certificates and quiz attempts are preserved.

CREATE OR REPLACE FUNCTION public.academy_course_certification(
  course_uuid uuid, operation text DEFAULT 'read', section_uuid uuid DEFAULT NULL,
  quiz_revision uuid DEFAULT NULL, answers jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  learner uuid := auth.uid();
  module_count integer;
  passed_count integer;
  module_state jsonb;
  course_name text;
  display_name text;
  quiz public.academy_module_quizzes%ROWTYPE;
  result_score integer;
  result_passed boolean;
  certificate_uuid uuid;
BEGIN
  IF NOT public.academy_is_verified_learner() OR operation IS NULL
    OR operation NOT IN ('read', 'complete', 'submit', 'issue') THEN
    RAISE EXCEPTION 'Course certification is unavailable.' USING ERRCODE = '42501';
  END IF;

  IF operation = 'read' THEN
    SELECT c.title INTO course_name FROM public.courses c
      WHERE c.id = course_uuid AND c.status = 'published';
    PERFORM 1 FROM public.course_enrollments e
      WHERE e.course_id = course_uuid AND e.learner_id = learner;
  ELSE
    SELECT c.title INTO course_name FROM public.courses c
      WHERE c.id = course_uuid AND c.status = 'published' FOR SHARE;
    PERFORM 1 FROM public.course_enrollments e
      WHERE e.course_id = course_uuid AND e.learner_id = learner FOR UPDATE;
  END IF;
  IF course_name IS NULL OR NOT FOUND THEN
    RAISE EXCEPTION 'Course certification is unavailable.' USING ERRCODE = '42501';
  END IF;

  IF operation IN ('complete', 'submit') THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.course_lessons l
      WHERE l.course_id = course_uuid AND l.section_id = section_uuid AND l.status = 'published'
    ) THEN
      RAISE EXCEPTION 'This module is unavailable.' USING ERRCODE = '22023';
    END IF;
    IF operation = 'complete' THEN
      INSERT INTO public.academy_module_progress (learner_id, course_id, section_id)
      VALUES (learner, course_uuid, section_uuid) ON CONFLICT DO NOTHING;
    ELSE
      SELECT q.* INTO quiz FROM public.academy_module_quizzes q WHERE q.section_id = section_uuid;
      IF NOT FOUND OR quiz.revision IS DISTINCT FROM quiz_revision
        OR NOT EXISTS (
          SELECT 1 FROM public.academy_module_progress p
          WHERE p.learner_id = learner AND p.course_id = course_uuid AND p.section_id = section_uuid
        ) THEN
        RAISE EXCEPTION 'Complete the module and load its current quiz before submitting.' USING ERRCODE = '22023';
      END IF;
      IF jsonb_typeof(answers) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Answer all questions.' USING ERRCODE = '22023';
      END IF;
      IF jsonb_array_length(answers) <> jsonb_array_length(quiz.questions) OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(answers) AS answer(value)
        WHERE jsonb_typeof(value) <> 'number' OR value::text !~ '^[0-3]$'
      ) THEN
        RAISE EXCEPTION 'Answer all questions.' USING ERRCODE = '22023';
      END IF;
      SELECT floor(100.0 * count(*) FILTER (WHERE a.value = q.value -> 'correct')
        / jsonb_array_length(quiz.questions))::integer INTO result_score
      FROM jsonb_array_elements(answers) WITH ORDINALITY a(value, position)
      JOIN jsonb_array_elements(quiz.questions) WITH ORDINALITY q(value, position) USING (position);
      result_passed := result_score >= quiz.pass_percent;
      UPDATE public.academy_module_progress p
      SET quiz_revision = quiz.revision, score = result_score, passed = result_passed
      WHERE p.learner_id = learner AND p.course_id = course_uuid AND p.section_id = section_uuid
        AND NOT (p.quiz_revision IS NOT DISTINCT FROM quiz.revision AND p.passed);
    END IF;
  END IF;

  -- Only sections with a published quiz are assessed for certificate eligibility.
  -- Published orientation/information sections without quizzes are intentionally excluded.
  SELECT count(*) FILTER (WHERE q.section_id IS NOT NULL),
    count(*) FILTER (WHERE q.section_id IS NOT NULL AND p.passed AND p.quiz_revision = q.revision),
    coalesce(jsonb_agg(
      jsonb_build_object(
        'sectionId', s.id, 'completed', p.completed_at IS NOT NULL,
        'passed', coalesce(p.passed AND p.quiz_revision = q.revision, false),
        'hasQuiz', q.section_id IS NOT NULL,
        'score', CASE WHEN p.quiz_revision = q.revision THEN p.score END,
        'quiz', CASE WHEN p.completed_at IS NOT NULL THEN
          jsonb_build_object('revision', q.revision, 'passPercent', q.pass_percent,
            'questions', (SELECT jsonb_agg(jsonb_build_object(
              'type', coalesce(item.value -> 'type',
                CASE WHEN jsonb_typeof(item.value -> 'choices') = 'array'
                  THEN '"multiple_choice"'::jsonb ELSE '"essay"'::jsonb END),
              'prompt', item.value -> 'prompt',
              'choices', item.value -> 'choices'
            ) ORDER BY item.position)
              FROM jsonb_array_elements(q.questions) WITH ORDINALITY item(value, position)))
          END
      ) ORDER BY s.position, s.created_at, s.id
    ) FILTER (WHERE q.section_id IS NOT NULL), '[]'::jsonb)
  INTO module_count, passed_count, module_state
  FROM public.course_sections s
  LEFT JOIN public.academy_module_quizzes q ON q.section_id = s.id
  LEFT JOIN public.academy_module_progress p ON p.learner_id = learner AND p.section_id = s.id AND p.course_id = course_uuid
  WHERE s.course_id = course_uuid AND EXISTS (
    SELECT 1 FROM public.course_lessons l
    WHERE l.section_id = s.id AND l.course_id = course_uuid AND l.status = 'published'
  );

  SELECT c.id INTO certificate_uuid FROM public.academy_certificates c
  WHERE c.learner_id = learner AND c.course_id = course_uuid;
  IF operation = 'issue' AND certificate_uuid IS NULL THEN
    IF module_count = 0 OR passed_count <> module_count THEN
      RAISE EXCEPTION 'Pass the quiz for every published module first.' USING ERRCODE = '22023';
    END IF;
    SELECT nullif(btrim(p.full_name), '') INTO display_name FROM public.profiles p WHERE p.id = learner;
    IF display_name IS NULL THEN
      RAISE EXCEPTION 'Add your full name to your profile first.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.academy_certificates (learner_id, course_id, learner_name, course_title)
    VALUES (learner, course_uuid, display_name, course_name) RETURNING id INTO certificate_uuid;
  END IF;

  RETURN jsonb_build_object('modules', module_state, 'certificateId', certificate_uuid,
    'eligible', module_count > 0 AND passed_count = module_count);
END;
$$;

-- Preserve the authenticated-only execution policy on the replaced function.
REVOKE ALL ON FUNCTION public.academy_course_certification(uuid, text, uuid, uuid, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.academy_course_certification(uuid, text, uuid, uuid, jsonb)
  TO authenticated;
