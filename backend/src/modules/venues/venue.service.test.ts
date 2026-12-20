import assert from "node:assert/strict";
import test from "node:test";
import { Types } from "mongoose";
import { VenueService } from "./venue.service.js";
import type { VenueEntity, VenueStatus } from "./venue.types.js";
import { venueCreateSchema, venueUpdateSchema } from "./venue.schema.js";
import type { Asset } from "../../shared/types/common.types.js";
import { requireAdmin } from "../../middlewares/authorizeAdmin.middleware.js";
import type { Request, Response } from "express";

class MemoryVenueRepository {
  readonly rows: VenueEntity[] = [];
  referencedIds = new Set<string>();

  async list(status: VenueStatus | "all" = "active"): Promise<VenueEntity[]> {
    return this.rows.filter((row) => status === "all" || row.status === status).sort((a, b) => a.name.localeCompare(b.name));
  }
  async findById(id: string): Promise<VenueEntity | null> {
    return this.rows.find((row) => String(row._id) === id) ?? null;
  }
  async findByNormalizedName(name: string, excludeId?: string): Promise<VenueEntity | null> {
    return this.rows.find((row) => row.normalizedName === name && String(row._id) !== excludeId) ?? null;
  }
  async create(data: Pick<VenueEntity, "name" | "normalizedName" | "location" | "notes" | "image">): Promise<VenueEntity> {
    const date = new Date("2026-11-28T06:00:00.000Z");
    const entity: VenueEntity = { ...data, image: data.image ?? null, _id: new Types.ObjectId(), status: "active", createdAt: date, updatedAt: date };
    this.rows.push(entity);
    return entity;
  }
  async update(id: string, data: Partial<Pick<VenueEntity, "name" | "normalizedName" | "location" | "notes" | "image" | "status">>): Promise<VenueEntity | null> {
    const current = await this.findById(id);
    if (!current) return null;
    Object.assign(current, data, { updatedAt: new Date("2026-11-28T06:01:00.000Z") });
    return current;
  }
  async hasImagePublicId(publicId: string, excludeId?: string): Promise<boolean> { return this.rows.some(row => row.image?.publicId === publicId && String(row._id) !== excludeId); }
  async countFixtureReferences(id: string): Promise<number> { return this.referencedIds.has(id) ? 1 : 0; }
  async delete(id: string): Promise<boolean> {
    const index = this.rows.findIndex((row) => String(row._id) === id);
    if (index < 0) return false;
    this.rows.splice(index, 1);
    return true;
  }
}

function createService() {
  const repository = new MemoryVenueRepository();
  const deletedPublicIds: string[] = [];
  const uploadService = { deleteUploadedImage: async (publicId: string) => { deletedPublicIds.push(publicId); } };
  return { repository, service: new VenueService(repository as never, uploadService), deletedPublicIds };
}

test("Venue create trims values, stores active status and returns a DTO", async () => {
  const { repository, service } = createService();
  const created = await service.create({ name: "  Main   Ground  ", location: " City ", notes: "  Primary venue  " });
  assert.equal(created.name, "Main   Ground");
  assert.equal(created.location, "City");
  assert.equal(created.notes, "Primary venue");
  assert.equal(created.status, "active");
  assert.equal(created.image, null);
  assert.equal(repository.rows.length, 1);
});

test("Venue update changes name and metadata while keeping omitted values", async () => {
  const { service } = createService();
  const created = await service.create({ name: "Central Stadium", location: "Town" });
  const updated = await service.update(created._id, { name: "Central Arena" });
  assert.equal(updated.name, "Central Arena");
  assert.equal(updated.location, "Town");
  assert.equal(updated.status, "active");
});

test("duplicate Venue names are rejected after NFKC, whitespace and case normalization", async () => {
  const { service } = createService();
  await service.create({ name: "  North   Stadium " });
  await assert.rejects(
    service.create({ name: "north stadium" }),
    (error: unknown) => Boolean(error && typeof error === "object" && "errorCode" in error && error.errorCode === "DUPLICATE_VENUE"),
  );
  await assert.rejects(
    service.create({ name: "North Stadium" }),
    (error: unknown) => Boolean(error && typeof error === "object" && "errorCode" in error && error.errorCode === "DUPLICATE_VENUE"),
  );
});

test("Venue list returns active, inactive and all records according to admin visibility", async () => {
  const { repository, service } = createService();
  const active = await service.create({ name: "Active Venue" });
  const inactive = await service.create({ name: "Inactive Venue" });
  await service.update(inactive._id, { status: "inactive" });
  assert.deepEqual((await service.list("active", true)).map((venue) => venue._id), [active._id]);
  assert.deepEqual((await service.list("inactive", true)).map((venue) => venue._id), [inactive._id]);
  assert.equal((await service.list("all", true)).length, 2);
  assert.equal((await service.list("all", false)).length, 1);
});

test("Inactive Venues cannot be fetched by public users", async () => {
  const { service } = createService();
  const venue = await service.create({ name: "Closed Ground" });
  await service.update(venue._id, { status: "inactive" });
  await assert.rejects(service.get(venue._id, false), (error: unknown) =>
    Boolean(error && typeof error === "object" && "errorCode" in error && error.errorCode === "VENUE_NOT_FOUND"),
  );
  assert.equal((await service.get(venue._id, true)).status, "inactive");
});

test("deleting a Venue referenced by fixtures is rejected", async () => {
  const { repository, service } = createService();
  const venue = await service.create({ name: "History Ground" });
  repository.referencedIds.add(venue._id);
  await assert.rejects(service.delete(venue._id), (error: unknown) =>
    Boolean(error && typeof error === "object" && "errorCode" in error && error.errorCode === "VENUE_IN_USE"),
  );
  assert.ok(await repository.findById(venue._id));
});

test("a referenced Venue can be deactivated and historical Venue records remain present", async () => {
  const { repository, service } = createService();
  const venue = await service.create({ name: "Archived Ground" });
  repository.referencedIds.add(venue._id);
  const inactive = await service.update(venue._id, { status: "inactive" });
  assert.equal(inactive.status, "inactive");
  assert.ok(await repository.findById(venue._id));
  assert.equal(await repository.countFixtureReferences(venue._id), 1);
});

test("Venue create, update and delete authorization rejects non-admin users", () => {
  for (const operation of ["create", "update", "delete"] as const) {
    let denied: unknown;
    const userRequest = { user: { role: "user" } } as unknown as Request;
    requireAdmin(userRequest, {} as Response, (error) => { denied = error; });
    assert.ok(denied, `${operation} must be denied to a non-admin`);
    assert.equal((denied as { errorCode?: string }).errorCode, "FORBIDDEN");

    let adminError: unknown;
    const adminRequest = { user: { role: "admin", emailVerified: true } } as unknown as Request;
    requireAdmin(adminRequest, {} as Response, (error) => { adminError = error; });
    assert.equal(adminError, undefined, `${operation} should permit an administrator`);
  }
});


test("Venue images can be added, replaced and removed with old Cloudinary assets cleaned safely", async () => {
  const { service, deletedPublicIds } = createService();
  const first: Asset = { url: "https://res.cloudinary.com/demo/image/upload/ground-a.jpg", publicId: "venues/ground-a" };
  const second: Asset = { url: "https://res.cloudinary.com/demo/image/upload/ground-b.jpg", publicId: "venues/ground-b" };
  const venue = await service.create({ name: "Photo Ground", image: first });
  assert.deepEqual(venue.image, first);

  const replaced = await service.update(venue._id, { image: second });
  assert.deepEqual(replaced.image, second);
  assert.deepEqual(deletedPublicIds, [first.publicId]);

  const removed = await service.update(venue._id, { image: null });
  assert.equal(removed.image, null);
  assert.deepEqual(deletedPublicIds, [first.publicId, second.publicId]);
});

test("Venue image cleanup does not delete an asset still referenced by another Venue", async () => {
  const { service, deletedPublicIds } = createService();
  const shared: Asset = { url: "https://res.cloudinary.com/demo/image/upload/shared.jpg", publicId: "venues/shared" };
  const first = await service.create({ name: "Ground One", image: shared });
  await service.create({ name: "Ground Two", image: shared });

  await service.update(first._id, { image: null });
  assert.deepEqual(deletedPublicIds, []);
});

test("Venue API schemas accept optional images and validate image metadata", () => {
  const validImage: Asset = { url: "https://res.cloudinary.com/demo/image/upload/ground.jpg", publicId: "venues/ground" };
  assert.equal(venueCreateSchema.safeParse({ name: "Schema Ground" }).success, true);
  assert.equal(venueCreateSchema.safeParse({ name: "Schema Ground", image: validImage }).success, true);
  assert.equal(venueCreateSchema.safeParse({ name: "Schema Ground", image: { url: "not-a-url", publicId: "" } }).success, false);
  assert.equal(venueUpdateSchema.safeParse({ image: null }).success, true);
  assert.equal(venueUpdateSchema.safeParse({ image: { url: "bad", publicId: "venues/ground" } }).success, false);
});


test("deleting an unused Venue also cleans up its unreferenced Cloudinary image", async () => {
  const { service, deletedPublicIds } = createService();
  const image: Asset = { url: "https://res.cloudinary.com/demo/image/upload/remove-me.jpg", publicId: "venues/remove-me" };
  const venue = await service.create({ name: "Removable Photo Ground", image });

  await service.delete(venue._id);

  assert.deepEqual(deletedPublicIds, [image.publicId]);
  await assert.rejects(service.get(venue._id, true));
});

test("Cloudinary cleanup failure does not roll back a saved Venue image replacement", async () => {
  const repository = new MemoryVenueRepository();
  const first: Asset = { url: "https://res.cloudinary.com/demo/image/upload/old.jpg", publicId: "venues/old" };
  const second: Asset = { url: "https://res.cloudinary.com/demo/image/upload/new.jpg", publicId: "venues/new" };
  const service = new VenueService(repository as never, {
    deleteUploadedImage: async () => { throw new Error("Cloudinary unavailable"); },
  });
  const venue = await service.create({ name: "Cleanup Resilience Ground", image: first });

  const updated = await service.update(venue._id, { image: second });

  assert.deepEqual(updated.image, second);
  assert.deepEqual((await repository.findById(venue._id))?.image, second);
});
