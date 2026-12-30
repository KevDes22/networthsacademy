import { describe, expect, it } from "vitest";
import {
  blogCategories,
  blogFields,
  makeBlogSlug,
  articleReadingMinutes,
} from "@/lib/academy-blog";
const draft = {
  title: "Career skills",
  category: blogCategories[0],
  excerpt: "",
  body: "",
  cover_url: "",
  cover_alt: "",
  author_name: "Networths Academy",
  status: "draft",
};
describe("academy blog validation", () => {
  it("accepts a draft but requires body and excerpt for publication", () => {
    expect(blogFields.safeParse(draft).success).toBe(true);
    expect(
      blogFields.safeParse({ ...draft, status: "published" }).success,
    ).toBe(false);
    expect(
      blogFields.safeParse({
        ...draft,
        status: "published",
        body: "Learn new skills.",
        excerpt: "Start now.",
      }).success,
    ).toBe(true);
  });
  it("rejects unsafe cover URLs and requires alternative text", () => {
    expect(
      blogFields.safeParse({
        ...draft,
        cover_url: "javascript:alert(1)",
        cover_alt: "Cover",
      }).success,
    ).toBe(false);
    expect(
      blogFields.safeParse({
        ...draft,
        cover_url: "https://example.com/cover.jpg",
      }).success,
    ).toBe(false);
    expect(
      blogFields.safeParse({
        ...draft,
        cover_url: "https://example.com/cover.jpg",
        cover_alt: "Students",
      }).success,
    ).toBe(true);
  });
  it("creates readable unique URL slugs and calculates reading time", () => {
    expect(makeBlogSlug("  Café & AI! ", "abc")).toBe("cafe-ai-abc");
    expect(makeBlogSlug("!!", "abc")).toBe("article-abc");
    expect(articleReadingMinutes("Read this.")).toBe(1);
  });
});
