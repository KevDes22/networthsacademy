import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import type { ModuleCertification, QuizAnswer } from "@/lib/academy-certification";

export function ModuleQuiz({
  module,
  onComplete,
  onSubmit,
  busy,
  notificationStatus = "idle",
  quizHeadingId,
}: {
  module: ModuleCertification;
  quizHeadingId: string;
  onComplete: () => void;
  onSubmit: (revision: string, answers: QuizAnswer[]) => void;
  busy: boolean;
  notificationStatus?: "idle" | "sending" | "sent" | "failed";
}) {
  return (
    <div className="mt-5 space-y-3 border-t border-border pt-4">
      {module.completed ? (
        <p className="text-sm font-medium text-primary">Module completed</p>
      ) : (
        <Button disabled={busy} onClick={onComplete}>
          Mark as completed
        </Button>
      )}
      {module.completed && (
        <h3
          id={quizHeadingId}
          tabIndex={-1}
          className="scroll-mt-6 font-semibold focus-visible:outline-primary"
        >
          Module quiz
        </h3>
      )}
      {module.completed &&
        (module.passed ? (
          <p role="status" className="text-sm font-medium text-primary">
            Quiz passed · {module.score}%
          </p>
        ) : module.pendingReview ? (
          <div role="status" className="space-y-2 rounded-md border border-primary/30 bg-primary/5 p-4">
            <p className="font-semibold text-primary">Hi, champion!</p>
            <p className="text-sm">Thanks for submitting your answers to the quiz. Your instructor will grade your submission. Please allow up to 24 hours for grading.</p>
            <p className="text-sm font-medium">Status: Awaiting instructor review</p>
            {notificationStatus === "sending" && <p className="text-xs text-muted-foreground">Sending instructor email notification…</p>}
            {notificationStatus === "sent" && <p className="text-xs text-primary">Instructor email notification sent successfully.</p>}
            {notificationStatus === "failed" && <p className="text-xs text-destructive">Your answers were saved, but the instructor email could not be sent. Please contact the Academy.</p>}
          </div>
        ) : module.quiz ? (
          <LearnerQuiz
            key={module.quiz.revision}
            quiz={module.quiz}
            busy={busy}
            onSubmit={onSubmit}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            The instructor hasn’t set this module’s quiz yet.
          </p>
        ))}
      {module.completed && !module.passed && !module.pendingReview && module.score !== null && (
        <p role="status" className="text-sm">
          Score {module.score}%. Review the module and try again.
        </p>
      )}
    </div>
  );
}

function LearnerQuiz({
  quiz,
  busy,
  onSubmit,
}: {
  quiz: NonNullable<ModuleCertification["quiz"]>;
  busy: boolean;
  onSubmit: (revision: string, answers: QuizAnswer[]) => void;
}) {
  const [answers, setAnswers] = useState<Record<number, QuizAnswer>>({});
  const ready = quiz.questions.every(
    (_, index) =>
      typeof answers[index] === "number" || Boolean(String(answers[index] ?? "").trim()),
  );
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || busy) return;
        onSubmit(
          quiz.revision,
          quiz.questions.map((_, index) => answers[index]!),
        );
      }}
    >
      <p className="text-sm text-muted-foreground">Pass mark {quiz.passPercent}%</p>
      {quiz.questions.map((question, index) => (
        <fieldset key={index} disabled={busy} className="space-y-2 rounded-md border p-3">
          <legend className="px-1 font-medium">{question.prompt}</legend>
          {question.type === "multiple_choice" ? (
            question.choices.map((choice, choiceIndex) => (
              <label key={choiceIndex} className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name={`question-${index}`}
                  required
                  checked={answers[index] === choiceIndex}
                  className="mt-0.5 accent-primary"
                  onChange={() => setAnswers({ ...answers, [index]: choiceIndex })}
                />
                {choice}
              </label>
            ))
          ) : question.type === "essay" ? (
            <textarea
              aria-label="Essay answer"
              className="field min-h-28"
              required
              maxLength={5000}
              value={answers[index] ?? ""}
              onChange={(e) => setAnswers({ ...answers, [index]: e.target.value })}
            />
          ) : (
            <input
              aria-label="Fill in the blank"
              className="field"
              required
              maxLength={200}
              value={answers[index] ?? ""}
              onChange={(e) => setAnswers({ ...answers, [index]: e.target.value })}
            />
          )}
        </fieldset>
      ))}
      <Button type="submit" disabled={busy || !ready}>
        {busy ? "Submitting…" : "Submit quiz"}
      </Button>
    </form>
  );
}

export function CertificateRequest({
  eligible,
  certificateId,
  busy,
  modules,
  onRequest,
}: {
  eligible: boolean;
  certificateId: string | null;
  busy: boolean;
  modules: { title: string; completed: boolean; passed: boolean; pendingReview: boolean; hasQuiz: boolean }[];
  onRequest: () => void;
}) {
  const passedCount = modules.filter((module) => module.passed).length;
  return (
    <section className="mt-6 rounded-md border border-border p-5">
      <h2 className="font-semibold">Course certificate</h2>
      {certificateId ? (
        <Button className="mt-3" asChild>
          <Link to="/dashboard/certificates" search={{ certificate: certificateId }}>
            View certificate
          </Link>
        </Button>
      ) : (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            {eligible
              ? "You’ve passed every published module quiz and can request your certificate."
              : `Certificate progress: ${passedCount} of ${modules.length} published modules passed.`}
          </p>
          {!eligible && modules.length > 0 && (
            <ul className="mt-3 space-y-2 text-sm" aria-label="Certificate requirements">
              {modules.map((module) => {
                const status = module.passed
                  ? "Quiz passed"
                  : module.pendingReview
                    ? "Essay answers awaiting instructor review"
                    : !module.completed
                      ? "Complete this module first"
                      : !module.hasQuiz
                        ? "No quiz has been published by the instructor"
                        : "Quiz not passed — retake required";
                return (
                  <li key={module.title} className="flex flex-wrap items-start justify-between gap-2 border-t border-border pt-2">
                    <span className="font-medium">{module.title}</span>
                    <span className={module.passed ? "text-primary" : "text-muted-foreground"}>{status}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 text-sm text-muted-foreground">
            Every published module must be completed and its current quiz passed. If a module has no quiz, contact your instructor.
          </p>
          <Button className="mt-3" disabled={busy || !eligible} onClick={onRequest}>
            {busy && eligible ? "Please wait…" : "Request certificate"}
          </Button>
        </>
      )}
    </section>
  );
}
