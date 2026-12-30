import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { AcademyBlogManagement } from "@/components/academy-blog-management";
import { blogCategories, type BlogArticle } from "@/lib/academy-blog";
const { list, save, remove } = vi.hoisted(() => ({
  list: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (func: unknown) => func,
}));
vi.mock("@/lib/academy-blog.functions", () => ({
  getAdminBlogPosts: list,
  saveBlogPost: save,
  deleteBlogPost: remove,
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => (
    <a href="/blog/example">{children}</a>
  ),
}));
const post: BlogArticle = {
  id: "00000000-0000-4000-8000-000000000001",
  slug: "career-tips-abc",
  title: "Career tips",
  category: blogCategories[0],
  excerpt: "Professional learning",
  body: "Original article",
  cover_url: "",
  cover_alt: "",
  author_name: "Networths Academy",
  status: "draft",
  published_at: null,
  updated_at: "2026-12-30T00:00:00Z",
};
function renderAdmin() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <AcademyBlogManagement userId="admin" />
    </QueryClientProvider>,
  );
}
describe("blog administrator workspace", () => {
  it("creates a draft", async () => {
    list.mockResolvedValue([]);
    save.mockResolvedValue(post);
    renderAdmin();
    const create = await screen.findByRole("button", { name: "New article" });
    await waitFor(() => expect(create).toBeEnabled());
    fireEvent.click(create);
    fireEvent.change(screen.getByLabelText("Article title"), {
      target: { value: post.title },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        data: {
          post: expect.objectContaining({ title: post.title, status: "draft" }),
        },
      }),
    );
    expect(
      await screen.findByRole("heading", { name: "Blog management" }),
    ).toBeVisible();
  });
  it("edits, publishes and deletes an article with revision checks", async () => {
    list.mockResolvedValue([post]);
    save.mockResolvedValue({ ...post, status: "published" });
    remove.mockResolvedValue(true);
    const confirmation = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderAdmin();
    fireEvent.click(
      await screen.findByRole("button", { name: "Edit Career tips" }),
    );
    fireEvent.change(screen.getByLabelText("Article title"), {
      target: { value: "Updated career tips" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Publish article" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        data: {
          id: post.id,
          revision: post.updated_at,
          post: expect.objectContaining({
            title: "Updated career tips",
            status: "published",
          }),
        },
      }),
    );
    const deletion = await screen.findByRole("button", {
      name: "Delete Career tips",
    });
    await waitFor(() => expect(deletion).toBeEnabled());
    fireEvent.click(deletion);
    await waitFor(() =>
      expect(remove).toHaveBeenCalledWith({
        data: { id: post.id, revision: post.updated_at },
      }),
    );
    confirmation.mockRestore();
  });
});
