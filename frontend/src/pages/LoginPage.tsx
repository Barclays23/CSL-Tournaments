import { useEffect, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Eye, EyeOff, Lock, ShieldCheck, Target, Trophy, User } from "lucide-react";
import { toast } from "sonner";
import { FormField } from "@/components/forms/FormField";
import { CslLogo } from "@/components/brand/CslLogo";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { Input } from "@/components/ui/Input";
import { USE_MOCK_API } from "@/config/env";
import { useAuth } from "@/contexts/AuthContext";
import { PREVIEW_LOGIN } from "@/mocks/repository";
import { loginSchema, type LoginValues } from "@/schemas/auth.schema";
import { errorMessage, toApiError } from "@/utils/errorHandler";
import { Route } from "@/routes/login";
import { safeReturnPath } from "@/utils/predictionRules";

const HIGHLIGHTS = [
  { icon: Target, title: "Predict every match", text: "Lock in your scores before kick-off." },
  { icon: Trophy, title: "Climb the leaderboard", text: "Earn points and see where you stand." },
  { icon: ShieldCheck, title: "Your picks stay yours", text: "Verified accounts keep the league fair." },
];

export function LoginPage() {
  const { login, isAuthenticated, isLoading, user } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { returnTo: requestedReturnTo } = Route.useSearch();
  const returnTo = safeReturnPath(requestedReturnTo);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: "", password: "" },
  });

  useEffect(() => {
    if (isLoading || !isAuthenticated) return;
    if (user?.role === "admin") {
      void navigate({ to: "/admin/dashboard" });
      return;
    }
    if (returnTo) {
      const target = new URL(returnTo, "https://csl.invalid");
      const search = Object.fromEntries(target.searchParams.entries());
      void navigate({ to: target.pathname as never, search: search as never });
    } else {
      void navigate({ to: "/" });
    }
  }, [isAuthenticated, isLoading, navigate, user?.role, returnTo]);

  const submit = form.handleSubmit(async (values) => {
    setSubmitting(true);
    setPendingVerificationEmail(null);
    try {
      await login(values.identifier, values.password, returnTo);
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.errorCode === "EMAIL_NOT_VERIFIED") {
        setPendingVerificationEmail(apiError.fieldErrors?.email ?? null);
        toast.error("Please verify your email address before signing in.");
      } else {
        toast.error(errorMessage(error));
      }
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <PageContainer className="max-w-5xl">
      <div className="relative isolate">
        {/* Ambient glow behind the glass */}
        <div aria-hidden className="pointer-events-none absolute -left-10 -top-10 -z-10 h-72 w-72 rounded-full bg-accent/20 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-16 right-0 -z-10 h-80 w-80 rounded-full bg-primary/30 blur-3xl" />

        <GlassCard className="grid overflow-hidden p-0 backdrop-blur-2xl lg:grid-cols-[1.05fr_1fr]">
          {/* Showcase panel */}
          <aside className="pitch-stripes relative hidden flex-col justify-between overflow-hidden p-10 lg:flex">
            <div aria-hidden className="pitch-lines absolute inset-0" />
            <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-bg/80 via-bg/10 to-transparent" />
            <div className="relative">
              <CslLogo variant="full" className="h-16 w-52" />
            </div>
            <div className="relative">
              <h2 className="font-display text-4xl leading-tight text-white">Back for another matchday?</h2>
              <p className="mt-3 max-w-sm text-sm leading-6 text-white/80">Pick up where you left off. Your predictions and points are waiting.</p>
              <ul className="mt-8 grid gap-3">
                {HIGHLIGHTS.map(({ icon: Icon, title, text }) => (
                  <li key={title} className="flex items-start gap-3 rounded-control border border-white/15 bg-white/10 p-3 backdrop-blur-md">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span>
                      <span className="block text-sm font-bold text-white">{title}</span>
                      <span className="block text-xs text-white/75">{text}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </aside>

          {/* Form panel */}
          <section className="bg-glass-strong/60 p-6 sm:p-10">
            <CslLogo variant="full" className="mx-auto mb-6 h-16 w-52 max-w-full lg:hidden" />
            <h1 className="font-display text-4xl text-fg sm:text-5xl">Welcome back</h1>
            <p className="mt-2 text-sm leading-6 text-muted">
              Sign in with your email, mobile number or username. Public tournament info stays open to everyone.
            </p>

            {USE_MOCK_API ? (
              <p className="mt-4 rounded-control border border-line bg-surface/70 px-3 py-2 text-sm text-muted">
                Preview mode, not production authentication. Sample admin: {PREVIEW_LOGIN.email} / {PREVIEW_LOGIN.password}
              </p>
            ) : null}

            <form className="mt-8 grid gap-5" onSubmit={submit} noValidate>
              <FormField label="Email, mobile or username" required error={form.formState.errors.identifier?.message}>
                <div className="relative">
                  <User aria-hidden className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-faint" />
                  <Input
                    type="text"
                    autoComplete="username"
                    placeholder="you@example.com"
                    className="pl-12"
                    {...form.register("identifier")}
                  />
                </div>
              </FormField>

              <FormField label="Password" required error={form.formState.errors.password?.message}>
                <div className="relative">
                  <Lock aria-hidden className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-faint" />
                  <Input
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    className="pl-12 pr-12"
                    {...form.register("password")}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute inset-y-0 right-2 inline-flex w-10 items-center justify-center rounded-full text-muted transition hover:text-fg"
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </FormField>

              <Button type="submit" disabled={submitting} className="group mt-1 w-full shadow-glass">
                <span className="inline-flex items-center justify-center gap-2">
                  {submitting ? "Signing in…" : "Sign in"}
                  {submitting ? null : <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
                </span>
              </Button>
            </form>

            {pendingVerificationEmail ? (
              <div role="status" className="mt-5 flex items-start gap-3 rounded-control border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
                <div>
                  <p className="text-fg">This account hasn't verified its email address yet.</p>
                  <Link
                    to="/verify-email"
                    search={{ email: pendingVerificationEmail, returnTo }}
                    className="mt-1 inline-flex font-semibold text-accent hover:underline"
                  >
                    Verify your email
                  </Link>
                </div>
              </div>
            ) : null}

            {pathname === "/login" ? (
              <p className="mt-8 border-t border-line pt-6 text-center text-sm text-muted">
                New to CSL?{" "}
                <Link to="/register" search={{ returnTo }} className="font-semibold text-accent hover:underline">
                  Create an account
                </Link>
              </p>
            ) : null}
          </section>
        </GlassCard>
      </div>
    </PageContainer>
  );
}