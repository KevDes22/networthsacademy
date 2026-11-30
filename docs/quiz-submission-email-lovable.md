# Instructor email notification for manual quiz grading

## Lovable implementation request

Implement transactional instructor notifications for newly submitted manual quiz assessments. Preserve the current deployed certification RPC, mixed quiz question types, existing progress, essay reviews, and certificate eligibility. Do not reapply old certification SQL.

The database table `public.academy_module_essay_reviews` already records each accepted manual grading submission with a unique review id, learner_id, course_id, section_id, revision, submitted_at and graded_at. Use the INSERT of this table as the notification event, rather than a browser button click or a read of pending status.

- Configure a server-side transactional email provider through Lovable (e.g. Resend with a verified sender domain). Keep API keys in Lovable Secrets, never in the client or repository.
- Create a private durable email outbox through Lovable's database tooling, enqueue in the same transaction as the review insert, and use the review id as a unique deduplication key. Do not call the email provider synchronously from the grading transaction.
- Use a protected server worker or database webhook plus retry worker to process the outbox after commit. Resolve the assigned instructor through courses.instructor_id and profiles.id, using the registered profile email. Verify the recipient is the assigned instructor with appropriate permissions. Do not accept recipient addresses from learners. For unassigned courses or missing recipient details, record an actionable admin-visible delivery failure; do not email unrelated users.
- Include learner full name, course title, module title, submission time, and a link to the authenticated instructor courses page: https://networthsacademy.lovable.app/instructor/courses. Never include submitted answers or answer keys in email. Escape interpolated HTML or use plain text.
- Use provider idempotency keys based on review id and durable delivery state, with bounded retries and admin-visible failures. Prevent concurrent sends. A provider error must not invalidate a successfully saved quiz submission.
- Do not send for auto-graded quizzes, page refreshes, failed submissions, or repeated reads of pending review. A newly accepted retake can generate its own notification.

Subject: New quiz submission — Networths Academy

Body (plain text):

Hey [Instructor name],

Your student at Networths Academy has just submitted their quiz answers and is awaiting your review.

Learner: [Learner name]
Course: [Course title]
Module: [Module title]
Submitted: [Submission time]

Please review and grade this submission within 24 hours.

Review submission: https://networthsacademy.lovable.app/instructor/courses

Thank you for supporting our champions.
Networths Academy

## Acceptance tests

1. Submit a mixed quiz containing an essay; confirm the existing review is saved, the learner sees the 24-hour confirmation, and one notification reaches the assigned instructor.
2. Refresh and retry a duplicate pending submission; no duplicate email.
3. Submit an auto-graded quiz; no manual-grading notification.
4. Simulate provider failure; review is still saved and retry state is recorded.
5. Confirm another instructor cannot see or receive the submission.
6. Grade the review; verify the learner's score, progress and certificate eligibility still work.
7. Verify no email is triggered retroactively for existing reviews during deployment.

The learner confirmation is implemented in the application. Email delivery is not enabled by this document; Lovable must configure the provider, deploy the database event/outbox and worker, and test delivery.
