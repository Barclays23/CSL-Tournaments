import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { MailCheck, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { CslLogo } from "@/components/brand/CslLogo";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import * as authService from "@/services/authService";
import { useAuth } from "@/contexts/AuthContext";
import { errorMessage, toApiError } from "@/utils/errorHandler";
import { Route } from "@/routes/verify-email";
import { safeReturnPath } from "@/utils/predictionRules";

function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  const remaining = (seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${remaining}`;
}

export function VerifyEmailPage() {
  const { email, returnTo: requestedReturnTo } = Route.useSearch();
  const returnTo = safeReturnPath(requestedReturnTo);
  const navigate = useNavigate();
  const { loadCurrentUser } = useAuth();
  const [otp, setOtp] = useState<string[]>(["", "", "", "", "", ""]);
  const [countdown, setCountdown] = useState(0);
  const [loadingStatus, setLoadingStatus] = useState(Boolean(email));
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [verified, setVerified] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const showPageError = (error: unknown) => {
    const message = errorMessage(error);
    setPageError(message);
    toast.error(message);
  };

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setInterval(() => setCountdown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [countdown]);

  useEffect(() => {
    let cancelled = false;
    if (!email) return;
    authService.getVerificationStatus(email)
      .then((response) => {
        if (cancelled) return;
        setVerified(response.data.isVerified);
        setCountdown(response.data.resendAfterSeconds);
        if (!response.data.isVerified && response.data.otpExpiresInSeconds === 0) {
          const message = "Your verification code has expired. Request a new code.";
          setPageError(message);
          toast.error(message);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const message = errorMessage(error);
          setPageError(message);
          toast.error(message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingStatus(false);
      });
    return () => { cancelled = true; };
  }, [email]);

  const updateDigit = (index: number, rawValue: string) => {
    const digit = rawValue.replace(/\D/g, "").slice(-1);
    setOtp((current) => current.map((value, currentIndex) => currentIndex === index ? digit : value));
    if (digit && index < 5) inputRefs.current[index + 1]?.focus();
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    setOtp(Array.from({ length: 6 }, (_, index) => pasted[index] ?? ""));
    inputRefs.current[Math.min(pasted.length, 5)]?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>, index: number) => {
    if (event.key === "Backspace" && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
    if (event.key === "ArrowLeft" && index > 0) inputRefs.current[index - 1]?.focus();
    if (event.key === "ArrowRight" && index < 5) inputRefs.current[index + 1]?.focus();
  };

  const verify = async () => {
    if (!email || otp.some((digit) => !digit)) return;
    setVerifying(true);
    setPageError(null);
    try {
      await authService.verifyEmail(email, otp.join(""));
      await loadCurrentUser();
      toast.success("Email verified. Your CSL account is ready.");
      if (returnTo) {
        const target = new URL(returnTo, "https://csl.invalid");
        const search = Object.fromEntries(target.searchParams.entries());
        await navigate({ to: target.pathname as never, search: search as never });
      } else {
        await navigate({ to: "/" });
      }
    } catch (error) {
      showPageError(error);
      setOtp(["", "", "", "", "", ""]);
      inputRefs.current[0]?.focus();
    } finally {
      setVerifying(false);
    }
  };

  const resend = async () => {
    if (!email || countdown > 0 || resending) return;
    setResending(true);
    setPageError(null);
    try {
      const response = await authService.resendVerificationOtp(email);
      setCountdown(response.data.resendAfterSeconds);
      setOtp(["", "", "", "", "", ""]);
      inputRefs.current[0]?.focus();
      toast.success("A new verification code has been sent to your email.");
    } catch (error) {
      const apiError = toApiError(error);
      const retryAfter = Number(apiError.fieldErrors?.retryAfterSeconds);
      if (Number.isFinite(retryAfter) && retryAfter > 0) setCountdown(retryAfter);
      showPageError(error);
    } finally {
      setResending(false);
    }
  };

  return (
    <PageContainer className="max-w-lg">
      <GlassCard className="p-5 sm:p-8">
        <CslLogo variant="full" className="mx-auto mb-6 h-16 w-56 max-w-full" />
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-accent/15 text-accent">
          {verified ? <ShieldCheck className="h-7 w-7" /> : <MailCheck className="h-7 w-7" />}
        </div>
        <p className="mt-5 text-center text-xs font-semibold uppercase tracking-[0.18em] text-accent">Email verification</p>
        <h1 className="mt-2 text-center font-display text-4xl text-fg">{verified ? "Email already verified" : "Check your inbox"}</h1>
        <p className="mt-3 text-center text-sm leading-6 text-muted">
          {verified ? "This email address has already been verified." : "Enter the six-digit code we sent to the registered email address."}
        </p>
        {email ? (
          <p className="mt-3 break-all text-center text-sm font-semibold text-fg">{email}</p>
        ) : null}

        {loadingStatus ? (
          <p className="mt-6 text-center text-sm text-muted">Checking verification status…</p>
        ) : verified ? (
          <div className="mt-6 grid gap-3">
            <p className="rounded-control border border-line bg-surface px-3 py-3 text-center text-sm text-muted">Your account is active. You can sign in now.</p>
            <Link to="/login" search={{ returnTo }} className="text-center text-sm font-semibold text-accent hover:underline">Go to sign in</Link>
          </div>
        ) : email ? (
          <>
            <div className="mt-7 flex justify-center gap-2 sm:gap-3" aria-label="Six digit verification code">
              {Array.from({ length: 6 }, (_, index) => (
                <input
                  key={index}
                  ref={(element) => { inputRefs.current[index] = element; }}
                  aria-label={`Verification digit ${index + 1}`}
                  autoComplete={index === 0 ? "one-time-code" : "off"}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={1}
                  value={otp[index] ?? ""}
                  onChange={(event) => updateDigit(index, event.target.value)}
                  onKeyDown={(event) => handleKeyDown(event, index)}
                  onPaste={handlePaste}
                  className="h-12 w-11 rounded-control border border-line bg-glass-strong text-center text-xl font-bold tracking-wide text-fg outline-none focus:border-accent sm:h-14 sm:w-12"
                />
              ))}
            </div>
            {pageError ? <p role="alert" className="mt-4 text-center text-sm text-danger">{pageError}</p> : null}
            <Button type="button" className="mt-6 w-full" disabled={otp.some((digit) => !digit) || verifying} onClick={() => void verify()}>
              {verifying ? "Verifying…" : "Verify email"}
            </Button>
            <div className="mt-5 text-center">
              {countdown > 0 ? (
                <p className="text-sm text-muted">Resend code in <span className="font-semibold tabular-nums text-fg">{formatCountdown(countdown)}</span></p>
              ) : (
                <Button variant="ghost" size="sm" disabled={resending || loadingStatus} onClick={() => void resend()}>
                  {resending ? "Sending new code…" : "Resend verification code"}
                </Button>
              )}
            </div>
            <p className="mt-4 text-center text-xs leading-5 text-muted">Check your spam folder if the email does not arrive. Never share your verification code with anyone.</p>
          </>
        ) : (
          <div className="mt-6 grid gap-3">
            <p role="alert" className="text-center text-sm text-danger">The verification email address is missing. Please register or return to the login page.</p>
            <Link to="/register" search={{ returnTo }} className="text-center text-sm font-semibold text-accent hover:underline">Create an account</Link>
          </div>
        )}
      </GlassCard>
    </PageContainer>
  );
}
