import { createServerFn } from "@tanstack/react-start";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import {
  blogArticle,
  blogFields,
  blogSlug,
  blogSummary,
  makeBlogSlug,
  type BlogArticle,
  type BlogFields,
} from "./academy-blog";

type Row = BlogArticle & { created_at: string };
type BlogDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables"> & {
    Tables: Database["public"]["Tables"] & {
      academy_blog_posts: {
        Row: Row;
        Insert: BlogFields & { slug: string };
        Update: Partial<BlogFields>;
        Relationships: [];
      };
    };
  };
};
const table = (client: SupabaseClient<Database>) =>
  (client as unknown as SupabaseClient<BlogDatabase>).from(
    "academy_blog_posts",
  );
const summaryColumns =
  "id,slug,title,category,excerpt,cover_url,cover_alt,author_name,status,published_at,updated_at" as const;
const articleColumns =
  "id,slug,title,category,excerpt,cover_url,cover_alt,author_name,status,published_at,updated_at,body" as const;
function publicClient() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("The blog is temporarily unavailable.");
  return createClient<Database>(url, key, {
    global: {
      fetch: (input, init) => {
        const headers = new Headers(
          typeof Request !== "undefined" && input instanceof Request
            ? input.headers
            : undefined,
        );
        if (init?.headers)
          new Headers(init.headers).forEach((value, name) =>
            headers.set(name, value),
          );
        if (
          key.startsWith("sb_") &&
          headers.get("Authorization") === `Bearer ${key}`
        )
          headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      storage: undefined,
    },
  });
}
async function requireAdmin(client: SupabaseClient<Database>, userId: string) {
  const role = await client.rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (role.error || role.data !== true)
    throw new Error("Administrator access required.");
}
export const getPublishedBlogPosts = createServerFn({ method: "GET" }).handler(
  async () => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "no-store");
    const { data, error } = await table(publicClient())
      .select(summaryColumns)
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .order("id")
      .limit(1000);
    if (error) throw new Error("The blog is temporarily unavailable.");
    return blogSummary.array().parse(data);
  },
);
export const getPublishedBlogArticle = createServerFn({ method: "GET" })
  .inputValidator(blogSlug)
  .handler(async ({ data: slug }) => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "no-store");
    const { data, error } = await table(publicClient())
      .select(articleColumns)
      .eq("slug", slug)
      .eq("status", "published")
      .maybeSingle();
    if (error) throw new Error("The article is temporarily unavailable.");
    return blogArticle.nullable().parse(data);
  });
export const getAdminBlogPosts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context.supabase, context.userId);
    const { data, error } = await table(context.supabase)
      .select(articleColumns)
      .order("updated_at", { ascending: false })
      .limit(1000);
    if (error)
      throw new Error(
        "Unable to load articles. Check that blog storage has been configured.",
      );
    return blogArticle.array().parse(data);
  });
export const saveBlogPost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z
      .object({
        post: blogFields,
        id: z.string().uuid().optional(),
        revision: z.string().optional(),
      })
      .refine(
        (value) => Boolean(value.id) === Boolean(value.revision),
        "An existing article requires its revision.",
      ),
  )
  .handler(async ({ context, data }) => {
    await requireAdmin(context.supabase, context.userId);
    const query = table(context.supabase);
    const result =
      data.id && data.revision
        ? await query
            .update(data.post)
            .eq("id", data.id)
            .eq("updated_at", data.revision)
            .select(articleColumns)
            .maybeSingle()
        : await query
            .insert({
              ...data.post,
              slug: makeBlogSlug(
                data.post.title,
                crypto.randomUUID().slice(0, 12).replace("-", ""),
              ),
            })
            .select(articleColumns)
            .single();
    if (result.error)
      throw new Error("Unable to save the article. Please try again.");
    if (!result.data)
      throw new Error("This article changed elsewhere. Reload before editing.");
    return blogArticle.parse(result.data);
  });
export const deleteBlogPost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({ id: z.string().uuid(), revision: z.string().min(1) }),
  )
  .handler(async ({ context, data }) => {
    await requireAdmin(context.supabase, context.userId);
    const result = await table(context.supabase)
      .delete()
      .eq("id", data.id)
      .eq("updated_at", data.revision)
      .select("id")
      .maybeSingle();
    if (result.error || !result.data)
      throw new Error("Unable to delete this article. Reload and try again.");
    return true;
  });
