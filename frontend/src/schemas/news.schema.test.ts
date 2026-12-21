import assert from "node:assert/strict";
import test from "node:test";
import { newsFormSchema, newsSlugBase, newsTagsInputBase } from "./news.schema.js";

test("news slug validation permits generated slugs but rejects malformed custom slugs", () => {
  for (const slug of ["", "csl-season-9-final", "update-2026"]) {
    assert.equal(newsSlugBase.safeParse(slug).success, true, slug);
  }
  for (const slug of ["Uppercase-Slug", "two words", "invalid_slug", "-leading", "trailing-"]) {
    assert.equal(newsSlugBase.safeParse(slug).success, false, slug);
  }
});

test("news tags input matches API tag count and length constraints", () => {
  assert.equal(newsTagsInputBase.safeParse("CSL, Season 9, #Final").success, true);
  assert.equal(newsTagsInputBase.safeParse(Array.from({ length: 16 }, (_, index) => `tag${index}`).join(",")).success, false);
  assert.equal(newsTagsInputBase.safeParse("x".repeat(31)).success, false);
});

test("news form rejects invalid publication dates", () => {
  const valid = {
    title: "Season 9 Final",
    slug: "season-9-final",
    excerpt: "A summary with at least ten characters.",
    content: "The article content contains enough characters.",
    tags: "CSL, Season 9",
    status: "draft" as const,
    publishedAt: "",
  };
  assert.equal(newsFormSchema.safeParse(valid).success, true);
  assert.equal(newsFormSchema.safeParse({ ...valid, publishedAt: "not-a-date" }).success, false);
});
