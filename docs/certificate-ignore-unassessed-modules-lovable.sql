-- Repair existing certification RPC after mixed-module-quizzes-lovable.sql.
-- Replaces only the function; preserves tables, attempts, reviews, certificates.
-- Keep all published sections in the response for navigation; only quiz-bearing
-- sections count toward eligibility. Apply using the SQL editor.
BEGIN;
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
  response jsonb;
  question jsonb;
  question_type text;
  position integer;
  auto_points integer := 0;
  essays jsonb := '[]'::jsonb;
  question_count integer;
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
      IF EXISTS (SELECT 1 FROM public.academy_module_essay_reviews r
        WHERE r.learner_id = learner AND r.section_id = section_uuid AND r.graded_at IS NULL) THEN
        RAISE EXCEPTION 'Your quiz is already awaiting essay review.' USING ERRCODE = '22023';
      END IF;
      IF EXISTS (SELECT 1 FROM public.academy_module_progress p
        WHERE p.learner_id = learner AND p.section_id = section_uuid AND p.passed
          AND p.quiz_revision = quiz.revision) THEN
        RAISE EXCEPTION 'You have already passed this quiz.' USING ERRCODE = '22023';
      END IF;
      question_count := jsonb_array_length(quiz.questions);
      IF jsonb_typeof(answers) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Answer all questions.' USING ERRCODE = '22023';
      END IF;
      IF jsonb_array_length(answers) <> question_count THEN
        RAISE EXCEPTION 'Answer all questions.' USING ERRCODE = '22023';
      END IF;

      FOR position IN 0..question_count - 1 LOOP
        question := quiz.questions -> position;
        response := answers -> position;
        question_type := coalesce(question ->> 'type', CASE WHEN jsonb_typeof(question -> 'choices') = 'array' THEN 'multiple_choice' ELSE 'essay' END);
        IF question_type = 'multiple_choice' THEN
          IF jsonb_typeof(response) <> 'number' OR response::text !~ '^[0-3]$' THEN
            RAISE EXCEPTION 'Answer all questions.' USING ERRCODE = '22023';
          END IF;
          IF response = question -> 'correct' THEN auto_points := auto_points + 1; END IF;
        ELSE
          IF jsonb_typeof(response) <> 'string' OR (response #>> '{}') !~ '[^[:space:]]'
            OR char_length(response #>> '{}') > (CASE WHEN question_type = 'essay' THEN 5000 ELSE 200 END) THEN
            RAISE EXCEPTION 'Answer all questions within their length limits.' USING ERRCODE = '22023';
          END IF;
          IF question_type = 'essay' THEN
            essays := essays || jsonb_build_array(jsonb_build_object(
              'prompt', question ->> 'prompt', 'answer', response #>> '{}'));
          ELSIF EXISTS (SELECT 1 FROM jsonb_array_elements_text(question -> 'accepted') AS accepted(value)
            WHERE lower(btrim(regexp_replace(value, '[[:space:]]+', ' ', 'g'))) =
              lower(btrim(regexp_replace(response #>> '{}', '[[:space:]]+', ' ', 'g')))) THEN
            auto_points := auto_points + 1;
          END IF;
        END IF;
      END LOOP;

      IF jsonb_array_length(essays) > 0 THEN
        INSERT INTO public.academy_module_essay_reviews
          (learner_id, course_id, section_id, revision, essays, auto_points)
        VALUES (learner, course_uuid, section_uuid, quiz.revision, essays, auto_points);
        UPDATE public.academy_module_progress p SET score = NULL, passed = false, quiz_revision = quiz.revision
        WHERE p.learner_id = learner AND p.course_id = course_uuid AND p.section_id = section_uuid;
      ELSE
        result_score := floor(100.0 * auto_points / question_count)::integer;
        result_passed := result_score >= quiz.pass_percent;
        UPDATE public.academy_module_progress p
        SET quiz_revision = quiz.revision, score = result_score, passed = result_passed
        WHERE p.learner_id = learner AND p.course_id = course_uuid AND p.section_id = section_uuid;
      END IF;
    END IF;
  END IF;

  SELECT count(*) FILTER (WHERE q.section_id IS NOT NULL),
    count(*) FILTER (WHERE q.section_id IS NOT NULL AND p.passed AND p.quiz_revision = q.revision),
    coalesce(jsonb_agg(
      jsonb_build_object(
        'sectionId', s.id, 'completed', p.completed_at IS NOT NULL,
        'passed', coalesce(p.passed AND p.quiz_revision = q.revision, false),
        'hasQuiz', q.section_id IS NOT NULL,
        'pendingReview', EXISTS (
          SELECT 1 FROM public.academy_module_essay_reviews r
          WHERE r.learner_id = learner AND r.section_id = s.id AND r.graded_at IS NULL
        ),
        'score', CASE WHEN p.quiz_revision = q.revision THEN p.score END,
        'quiz', CASE WHEN q.section_id IS NOT NULL AND p.completed_at IS NOT NULL THEN
          jsonb_build_object('revision', q.revision, 'passPercent', q.pass_percent,
            'questions', (SELECT jsonb_agg(jsonb_build_object('prompt', item.value -> 'prompt',
              'type', coalesce(item.value ->> 'type', CASE WHEN jsonb_typeof(item.value -> 'choices') = 'array' THEN 'multiple_choice' ELSE 'essay' END)) ||
              CASE WHEN coalesce(item.value ->> 'type', CASE WHEN jsonb_typeof(item.value -> 'choices') = 'array' THEN 'multiple_choice' ELSE 'essay' END) = 'multiple_choice'
                THEN jsonb_build_object('choices', item.value -> 'choices') ELSE '{}'::jsonb END ORDER BY item.position)
              FROM jsonb_array_elements(q.questions) WITH ORDINALITY item(value, position)))
          END
      ) ORDER BY s.position, s.created_at, s.id
    ), '[]'::jsonb)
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
REVOKE ALL ON FUNCTION public.academy_course_certification(uuid, text, uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.academy_course_certification(uuid, text, uuid, uuid, jsonb) TO authenticated;
COMMIT;
