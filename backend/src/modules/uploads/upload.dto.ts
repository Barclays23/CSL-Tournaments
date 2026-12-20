export type UploadPurpose =
  | "user-profile"
  | "player-profile"
  | "team-logo"
  | "team-poster"
  | "manager-profile"
  | "sponsor-logo"
  | "organizer-profile"
  | "organizing-club-logo"
  | "news-cover"
  | "venue-photo";

export interface ImageUploadDto {
  purpose: UploadPurpose;
}
export type ImageUploadInput = ImageUploadDto;
