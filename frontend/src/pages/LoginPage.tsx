import { useEffect, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Eye, EyeOff, LockKeyhole, ShieldCheck, UserRound } from "lucide-react";
import { toast } from "sonner";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { FormField } from "@/components/forms/FormField";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { USE_MOCK_API } from "@/config/env";
import { useAuth } from "@/contexts/AuthContext";
import { PREVIEW_LOGIN } from "@/mocks/repository";
import { loginSchema, type LoginValues } from "@/schemas/auth.schema";
import { errorMessage, toApiError } from "@/utils/errorHandler";
import { Route } from "@/routes/login";
import { safeReturnPath } from "@/utils/predictionRules";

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
    <AuthPageShell
      eyebrow="Member sign in"
      title="Welcome back"
      description="Sign in to manage your profile and continue with the CSL features available to your account."
    >
      {USE_MOCK_API ? (
        <p className="mb-6 rounded-2xl border border-line bg-surface px-4 py-3 text-sm leading-6 text-muted">
          Preview mode, not production authentication. Sample admin: {PREVIEW_LOGIN.email} / {PREVIEW_LOGIN.password}
        </p>
      ) : null}

      <form className="grid gap-5" onSubmit={submit} noValidate>
        <FormField label="Email, mobile or username" required error={form.formState.errors.identifier?.message}>
          <div className="relative">
            <UserRound aria-hidden className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-faint" />
            <Input
              type="text"
              autoComplete="username"
              placeholder="Enter your email, mobile or username"
              className="h-12 rounded-xl pl-12"
              {...form.register("identifier")}
            />
          </div>
        </FormField>

        <FormField label="Password" required error={form.formState.errors.password?.message}>
          <div className="relative">
            <LockKeyhole aria-hidden className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-faint" />
            <Input
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Enter your password"
              className="h-12 rounded-xl pl-12 pr-12"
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

        <Button type="submit" disabled={submitting} className="group mt-1 h-12 w-full rounded-xl shadow-glass">
          <span className="inline-flex items-center justify-center gap-2">
            {submitting ? "Signing in…" : "Sign in to your account"}
            {submitting ? null : <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
          </span>
        </Button>
      </form>

      {pendingVerificationEmail ? (
        <div role="status" className="mt-5 flex items-start gap-3 rounded-2xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          <ShieldCheck aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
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
            Create your account
          </Link>
        </p>
      ) : null}
    </AuthPageShell>
  );
}
