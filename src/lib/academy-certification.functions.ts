import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database, Json } from "@/integrations/supabase/types";
import {
  authoredQuiz,
  certificateList,
  courseCertification,
  essayReviewList,
} from "@/lib/academy-certification";

const sectionId = z.string().uuid();
const courseId = z.string().uuid();
const learnerInput = z.discriminatedUnion("operation", [
  z.object({ courseId, operation: z.enum(["read", "issue"]) }),
  z.object({ courseId, operation: z.literal("complete"), sectionId }),
  z.object({
    courseId,
    operation: z.literal("submit"),
    sectionId,
    revision: z.string().uuid(),
    answers: z
      .array(z.union([z.number().int().min(0).max(3), z.string().trim().min(1).max(5000)]))
      .min(1)
      .max(20),
  }),
]);

type CertificationDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Functions"> & {
    Functions: Database["public"]["Functions"] & {
      academy_manage_module_quiz: { Args: { section_uuid: string; payload?: Json }; Returns: Json };
      academy_course_certification: {
        Args: {
          course_uuid: string;
          operation: string;
          section_uuid?: string;
          quiz_revision?: string;
          answers?: Json;
        };
        Returns: Json;
      };
      academy_review_module_essays: {
        Args: { section_uuid: string; review_uuid?: string; grades?: Json };
        Returns: Json;
      };
      academy_list_certificates: { Args: Record<never, never>; Returns: Json };
    };
  };
};
function certificationClient(client: SupabaseClient<Database>) {
  // Lovable owns generated database types. This describes the migration contract.
  return client as unknown as SupabaseClient<CertificationDatabase>;
}
function certificationError(error: { code: string; message: string }) {
  if (error.code === "PGRST202" || error.code === "42883") {
    return new Error("Quizzes and certificates are temporarily unavailable.");
  }
  if (error.code === "22023") return new Error(error.message);
  return new Error("This quiz or certificate is unavailable. Refresh and try again.");
}

export const manageModuleQuiz = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ sectionId, quiz: authoredQuiz.optional() }))
  .handler(async ({ context, data }) => {
    const result = await certificationClient(context.supabase).rpc("academy_manage_module_quiz", {
      section_uuid: data.sectionId,
      ...(data.quiz ? { payload: data.quiz } : {}),
    });
    if (result.error) throw certificationError(result.error);
    return authoredQuiz.nullable().parse(result.data);
  });

export const updateCourseCertification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(learnerInput)
  .handler(async ({ context, data }) => {
    const result = await certificationClient(context.supabase).rpc("academy_course_certification", {
      course_uuid: data.courseId,
      operation: data.operation,
      ...("sectionId" in data ? { section_uuid: data.sectionId } : {}),
      ...(data.operation === "submit"
        ? { quiz_revision: data.revision, answers: data.answers }
        : {}),
    });
    if (result.error) throw certificationError(result.error);
    const certification = courseCertification.parse(result.data);
    return certification;
  });

export const listAcademyCertificates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const result = await certificationClient(context.supabase).rpc("academy_list_certificates");
    if (result.error) throw certificationError(result.error);
    const certificates = certificateList.parse(result.data);
    const missingIds = certificates
      .filter((certificate) => !certificate.leadInstructorName?.trim())
      .map(({ id }) => id);
    if (!missingIds.length) return certificates;

    // Resolve only certificates already returned by the owner-scoped RPC.
    const currentNames = await currentCertificateInstructors(context.userId, missingIds);
    return certificates.map((certificate) => ({
      ...certificate,
      currentLeadInstructorName: currentNames.get(certificate.id),
    }));
  });

export const reviewModuleEssays = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      sectionId,
      review: z
        .object({ id: z.string().uuid(), grades: z.array(z.boolean()).min(1).max(20) })
        .optional(),
    }),
  )
  .handler(async ({ context, data }) => {
    const result = await certificationClient(context.supabase).rpc("academy_review_module_essays", {
      section_uuid: data.sectionId,
      ...(data.review ? { review_uuid: data.review.id, grades: data.review.grades } : {}),
    });
    if (result.error) throw certificationError(result.error);
    return essayReviewList.parse(result.data);
  });

// A certificate UUID is the shareable verification identifier. This endpoint performs
// an exact lookup and returns only the fields a holder can compare against the document.
export const verifyAcademyCertificate = createServerFn({ method: "GET" })
  .inputValidator(z.string())
  .handler(async ({ data }) => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "private, no-store");
    const id = z.string().uuid().safeParse(data);
    if (!id.success) return null;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: certificate, error } = await supabaseAdmin
      .from("academy_certificates" as never)
      .select("id, learner_name, course_title, issued_at")
      .eq("id", id.data)
      .maybeSingle()
      .overrideTypes<
        {
          id: string;
          learner_name: string;
          course_title: string;
          issued_at: string;
        },
        { merge: false }
      >();
    if (error) throw new Error("Certificate verification is temporarily unavailable.");
    if (!certificate) return null;
    return {
      id: certificate.id,
      learnerName: certificate.learner_name,
      courseTitle: certificate.course_title,
      issuedAt: certificate.issued_at,
    };
  });

async function currentCertificateInstructors(learnerId: string, certificateIds: string[]) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const certificates = await supabaseAdmin
    .from("academy_certificates" as never)
    .select("id, course_id")
    .eq("learner_id", learnerId)
    .in("id", certificateIds)
    .overrideTypes<Array<{ id: string; course_id: string }>, { merge: false }>();
  const names = new Map<string, string>();
  if (certificates.error || !certificates.data?.length) return names;

  const courses = await supabaseAdmin
    .from("courses")
    .select("id, instructor_id")
    .in("id", [...new Set(certificates.data.map(({ course_id }) => course_id))]);
  if (courses.error) return names;
  const instructorByCourse = new Map(
    courses.data.map(({ id, instructor_id }) => [id, instructor_id]),
  );
  const instructorIds = [
    ...new Set(courses.data.flatMap(({ instructor_id }) => (instructor_id ? [instructor_id] : []))),
  ];
  if (!instructorIds.length) return names;

  const profiles = await supabaseAdmin
    .from("profiles")
    .select("id, full_name")
    .in("id", instructorIds);
  if (profiles.error) return names;
  const nameByInstructor = new Map(
    profiles.data.map(({ id, full_name }) => [id, full_name?.trim()]),
  );
  for (const { id, course_id } of certificates.data) {
    const instructorId = instructorByCourse.get(course_id);
    const name = instructorId ? nameByInstructor.get(instructorId) : undefined;
    if (name) names.set(id, name);
  }
  return names;
}
