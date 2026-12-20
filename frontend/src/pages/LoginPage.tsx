import { useEffect, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Eye, EyeOff, Loader2, LockKeyhole, ShieldCheck, UserRound } from "lucide-react";
import { toast } from "sonner";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { AuthInput, authSubmitClass } from "@/components/auth/AuthField";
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
      if (user.emailVerified === true) {
        void navigate({ to: "/admin/dashboard" });
      } else {
        toast.warning("Please verify your email address from your Profile page to access the admin panel.");
        void navigate({ to: "/profile", replace: true });
      }
      return;
    }
    if (returnTo) {
      const target = new URL(returnTo, "https://csl.invalid");
      const search = Object.fromEntries(target.searchParams.entries());
      void navigate({ to: target.pathname as never, search: search as never });
    } else {
      void navigate({ to: "/" });
    }
  }, [isAuthenticated, isLoading, navigate, user?.role, user?.emailVerified, returnTo]);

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

  const errors = form.formState.errors;

  return (
    <AuthPageShell
      mode="login"
      returnTo={returnTo}
      showSwitch={pathname === "/login"}
      eyebrow="Member sign in"
      title="Welcome back"
      description="Sign in to manage your profile and use your CSL account."
    >
      {USE_MOCK_API ? (
        <p className="mb-4 rounded-xl border border-line bg-glass px-3 py-2 text-xs leading-5 text-muted backdrop-blur-md">
          Preview mode, not production authentication. Sample admin: {PREVIEW_LOGIN.email} / {PREVIEW_LOGIN.password}
        </p>
      ) : null}

      <form className="grid gap-4" onSubmit={submit} noValidate>
        <AuthInput
          label="Email, mobile or username"
          required
          icon={UserRound}
          type="text"
          autoComplete="username"
          placeholder="Enter your email, mobile or username"
          error={errors.identifier?.message}
          {...form.register("identifier")}
        />

        <AuthInput
          label="Password"
          required
          icon={LockKeyhole}
          type={showPassword ? "text" : "password"}
          autoComplete="current-password"
          placeholder="Enter your password"
          error={errors.password?.message}
          trailing={
            <button
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword((value) => !value)}
              className="mr-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-muted transition hover:bg-accent/10 hover:text-fg"
            >
              {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          }
          {...form.register("password")}
        />

        <button type="submit" disabled={submitting} className={`${authSubmitClass} mt-1`}>
          <span className="relative inline-flex items-center gap-2">
            {submitting ? (
              <>
                <Loader2 aria-hidden className="h-4 w-4 animate-spin" />
                Signing in…
              </>
            ) : (
              <>
                Sign in to your account
                <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </>
            )}
          </span>
        </button>
      </form>

      {pendingVerificationEmail ? (
        <div role="status" className="mt-5 flex items-start gap-3 rounded-2xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm backdrop-blur-md">
          <ShieldCheck aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
          <div>
            <p className="text-fg">This account hasn't verified its email address yet.</p>
            <Link to="/verify-email" search={{ email: pendingVerificationEmail, returnTo }} className="mt-1 inline-flex font-semibold text-accent hover:underline">
              Verify your email
            </Link>
          </div>
        </div>
      ) : null}
    </AuthPageShell>
  );
}