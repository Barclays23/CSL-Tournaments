import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Layers3, LogIn, ShieldCheck, UserPlus, UserRound, type LucideIcon } from "lucide-react";
import { CslLogo } from "@/components/brand/CslLogo";
import { PageContainer } from "@/components/layout/PageContainer";

const ACCOUNT_BENEFITS: { icon: LucideIcon; title: string; description: string }[] = [
  { icon: UserRound, title: "Your profile", description: "Your personal details in one place." },
  { icon: Layers3, title: "One connected account", description: "One way into registered CSL features." },
  { icon: ShieldCheck, title: "Ready for what's next", description: "New member features, same account." },
];

export function AuthPageShell({
  mode,
  returnTo,
  showSwitch = true,
  title,
  description,
  eyebrow,
  children,
}: {
  mode: "login" | "register";
  returnTo?: string;
  showSwitch?: boolean;
  title: string;
  description: string;
  eyebrow: string;
  children: ReactNode;
}) {
  const HeaderIcon = mode === "login" ? LogIn : UserPlus;
  const tabBase = "relative flex h-9 items-center justify-center rounded-lg text-sm font-bold transition duration-200";
  const tabActive =
    "bg-gradient-to-r from-accent to-[color-mix(in_oklab,var(--csl-accent)_70%,var(--csl-primary))] text-accent-fg shadow-[0_6px_16px_-8px_color-mix(in_oklab,var(--csl-accent)_70%,transparent)]";
  const tabIdle = "text-muted hover:text-fg";

  return (
    <PageContainer className="max-w-5xl py-3 sm:py-5">
      <div className="relative isolate">
        <div aria-hidden className="pointer-events-none absolute -left-12 -top-10 -z-10 h-64 w-64 rounded-full bg-primary/20 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-12 -right-10 -z-10 h-72 w-72 rounded-full bg-accent/15 blur-3xl" />

        <div className="grid overflow-hidden rounded-3xl border border-line bg-surface shadow-glass lg:grid-cols-[0.85fr_1.15fr]">
          {/* ───────── Left: brand panel ───────── */}
          <aside className="relative hidden flex-col justify-between gap-6 overflow-hidden bg-[#0b2a20] p-7 text-white lg:flex xl:p-8">
            <div
              aria-hidden
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle at 82% 18%, rgba(214,242,92,0.22), transparent 27%), radial-gradient(circle at 12% 82%, rgba(20,145,92,0.42), transparent 34%), linear-gradient(145deg, #0b2a20 0%, #102b35 100%)",
              }}
            />
            <div aria-hidden className="absolute -right-28 top-10 h-80 w-80 rounded-full border border-white/10" />
            <div aria-hidden className="absolute -right-16 top-20 h-64 w-64 rounded-full border-18 border-white/[0.035]" />
            <div aria-hidden className="absolute -bottom-28 -left-24 h-72 w-72 rounded-full border border-[#d6f25c]/15" />
            <div aria-hidden className="absolute -bottom-24 -left-20 h-56 w-56 rounded-full bg-[#d6f25c]/10 blur-3xl" />

            <div className="relative z-10 flex items-center justify-between gap-3">
              <CslLogo variant="full" className="h-12 w-40 max-w-full object-contain" />
              <span className="rounded-full border border-white/20 bg-white/[0.07] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-white/80">
                Member space
              </span>
            </div>

            <div className="relative z-10">
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#d6f25c]">One community. One account.</p>
              <h2 className="mt-3 font-display text-4xl leading-[1.05] text-white xl:text-5xl">
                Your place in <span className="text-[#d6f25c]">the CSL community.</span>
              </h2>
              <div className="mt-6 grid gap-2.5">
                {ACCOUNT_BENEFITS.map(({ icon: Icon, title: benefitTitle, description: benefitDescription }) => (
                  <div key={benefitTitle} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/6 p-3 backdrop-blur-md">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#d6f25c] text-[#17210a]">
                      <Icon aria-hidden className="h-4.5 w-4.5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-white">{benefitTitle}</span>
                      <span className="block text-xs leading-4 text-white/65">{benefitDescription}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </aside>

          {/* ───────── Right: glass form panel ───────── */}
          <section className="relative min-w-0 overflow-hidden bg-glass-strong px-5 py-6 sm:px-8 sm:py-7">
            <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-accent/15 blur-3xl" />
            <div aria-hidden className="pointer-events-none absolute -bottom-24 -left-20 h-64 w-64 rounded-full bg-primary/20 blur-3xl" />
            <div aria-hidden className="pointer-events-none absolute -right-24 top-16 h-72 w-72 rounded-full border border-line" />
            <div aria-hidden className="pointer-events-none absolute -right-14 top-28 h-56 w-56 rounded-full border-16 border-accent/4" />
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 opacity-[0.35] mask-[radial-gradient(ellipse_at_top_right,black,transparent_65%)]"
              style={{ backgroundImage: "radial-gradient(var(--csl-line) 1px, transparent 1px)", backgroundSize: "22px 22px" }}
            />

            <div className="relative mx-auto w-full max-w-lg">
              <div className="mb-4 flex justify-center lg:hidden">
                <CslLogo variant="full" className="h-12 w-40 max-w-full" />
              </div>

              {showSwitch ? (
                <nav aria-label="Account" className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-line bg-glass p-1 backdrop-blur-md">
                  <Link to="/login" search={{ returnTo }} aria-current={mode === "login" ? "page" : undefined} className={`${tabBase} ${mode === "login" ? tabActive : tabIdle}`}>
                    Sign in
                  </Link>
                  <Link to="/register" search={{ returnTo }} aria-current={mode === "register" ? "page" : undefined} className={`${tabBase} ${mode === "register" ? tabActive : tabIdle}`}>
                    Create account
                  </Link>
                </nav>
              ) : null}

              <div className="mb-5 flex items-center gap-3.5">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-accent to-primary text-accent-fg shadow-[0_10px_24px_-10px_color-mix(in_oklab,var(--csl-accent)_70%,transparent)]">
                  <HeaderIcon aria-hidden className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent">{eyebrow}</p>
                  <h1 className="font-display text-3xl leading-tight text-fg sm:text-[2rem]">{title}</h1>
                </div>
              </div>
              <p className="-mt-2 mb-5 text-sm leading-5 text-muted">{description}</p>

              {children}
            </div>
          </section>
        </div>
      </div>
    </PageContainer>
  );
}