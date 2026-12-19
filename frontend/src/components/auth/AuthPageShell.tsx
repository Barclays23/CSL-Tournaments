import type { ReactNode } from "react";
import { Layers3, ShieldCheck, UserRound, type LucideIcon } from "lucide-react";
import { CslLogo } from "@/components/brand/CslLogo";
import { PageContainer } from "@/components/layout/PageContainer";

const ACCOUNT_BENEFITS: { icon: LucideIcon; title: string; description: string }[] = [
  {
    icon: UserRound,
    title: "Your profile",
    description: "Keep your personal details together in one place.",
  },
  {
    icon: Layers3,
    title: "One connected account",
    description: "A consistent way to access registered CSL features.",
  },
  {
    icon: ShieldCheck,
    title: "Ready for what's next",
    description: "New member experiences can grow with the same account.",
  },
];

export function AuthPageShell({
  title,
  description,
  eyebrow,
  children,
}: {
  title: string;
  description: string;
  eyebrow: string;
  children: ReactNode;
}) {
  return (
    <PageContainer className="max-w-6xl py-5 sm:py-8 lg:py-10">
      <div className="relative isolate">
        <div
          aria-hidden
          className="pointer-events-none absolute -left-12 -top-10 -z-10 h-72 w-72 rounded-full bg-primary/20 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-12 -right-10 -z-10 h-80 w-80 rounded-full bg-accent/15 blur-3xl"
        />

        <div className="grid overflow-hidden rounded-[1.75rem] border border-line bg-surface shadow-glass lg:grid-cols-[0.92fr_1.08fr]">
          <aside className="relative hidden min-h-[720px] flex-col justify-between overflow-hidden bg-[#0b2a20] p-9 text-white lg:flex xl:p-11">
            <div
              aria-hidden
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle at 82% 18%, rgba(214,242,92,0.22), transparent 27%), radial-gradient(circle at 12% 82%, rgba(20,145,92,0.42), transparent 34%), linear-gradient(145deg, #0b2a20 0%, #102b35 100%)",
              }}
            />
            <div aria-hidden className="absolute -right-32 top-16 h-[27rem] w-[27rem] rounded-full border border-white/10" />
            <div aria-hidden className="absolute -right-20 top-28 h-[23rem] w-[23rem] rounded-full border-[22px] border-white/[0.035]" />
            <div aria-hidden className="absolute -bottom-36 -left-28 h-96 w-96 rounded-full border border-[#d6f25c]/15" />
            <div aria-hidden className="absolute bottom-[-7.5rem] left-[-6.5rem] h-72 w-72 rounded-full bg-[#d6f25c]/10 blur-3xl" />

            <div className="relative z-10 flex items-center justify-between gap-4">
              <CslLogo variant="full" className="h-14 w-48 max-w-full object-contain" />
              <span className="rounded-full border border-white/20 bg-white/[0.07] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-white/80">
                Member space
              </span>
            </div>

            <div className="relative z-10 max-w-lg">
              <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#d6f25c]">
                One community. One account.
              </p>
              <h2 className="mt-5 font-display text-5xl leading-[1.05] text-white xl:text-6xl">
                Your place in
                <br />
                <span className="text-[#d6f25c]">the CSL community.</span>
              </h2>
              <p className="mt-5 max-w-md text-sm leading-7 text-white/75">
                A personal space for your profile, activity and the experiences available to registered members. As CSL grows, your account can grow with it.
              </p>

              <div className="mt-9 grid gap-3">
                {ACCOUNT_BENEFITS.map(({ icon: Icon, title: benefitTitle, description: benefitDescription }) => (
                  <div
                    key={benefitTitle}
                    className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-3.5 backdrop-blur-md"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#d6f25c] text-[#17210a]">
                      <Icon aria-hidden className="h-5 w-5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-white">{benefitTitle}</span>
                      <span className="mt-0.5 block text-xs leading-5 text-white/65">{benefitDescription}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="relative z-10 flex items-center justify-between border-t border-white/15 pt-5 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/50">
              <span>CSL · Your account</span>
              <span>Made for the community</span>
            </div>
          </aside>

          <section className="min-w-0 bg-glass-strong px-5 py-7 sm:px-9 sm:py-10 lg:px-10 lg:py-12 xl:px-14">
            <div className="mx-auto w-full max-w-xl">
              <div className="mb-8 flex flex-col items-center text-center lg:hidden">
                <CslLogo variant="full" className="mb-5 h-14 w-48 max-w-full" />
                <span className="rounded-full border border-line bg-surface px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-accent">
                  Your CSL account
                </span>
              </div>

              <div className="mb-8">
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-accent">{eyebrow}</p>
                <h1 className="mt-2 font-display text-4xl leading-tight text-fg sm:text-5xl">{title}</h1>
                <p className="mt-3 max-w-lg text-sm leading-6 text-muted">{description}</p>
              </div>

              {children}
            </div>
          </section>
        </div>
      </div>
    </PageContainer>
  );
}
