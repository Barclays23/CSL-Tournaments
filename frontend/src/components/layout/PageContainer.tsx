import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/*
 * Minimal side padding on phones/tablets so content gets the maximum width;
 * grows only on large screens.
 */
export function PageContainer({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("mx-auto min-w-0 w-full max-w-7xl px-1 py-3 sm:px-2 sm:py-4 md:px-3 lg:px-8 lg:py-6", className)}>
      {children}
    </div>
  );
}