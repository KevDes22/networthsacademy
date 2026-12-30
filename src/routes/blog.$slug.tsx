import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { PublicLayout } from "@/components/academy-public";
import { Button } from "@/components/ui/button";
import { pageHead } from "@/lib/academy";
import { articleReadingMinutes, blogDate, blogSlug } from "@/lib/academy-blog";
import { getPublishedBlogArticle } from "@/lib/academy-blog.functions";

export const Route = createFileRoute("/blog/$slug")({
  loader: async ({ params }) => {
    const slug = blogSlug.safeParse(params.slug);
    if (!slug.success) throw notFound();
    const article = await getPublishedBlogArticle({ data: slug.data });
    if (!article) throw notFound();
    return article;
  },
  head: ({ loaderData }) =>
    pageHead(
      loaderData?.title ?? "Article",
      loaderData?.excerpt ?? "Networths Academy Blog",
    ),
  component: ArticlePage,
  notFoundComponent: () => (
    <PublicLayout>
      <main className="container-wide section">
        <h1 className="section-title">Article not found</h1>
        <p className="mt-4 text-muted-foreground">
          This article may have been removed or is not published.
        </p>
        <Button className="mt-6" asChild>
          <Link to="/blog">Back to blog</Link>
        </Button>
      </main>
    </PublicLayout>
  ),
});
function ArticlePage() {
  const article = Route.useLoaderData();
  return (
    <PublicLayout>
      <main className="container-wide section">
        <article className="max-w-3xl mx-auto">
          <Link
            to="/blog"
            className="inline-flex items-center gap-2 text-sm text-primary font-semibold"
          >
            <ArrowLeft size={16} /> All articles
          </Link>
          <p className="mt-8 text-primary font-semibold text-sm">
            {article.category}
          </p>
          <h1 className="mt-4 font-display font-bold text-3xl md:text-5xl leading-tight">
            {article.title}
          </h1>
          <p className="mt-5 text-lg text-muted-foreground leading-8">
            {article.excerpt}
          </p>
          <p className="mt-5 text-sm text-muted-foreground">
            {article.author_name} · {blogDate(article.published_at)} ·{" "}
            {articleReadingMinutes(article.body)} min read
          </p>
          {article.cover_url && (
            <img
              className="mt-8 rounded-xl w-full max-h-[480px] object-cover"
              src={article.cover_url}
              alt={article.cover_alt}
              referrerPolicy="no-referrer"
            />
          )}
          <div className="mt-9 space-y-5 text-base leading-8 break-words">
            {article.body
              .split(/\n\s*\n/)
              .filter(Boolean)
              .map((paragraph, index) => (
                <p className="whitespace-pre-wrap" key={index}>
                  {paragraph}
                </p>
              ))}
          </div>
          <aside className="mt-12 rounded-xl border border-border bg-muted p-6 md:p-8">
            <h2 className="font-display font-semibold text-xl">
              Keep learning with Networths Academy
            </h2>
            <p className="mt-3 text-muted-foreground">
              Explore our programmes and take the next step in your professional
              development.
            </p>
            <Button asChild className="mt-5">
              <Link to="/courses">
                Explore programmes <ArrowRight size={16} />
              </Link>
            </Button>
          </aside>
        </article>
      </main>
    </PublicLayout>
  );
}
