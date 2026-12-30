import { useRef, useState, type SyntheticEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Plus, Search, Pencil, Trash2, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  blogCategories,
  blogDate,
  blogFields,
  type BlogArticle,
  type BlogFields,
} from "@/lib/academy-blog";
import {
  deleteBlogPost,
  getAdminBlogPosts,
  saveBlogPost,
} from "@/lib/academy-blog.functions";

const initial: BlogFields = {
  title: "",
  category: blogCategories[0],
  excerpt: "",
  body: "",
  cover_url: "",
  cover_alt: "",
  author_name: "Networths Academy",
  status: "draft",
};
export function AcademyBlogManagement({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const list = useServerFn(getAdminBlogPosts);
  const save = useServerFn(saveBlogPost);
  const remove = useServerFn(deleteBlogPost);
  const queryKey = ["admin-blog-posts", userId];
  const posts = useQuery({ queryKey, queryFn: () => list(), retry: false });
  const [editor, setEditor] = useState<BlogArticle | "new" | null>(null);
  const [form, setForm] = useState<BlogFields>(initial);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const lock = useRef(false);
  const change = <K extends keyof BlogFields>(key: K, value: BlogFields[K]) =>
    setForm((old) => ({ ...old, [key]: value }));
  function open(post: BlogArticle | "new") {
    if (lock.current) return;
    setEditor(post);
    setForm(
      post === "new"
        ? { ...initial }
        : {
            title: post.title,
            category: post.category,
            excerpt: post.excerpt,
            body: post.body,
            cover_url: post.cover_url,
            cover_alt: post.cover_alt,
            author_name: post.author_name,
            status: post.status,
          },
    );
    setError("");
    setShowPreview(false);
  }
  function closeEditor() {
    if (lock.current) return;
    if (window.confirm("Close the editor? Unsaved changes will be discarded."))
      setEditor(null);
  }
  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      queryClient.invalidateQueries({ queryKey: ["published-blog-posts"] }),
    ]);
  }
  async function store(event: SyntheticEvent, status: BlogFields["status"]) {
    event.preventDefault();
    if (lock.current || !editor) return;
    const parsed = blogFields.safeParse({ ...form, status });
    if (!parsed.success) {
      setError(
        parsed.error.issues
          .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
          .join(" "),
      );
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await save({
        data: {
          post: parsed.data,
          ...(editor === "new"
            ? {}
            : { id: editor.id, revision: editor.updated_at }),
        },
      });
      setEditor(null);
      toast.success(
        status === "published" ? "Article published." : "Draft saved.",
      );
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function destroy(post: BlogArticle) {
    if (
      lock.current ||
      !window.confirm(
        `Permanently delete “${post.title}”? This cannot be undone.`,
      )
    )
      return;
    lock.current = true;
    setBusy(true);
    try {
      await remove({ data: { id: post.id, revision: post.updated_at } });
      toast.success("Article deleted.");
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to delete.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const all = posts.data ?? [];
  const filtered = all.filter(
    (post) =>
      (filter === "all" || post.status === filter) &&
      `${post.title} ${post.category} ${post.author_name}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  if (editor)
    return (
      <section className="max-w-4xl">
        <div className="flex flex-wrap justify-between items-start gap-4 mb-7">
          <div>
            <h1 className="section-title">
              {editor === "new" ? "Write an article" : "Edit article"}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Drafts are private until you publish.
            </p>
          </div>
          <Button variant="outline" onClick={closeEditor} disabled={busy}>
            Back to articles
          </Button>
        </div>
        <form
          onSubmit={(event) => void store(event, form.status)}
          className="space-y-6"
        >
          <label className="block text-sm font-semibold">
            Article title
            <Input
              className="mt-2"
              value={form.title}
              disabled={busy}
              maxLength={180}
              onChange={(e) => change("title", e.target.value)}
            />
          </label>
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block text-sm font-semibold">
              Category
              <select
                className="field mt-2"
                value={form.category}
                disabled={busy}
                onChange={(e) =>
                  change("category", e.target.value as BlogFields["category"])
                }
              >
                {blogCategories.map((category) => (
                  <option key={category}>{category}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              Author name
              <Input
                className="mt-2"
                value={form.author_name}
                disabled={busy}
                maxLength={120}
                onChange={(e) => change("author_name", e.target.value)}
              />
            </label>
          </div>
          <label className="block text-sm font-semibold">
            Summary{" "}
            <span className="font-normal text-muted-foreground">
              ({form.excerpt.length}/400)
            </span>
            <Textarea
              className="mt-2"
              rows={3}
              value={form.excerpt}
              disabled={busy}
              maxLength={400}
              onChange={(e) => change("excerpt", e.target.value)}
              placeholder="A short introduction for readers and search results."
            />
          </label>
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="block text-sm font-semibold">
              Cover image URL (optional)
              <Input
                className="mt-2"
                value={form.cover_url}
                disabled={busy}
                onChange={(e) => change("cover_url", e.target.value)}
                placeholder="https://…"
              />
            </label>
            <label className="block text-sm font-semibold">
              Cover image description
              <Input
                className="mt-2"
                value={form.cover_alt}
                disabled={busy}
                maxLength={200}
                onChange={(e) => change("cover_alt", e.target.value)}
                placeholder="Describe the image"
              />
            </label>
          </div>
          <div>
            <div className="flex items-center justify-between gap-3 mb-2">
              <label htmlFor="article-body" className="font-semibold text-sm">
                Article content
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowPreview((value) => !value)}
              >
                {showPreview ? "Continue writing" : "Preview"}
              </Button>
            </div>
            {showPreview ? (
              <div className="min-h-64 rounded-md border p-6 bg-card break-words">
                <h2 className="font-display text-2xl font-bold">
                  {form.title || "Untitled article"}
                </h2>
                <p className="text-sm text-muted-foreground mt-3">
                  {form.excerpt}
                </p>
                <div className="space-y-4 mt-5 leading-7">
                  {form.body
                    .split(/\n\s*\n/)
                    .filter(Boolean)
                    .map((paragraph, i) => (
                      <p className="whitespace-pre-wrap" key={i}>
                        {paragraph}
                      </p>
                    ))}
                </div>
              </div>
            ) : (
              <Textarea
                id="article-body"
                rows={18}
                maxLength={60000}
                value={form.body}
                disabled={busy}
                onChange={(e) => change("body", e.target.value)}
                placeholder="Write your article here. Use blank lines between paragraphs."
              />
            )}
          </div>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          <div className="flex gap-3 flex-wrap border-t pt-5">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={(event) => void store(event, "draft")}
            >
              {editor !== "new" && editor.status === "published"
                ? "Unpublish & save draft"
                : "Save draft"}
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={(event) => void store(event, "published")}
            >
              {busy
                ? "Saving…"
                : editor !== "new" && editor.status === "published"
                  ? "Update published article"
                  : "Publish article"}
            </Button>
          </div>
        </form>
      </section>
    );
  return (
    <section>
      <div className="flex flex-wrap justify-between items-start gap-4">
        <div>
          <h1 className="section-title">Blog management</h1>
          <p className="text-sm text-muted-foreground mt-3">
            Write, review and publish Networths Academy articles.
          </p>
        </div>
        <Button
          onClick={() => open("new")}
          disabled={busy || posts.isError || posts.isPending}
        >
          <Plus size={18} /> New article
        </Button>
      </div>
      {posts.isPending ? (
        <p role="status" className="mt-8">
          Loading articles…
        </p>
      ) : posts.isError ? (
        <div role="alert" className="rounded-lg border p-6 mt-8">
          <p>{posts.error.message}</p>
          <Button
            variant="outline"
            className="mt-4"
            onClick={() => void posts.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : (
        <>
          <div className="grid sm:grid-cols-3 gap-4 my-8">
            {[
              ["All articles", all.length],
              [
                "Published",
                all.filter((post) => post.status === "published").length,
              ],
              ["Drafts", all.filter((post) => post.status === "draft").length],
            ].map(([label, count]) => (
              <div className="stat" key={label}>
                <p className="text-sm text-muted-foreground">{label}</p>
                <p className="text-3xl font-display font-semibold mt-3">
                  {count}
                </p>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3 mb-6">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search
                size={18}
                className="absolute left-3 top-3 text-muted-foreground"
              />
              <Input
                className="pl-10"
                placeholder="Search articles"
                aria-label="Search articles"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="border rounded-md px-3 py-2 bg-card text-sm"
              aria-label="Filter article status"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">All statuses</option>
              <option value="draft">Drafts</option>
              <option value="published">Published</option>
            </select>
          </div>
          {filtered.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm text-left">
                <thead className="text-muted-foreground border-b">
                  <tr>
                    {["Article", "Status", "Last updated", "Actions"].map(
                      (label) => (
                        <th className="py-3 px-2 font-medium" key={label}>
                          {label}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((post) => (
                    <tr className="border-b" key={post.id}>
                      <td className="py-4 px-2">
                        <p className="font-semibold">{post.title}</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          {post.category}
                        </p>
                      </td>
                      <td className="px-2">
                        <span
                          className={
                            post.status === "published"
                              ? "text-primary font-semibold"
                              : "text-muted-foreground"
                          }
                        >
                          {post.status === "published" ? "Published" : "Draft"}
                        </span>
                      </td>
                      <td className="px-2 whitespace-nowrap">
                        {blogDate(post.updated_at)}
                      </td>
                      <td className="px-2">
                        <div className="flex gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Edit ${post.title}`}
                            disabled={busy}
                            onClick={() => open(post)}
                          >
                            <Pencil size={16} />
                          </Button>
                          {post.status === "published" && (
                            <Button size="icon" variant="ghost" asChild>
                              <Link
                                to="/blog/$slug"
                                params={{ slug: post.slug }}
                                aria-label={`View ${post.title}`}
                              >
                                <ExternalLink size={16} />
                              </Link>
                            </Button>
                          )}
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`Delete ${post.title}`}
                            disabled={busy}
                            onClick={() => void destroy(post)}
                          >
                            <Trash2 size={16} className="text-destructive" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty">
              <h2 className="font-semibold">
                {all.length ? "No matching articles" : "No articles yet"}
              </h2>
              <p className="text-muted-foreground text-sm mt-2">
                {all.length
                  ? "Try changing your search or status filter."
                  : "Create your first article to get started."}
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
