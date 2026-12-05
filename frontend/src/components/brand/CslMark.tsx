import { CslLogo } from "@/components/brand/CslLogo";

export function CslMark({ className }: { className?: string }) {
  return <CslLogo variant="mark" className={className ?? "h-10 w-10"} />;
}
