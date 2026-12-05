import type { ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { TONES, type Tone } from "@/components/ui/Tones";

export function Drawer({
  open,
  title,
  description,
  onClose,
  children,
  loading = false,
  loadingLabel = "Loading...",
  tone = "primary",
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  loading?: boolean;
  loadingLabel?: string;
  tone?: Tone;
}) {
  const t = TONES[tone];
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && !loading) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-bg/70 backdrop-blur-sm" />
        <Dialog.Content
          aria-busy={loading}
          onEscapeKeyDown={(event) => {
            if (loading) event.preventDefault();
          }}
          onInteractOutside={(event) => {
            if (loading) event.preventDefault();
          }}
          className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col overflow-hidden border-l bg-glass-strong p-5 shadow-glass backdrop-blur-2xl ${t.divider}`}
        >
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 ${t.glow}`}
          />
          <div
            className={`relative flex shrink-0 items-start justify-between gap-3 border-b pb-4 ${t.divider}`}
          >
            <div>
              <Dialog.Title
                className={`font-display text-3xl leading-none ${t.text}`}
              >
                {title}
              </Dialog.Title>
              {description ? (
                <Dialog.Description className="mt-2 text-sm text-muted">
                  {description}
                </Dialog.Description>
              ) : null}
            </div>
            <Dialog.Close asChild>
              <IconButton aria-label="Close" disabled={loading}>
                <X className="h-4 w-4" />
              </IconButton>
            </Dialog.Close>
          </div>
          <div className="relative mt-5 min-h-0 flex-1 overflow-y-auto">
            {children}
          </div>
          {loading ? (
            <LoadingSpinner label={loadingLabel} size="lg" mode="cover" />
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}