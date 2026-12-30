import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowRight, BookOpen, Search } from "lucide-react";
import { PublicLayout } from "@/components/academy-public";
import { Button } from "@/components/ui/button";
import { pageHead } from "@/lib/academy";
import { blogCategories, blogDate, type BlogSummary } from "@/lib/academy-blog";
import { getPublishedBlogPosts } from "@/lib/academy-blog.functions";

const queryOptions = {
  queryKey: ["published-blog-posts"],
  queryFn: () => getPublishedBlogPosts(),
};
export const Route = createFileRoute("/blog/")({
  head: () =>
    pageHead(
      "Networths Academy Blog",
      "Explore educational articles, career insights, programme updates and student achievements.",
    ),
  loader: async ({ context }) => {
    await context.queryClient.prefetchQuery(queryOptions);
  },
  component: BlogPage,
});

function PostCard({ post }: { post: BlogSummary }) {
  return (
    <article className="overflow-hidden rounded-xl border border-border bg-card flex flex-col">
      <Link to="/blog/$slug" params={{ slug: post.slug }} className="block">
        {post.cover_url ? (
          <img
            src={post.cover_url}
            alt={post.cover_alt}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="w-full aspect-[16/9] object-cover"
          />
        ) : (
          <div className="aspect-[16/9] bg-accent flex items-center justify-center text-primary">
            <BookOpen size={42} />
          </div>
        )}
      </Link>
      <div className="flex flex-1 flex-col p-6">
        <p className="text-xs font-semibold text-primary">{post.category}</p>
        <h2 className="font-display font-semibold text-xl mt-3 leading-snug">
          <Link to="/blog/$slug" params={{ slug: post.slug }}>
            {post.title}
          </Link>
        </h2>
        <p className="text-sm text-muted-foreground leading-6 mt-3 line-clamp-3">
          {post.excerpt}
        </p>
        <p className="text-xs text-muted-foreground mt-4">
          {post.author_name} · {blogDate(post.published_at)}
        </p>
        <Link
          className="mt-auto pt-5 text-primary font-semibold text-sm flex items-center gap-2"
          to="/blog/$slug"
          params={{ slug: post.slug }}
        >
          Read article <ArrowRight size={16} />
        </Link>
      </div>
    </article>
  );
}
function BlogPage() {
  const posts = useQuery(queryOptions);
  const [category, setCategory] = useState("All articles");
  const [search, setSearch] = useState("");
  const filtered = (posts.data ?? []).filter(
    (post) =>
      (category === "All articles" || post.category === category) &&
      `${post.title} ${post.excerpt} ${post.author_name} ${post.category}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  return (
    <PublicLayout>
      <main>
        <section className="bg-secondary text-secondary-foreground">
          <div className="container-wide py-16 md:py-24">
            <p className="eyebrow mb-4">Insights and opportunities</p>
            <h1 className="font-display text-4xl md:text-6xl font-bold max-w-3xl">
              Networths Academy Blog
            </h1>
            <p className="mt-5 max-w-2xl leading-7 opacity-80">
              Practical education, career development, student stories and the
              latest opportunities to grow with Networths Academy.
            </p>
            <Button className="mt-8" asChild>
              <Link to="/courses">
                Explore courses <ArrowRight size={18} />
              </Link>
            </Button>
          </div>
        </section>
        <section className="container-wide section">
          <div className="relative max-w-xl mb-6">
            <Search
              size={18}
              className="absolute left-4 top-3.5 text-muted-foreground"
            />
            <input
              aria-label="Search articles"
              className="field pl-12"
              placeholder="Search articles…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div
            className="flex flex-wrap gap-2 mb-10"
            aria-label="Filter by category"
          >
            {["All articles", ...blogCategories].map((item) => (
              <Button
                key={item}
                aria-pressed={category === item}
                variant={category === item ? "default" : "outline"}
                onClick={() => setCategory(item)}
              >
                {item}
              </Button>
            ))}
          </div>
          {posts.isPending ? (
            <p role="status">Loading articles…</p>
          ) : posts.isError ? (
            <div role="alert" className="rounded-lg border p-6">
              <p>Articles are temporarily unavailable.</p>
              <Button
                className="mt-4"
                variant="outline"
                onClick={() => void posts.refetch()}
              >
                Try again
              </Button>
            </div>
          ) : filtered.length ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filtered.map((post) => (
                <PostCard key={post.id} post={post} />
              ))}
            </div>
          ) : (
            <p className="rounded-lg border border-border bg-muted p-8 text-muted-foreground">
              {posts.data?.length
                ? "No articles match your search."
                : "New articles will appear here when published."}
            </p>
          )}
        </section>
        <section className="bg-muted">
          <div className="container-wide py-12 flex flex-wrap gap-6 items-center justify-between">
            <div>
              <h2 className="section-title">Ready to build your skills?</h2>
              <p className="mt-2 text-muted-foreground">
                Discover practical learning opportunities at Networths Academy.
              </p>
            </div>
            <Button asChild>
              <Link to="/courses">
                Browse programmes <ArrowRight size={16} />
              </Link>
            </Button>
          </div>
        </section>
      </main>
    </PublicLayout>
  );
}
