import { Types } from "mongoose";
import { AppError } from "../../shared/errors/appError.js";
import type { IUploadService } from "../uploads/upload.interfaces.js";
import { VenueRepository } from "./venue.repository.js";
import type { VenueDto, VenueEntity, VenueWriteDto, VenueUpdateDto } from "./venue.types.js";

export class VenueService {
  constructor(
    private readonly repo: VenueRepository,
    private readonly uploadService: Pick<IUploadService, "deleteUploadedImage">,
  ) {}

  async list(status: "active" | "inactive" | "all" = "active", isAdmin = false): Promise<VenueDto[]> {
    const visibleStatus = isAdmin ? status : "active";
    return (await this.repo.list(visibleStatus)).map(venue => this.map(venue));
  }

  async get(id: string, isAdmin = false): Promise<VenueDto> {
    this.ensureId(id);
    const venue = await this.repo.findById(id);
    if (!venue || (!isAdmin && venue.status !== "active")) {
      throw new AppError("Venue not found", 404, "VENUE_NOT_FOUND");
    }
    return this.map(venue);
  }

  async create(input: VenueWriteDto): Promise<VenueDto> {
    const normalizedName = this.normalize(input.name);
    if (await this.repo.findByNormalizedName(normalizedName)) {
      throw new AppError("A venue with this name already exists", 409, "DUPLICATE_VENUE", {
        name: "Choose a unique venue name",
      });
    }

    try {
      const venue = await this.repo.create({
        name: input.name.trim(),
        normalizedName,
        location: input.location?.trim() || null,
        notes: input.notes?.trim() || null,
        image: input.image ?? null,
      });
      return this.map(venue);
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw new AppError("A venue with this name already exists", 409, "DUPLICATE_VENUE", {
          name: "Choose a unique venue name",
        });
      }
      throw error;
    }
  }

  async update(id: string, input: VenueUpdateDto): Promise<VenueDto> {
    this.ensureId(id);
    const current = await this.repo.findById(id);
    if (!current) throw new AppError("Venue not found", 404, "VENUE_NOT_FOUND");

    const name = input.name?.trim() ?? current.name;
    const normalizedName = this.normalize(name);
    if (input.name !== undefined && await this.repo.findByNormalizedName(normalizedName, id)) {
      throw new AppError("A venue with this name already exists", 409, "DUPLICATE_VENUE", {
        name: "Choose a unique venue name",
      });
    }

    const previousImage = current.image ?? null;
    const nextImage = input.image === undefined ? previousImage : input.image;
    try {
      const saved = await this.repo.update(id, {
        name,
        normalizedName,
        location: input.location === undefined ? current.location : input.location?.trim() || null,
        notes: input.notes === undefined ? current.notes : input.notes?.trim() || null,
        image: nextImage,
        status: input.status ?? current.status,
      });
      if (!saved) throw new AppError("Venue not found", 404, "VENUE_NOT_FOUND");

      if (previousImage?.publicId && previousImage.publicId !== nextImage?.publicId) {
        await this.cleanupImageIfUnreferenced(previousImage, id);
      }
      return this.map(saved);
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw new AppError("A venue with this name already exists", 409, "DUPLICATE_VENUE", {
          name: "Choose a unique venue name",
        });
      }
      throw error;
    }
  }

  async delete(id: string): Promise<void> {
    this.ensureId(id);
    const current = await this.repo.findById(id);
    if (!current) throw new AppError("Venue not found", 404, "VENUE_NOT_FOUND");
    if (await this.repo.countFixtureReferences(id)) {
      throw new AppError("This venue is used by existing fixtures. Mark it inactive instead of deleting it.", 409, "VENUE_IN_USE");
    }
    const deleted = await this.repo.delete(id);
    if (deleted && current.image?.publicId) {
      await this.cleanupImageIfUnreferenced(current.image);
    }
  }

  private async cleanupImageIfUnreferenced(image: { publicId: string }, excludeVenueId?: string): Promise<void> {
    try {
      if (await this.repo.hasImagePublicId(image.publicId, excludeVenueId)) return;
      await this.uploadService.deleteUploadedImage(image.publicId);
    } catch (error) {
      // Database changes remain successful even when Cloudinary cleanup is temporarily unavailable.
      console.error("Unable to clean up an unreferenced Venue image", error);
    }
  }

  private normalize(value: string) {
    return value.trim().normalize("NFKC").replace(/\s+/g, " ").toLocaleLowerCase("en");
  }

  private ensureId(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new AppError("Invalid venue ID", 400, "INVALID_ID");
  }

  private map(venue: VenueEntity): VenueDto {
    return {
      _id: String(venue._id),
      name: venue.name,
      location: venue.location,
      notes: venue.notes,
      image: venue.image ?? null,
      status: venue.status,
      createdAt: venue.createdAt.toISOString(),
      updatedAt: venue.updatedAt.toISOString(),
    };
  }
}
