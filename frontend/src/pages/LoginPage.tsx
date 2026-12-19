import { useEffect, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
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

export function LoginPage() {
  const { login, isAuthenticated, isLoading, user } = useAuth();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { returnTo: requestedReturnTo } = Route.useSearch();
  const returnTo = safeReturnPath(requestedReturnTo);
  const [submitting, setSubmitting] = useState(false);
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

  return (
    <PageContainer className="max-w-lg">
      <GlassCard className="p-6">
        <CslLogo variant="full" className="mx-auto mb-6 h-20 w-64 max-w-full" />
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">Account access</p>
        <h1 className="mt-2 font-display text-5xl text-fg">Sign in</h1>
        <p className="mt-2 text-sm text-muted">Use your registered email address, mobile number or username. Public tournament information remains available without signing in.</p>
        {USE_MOCK_API ? (
          <p className="mt-4 rounded-control border border-line bg-surface px-3 py-2 text-sm text-muted">
            Preview mode, not production authentication. Sample admin: {PREVIEW_LOGIN.email} / {PREVIEW_LOGIN.password}
          </p>
        ) : null}
        <form
          className="mt-6 grid gap-4"
          onSubmit={form.handleSubmit(async (values) => {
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
          })}
        >
          <FormField
            label="Email, Mobile, or Username"
            required
            error={form.formState.errors.identifier?.message}
          >
            <Input
              type="text"
              autoComplete="username"
              placeholder="Email, Mobile, or Username"
              {...form.register("identifier")}
            />
          </FormField>
          <FormField label="Password" required error={form.formState.errors.password?.message}>
            <Input type="password" placeholder="Enter Your Password" autoComplete="current-password" {...form.register("password")} />
          </FormField>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Signing in…" : "Sign in"}
          </Button>
        </form>
        {pendingVerificationEmail ? (
          <div className="mt-4 rounded-control border border-line bg-surface px-3 py-3 text-sm">
            <p className="text-muted">This account has not verified its email address yet.</p>
            <Link to="/verify-email" search={{ email: pendingVerificationEmail, returnTo }} className="mt-1 inline-flex font-semibold text-accent hover:underline">
              Continue email verification
            </Link>
          </div>
        ) : null}
        {pathname === "/login" ? (
          <p className="mt-6 text-center text-sm text-muted">
            New to CSL? <Link to="/register" search={{ returnTo }} className="font-semibold text-accent hover:underline">Create an account</Link>
          </p>
        ) : null}
      </GlassCard>
    </PageContainer>
  );
}
