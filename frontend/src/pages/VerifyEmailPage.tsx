import { Link, useNavigate } from "@tanstack/react-router";
import { MailCheck } from "lucide-react";
import { CslLogo } from "@/components/brand/CslLogo";
import { EmailOtpVerification } from "@/components/auth/EmailOtpVerification";
import { PageContainer } from "@/components/layout/PageContainer";
import { GlassCard } from "@/components/ui/GlassCard";
import * as authService from "@/services/authService";
import { useAuth } from "@/contexts/AuthContext";
import { Route } from "@/routes/verify-email";
import { safeReturnPath } from "@/utils/predictionRules";

export function VerifyEmailPage() {
  const { email, returnTo: requestedReturnTo } = Route.useSearch();
  const returnTo = safeReturnPath(requestedReturnTo);
  const navigate = useNavigate();
  const { loadCurrentUser } = useAuth();

  const handleVerified = async () => {
    await loadCurrentUser();
    if (returnTo) {
      const target = new URL(returnTo, "https://csl.invalid");
      const search = Object.fromEntries(target.searchParams.entries());
      await navigate({ to: target.pathname as never, search: search as never });
    } else {
      await navigate({ to: "/" });
    }
  };

  return (
    <PageContainer className="max-w-lg">
      <GlassCard className="p-5 sm:p-8">
        <CslLogo variant="full" className="mx-auto mb-6 h-16 w-56 max-w-full" />
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-accent/15 text-accent">
          <MailCheck className="h-7 w-7" />
        </div>
        <p className="mt-5 text-center text-xs font-semibold uppercase tracking-[0.18em] text-accent">Email verification</p>
        <h1 className="mt-2 text-center font-display text-4xl text-fg">Verify your email</h1>
        {email ? (
          <>
            <p className="mt-3 text-center text-sm leading-6 text-muted">Enter the six-digit code sent to your registered email address.</p>
            <p className="mt-2 break-all text-center text-sm font-semibold text-fg">{email}</p>
            <EmailOtpVerification email={email} onVerified={handleVerified} />
          </>
        ) : (
          <div className="mt-6 grid gap-3">
            <p role="alert" className="text-center text-sm text-danger">The verification email address is missing. Please register or sign in and open your Profile page.</p>
            <Link to="/register" search={{ returnTo }} className="text-center text-sm font-semibold text-accent hover:underline">Create an account</Link>
          </div>
        )}
        <p className="mt-5 text-center text-sm text-muted">
          <Link to="/profile" className="font-semibold text-accent hover:underline">Go to your profile</Link>
        </p>
      </GlassCard>
    </PageContainer>
  );
}
