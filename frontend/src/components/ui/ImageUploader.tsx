import { useState, type ChangeEvent, type JSX } from "react";
import { ImagePlus } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { uploadImage, type UploadPurpose } from "@/services/uploadService";
import type { Asset } from "@/types/api.types";
import { errorMessage } from "@/utils/errorHandler";

export interface ImageUploaderProps {
  label: string;
  value?: Asset | null;
  purpose: UploadPurpose;
  onChange: (asset: Asset | null) => void;
  previewMode?: "avatar" | "landscape";
}

export function ImageUploader({
  label,
  value,
  purpose,
  onChange,
  previewMode = "avatar",
}: ImageUploaderProps): JSX.Element {
  const [uploading, setUploading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setUploading(true);
    setError(null);
    try {
      const response = await uploadImage(file, purpose);
      onChange(response.data);
    } catch (reason: unknown) {
      setError(errorMessage(reason));
    } finally {
      setUploading(false);
    }
  };

  const preview = previewMode === "landscape" ? (
    <div className="flex aspect-video w-32 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-surface sm:w-40">
      {value ? (
        <img src={value.url} alt={label} className="h-full w-full object-cover" />
      ) : (
        <div className="flex flex-col items-center gap-1 text-muted">
          <ImagePlus className="h-6 w-6" />
          <span className="text-[10px]">No photo</span>
        </div>
      )}
    </div>
  ) : (
    <Avatar name={label} asset={value} className="h-16 w-16" />
  );

  return (
    <div>
      <span className="mb-1.5 block text-sm font-medium text-fg">{label}</span>
      <div className="flex flex-wrap items-center gap-3">
        {preview}
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line bg-glass px-4 text-sm font-semibold text-fg">
          <ImagePlus className="h-4 w-4" />
          {uploading ? "Uploading…" : value ? "Replace image" : "Upload image"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            className="sr-only"
            disabled={uploading}
            onChange={handleFileChange}
          />
        </label>
        {value ? (
          <button
            type="button"
            className="text-sm text-muted underline"
            disabled={uploading}
            onClick={() => onChange(null)}
          >
            Remove
          </button>
        ) : null}
      </div>
      {error ? <p className="mt-1 text-sm text-danger">{error}</p> : null}
    </div>
  );
}
