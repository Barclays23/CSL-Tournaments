import { z } from "zod";

export const newsTitleBase = z.string().trim().min(3, "Title must contain at least 3 characters").max(160, "Title cannot exceed 160 characters");

const newsSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const newsSlugBase = z
  .string()
  .trim()
  .max(160, "Slug cannot exceed 160 characters")
  .refine((value) => !value || newsSlugPattern.test(value), "Use lowercase letters, numbers and hyphens for the slug");

export const newsExcerptBase = z.string().trim().min(10, "Summary must contain at least 10 characters").max(500, "Summary cannot exceed 500 characters");
export const newsContentBase = z.string().trim().min(10, "Article content must contain at least 10 characters").max(100000, "Article content cannot exceed 100,000 characters");

export const newsTagsInputBase = z
  .string()
  .max(500, "Tags cannot exceed 500 characters")
  .refine((value) => {
    const tags = value.split(",").map((tag) => tag.trim().replace(/^#/, "")).filter(Boolean);
    return tags.length <= 15 && tags.every((tag) => tag.length <= 30);
  }, "Use up to 15 tags, with no more than 30 characters per tag");

export const newsPublishedAtBase = z.string().refine(
  (value) => !value || !Number.isNaN(new Date(value).getTime()),
  "Enter a valid publication date",
);

export const newsFormSchema = z.object({
  title: newsTitleBase,
  slug: newsSlugBase,
  excerpt: newsExcerptBase,
  content: newsContentBase,
  tags: newsTagsInputBase,
  status: z.enum(["draft", "published", "archived"]),
  publishedAt: newsPublishedAtBase,
});
export type NewsFormValues = z.infer<typeof newsFormSchema>;
