import { z } from "zod";

export const blogCategories = [
  "Programmes & Enrolment",
  "Education & Professional Development",
  "Student Achievements & Impact",
  "Thought Leadership",
  "Learning Opportunities & Academy Updates",
] as const;

export const blogCategory = z.enum(blogCategories);
export const blogStatus = z.enum(["draft", "published"]);
const safeImage = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => {
    if (!value) return true;
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch {
      return false;
    }
  }, "Use a valid HTTPS image URL.");
export const blogFields = z
  .object({
    title: z.string().trim().min(3).max(180),
    category: blogCategory,
    excerpt: z.string().trim().max(400),
    body: z.string().trim().max(60000),
    cover_url: safeImage,
    cover_alt: z.string().trim().max(200),
    author_name: z.string().trim().min(1).max(120),
    status: blogStatus,
  })
  .superRefine((post, ctx) => {
    if (post.status === "published") {
      for (const field of ["excerpt", "body"] as const) {
        if (!post[field])
          ctx.addIssue({
            code: "custom",
            path: [field],
            message: "Required to publish.",
          });
      }
    }
    if (post.cover_url && !post.cover_alt) {
      ctx.addIssue({
        code: "custom",
        path: ["cover_alt"],
        message: "Describe the cover image for accessibility.",
      });
    }
  });
export type BlogFields = z.infer<typeof blogFields>;

export const blogSummary = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  title: z.string(),
  category: blogCategory,
  excerpt: z.string(),
  cover_url: z.string(),
  cover_alt: z.string(),
  author_name: z.string(),
  status: blogStatus,
  published_at: z.string().nullable(),
  updated_at: z.string(),
});
export const blogArticle = blogSummary.extend({ body: z.string() });
export type BlogSummary = z.infer<typeof blogSummary>;
export type BlogArticle = z.infer<typeof blogArticle>;
export const blogSlug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(220);

export function makeBlogSlug(title: string, suffix: string) {
  const base = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 150)
    .replace(/-+$/g, "");
  return `${base || "article"}-${suffix}`;
}
export function articleReadingMinutes(body: string) {
  return Math.max(
    1,
    Math.ceil(body.trim().split(/\s+/).filter(Boolean).length / 220),
  );
}
export function blogDate(value: string | null) {
  return value
    ? new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(value))
    : "";
}
