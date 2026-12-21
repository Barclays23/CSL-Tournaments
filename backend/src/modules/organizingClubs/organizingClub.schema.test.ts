import assert from "node:assert/strict";
import test from "node:test";
import { organizingClubCreateSchema, organizingClubQuerySchema, organizingClubUpdateSchema } from "./organizingClub.schema.js";

test("organizing club create applies defaults and accepts a Cloudinary asset", () => {
  const result = organizingClubCreateSchema.safeParse({
    name: "Cherukunnu Sports Club",
    logo: { url: "https://res.cloudinary.com/example/image/upload/club.png", publicId: "clubs/club" },
    website: "https://example.com",
    email: "CLUB@EXAMPLE.COM",
    mobile: "+91 98470 01122",
  });
  assert.equal(result.success, true);
  if (!result.success) return;
  assert.equal(result.data.displayOrder, 0);
  assert.equal(result.data.status, "active");
  assert.equal(result.data.email, "club@example.com");
  assert.equal(result.data.mobile, "+919847001122");
});

test("organizing club rejects malformed contact details and non-web URLs", () => {
  const invalidValues = [
    { website: "not-a-url" },
    { website: "ftp://example.com" },
    { email: "invalid-email" },
    { mobile: "letters-only" },
    { mobile: "123456789012345678901" },
  ];
  for (const values of invalidValues) {
    const result = organizingClubCreateSchema.safeParse({ name: "Club", ...values });
    assert.equal(result.success, false, JSON.stringify(values));
  }
});

test("organizing club update requires a field and preserves omitted optional fields", () => {
  assert.equal(organizingClubUpdateSchema.safeParse({}).success, false);
  const result = organizingClubUpdateSchema.safeParse({ status: "inactive" });
  assert.equal(result.success, true);
  if (!result.success) return;
  assert.equal(Object.hasOwn(result.data, "website"), false);
  assert.equal(Object.hasOwn(result.data, "email"), false);
  assert.equal(Object.hasOwn(result.data, "mobile"), false);
});

test("organizing club update can explicitly clear website and email", () => {
  const result = organizingClubUpdateSchema.safeParse({ website: "", email: "" });
  assert.equal(result.success, true);
  if (!result.success) return;
  assert.equal(result.data.website, null);
  assert.equal(result.data.email, null);
});

test("organizing club status query accepts All, Active and Inactive filters", () => {
  assert.equal(organizingClubQuerySchema.parse({ status: "" }).status, undefined);
  assert.equal(organizingClubQuerySchema.parse({ status: "active" }).status, "active");
  assert.equal(organizingClubQuerySchema.parse({ status: "inactive" }).status, "inactive");
});
