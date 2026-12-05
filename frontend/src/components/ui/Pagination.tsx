import type { IPagination } from "@/types/api.types";
import { Button } from "@/components/ui/Button";
import { TONES, pillClass, type Tone } from "@/components/ui/Tones";

export function Pagination({
  pagination,
  onPage,
  tone = "primary",
}: {
  pagination?: IPagination;
  onPage: (page: number) => void;
  tone?: Tone;
}) {
  if (!pagination || pagination.totalPages <= 1) return null;
  const t = TONES[tone];
  return (
    <div
      className={`mt-6 flex items-center justify-between gap-3 rounded-card border p-3 backdrop-blur-xl shadow-glass ${t.section}`}
    >
      <p className={pillClass(tone)}>
        Page {pagination.page} of {pagination.totalPages}
      </p>
      <div className="flex gap-2">
        <Button
          variant="surface"
          size="sm"
          disabled={pagination.page <= 1}
          onClick={() => onPage(pagination.page - 1)}
        >
          Previous
        </Button>
        <Button
          variant="surface"
          size="sm"
          disabled={pagination.page >= pagination.totalPages}
          onClick={() => onPage(pagination.page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}