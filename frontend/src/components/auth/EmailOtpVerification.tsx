import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import * as authService from "@/services/authService";
import { errorMessage, toApiError } from "@/utils/errorHandler";

function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  return `${minutes}:${(seconds % 60).toString().padStart(2, "0")}`;
}

export function EmailOtpVerification({
  email,
  onVerified,
  sendOnMount = false,
}: {
  email: string;
  onVerified: () => void | Promise<void>;
  sendOnMount?: boolean;
}) {
  const [otp, setOtp] = useState<string[]>(["", "", "", "", "", ""]);
  const [countdown, setCountdown] = useState(0);
  const [initialSendLoading, setInitialSendLoading] = useState(sendOnMount);
  const [codeReady, setCodeReady] = useState(!sendOnMount);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const onVerifiedRef = useRef(onVerified);
  onVerifiedRef.current = onVerified;

  useEffect(() => {
    if (!sendOnMount) return;
    let cancelled = false;
    setInitialSendLoading(true);
    setError(null);
    authService.resendVerificationOtp(email)
      .then((response) => {
        if (cancelled) return;
        setCodeReady(true);
        setCountdown(response.data.resendAfterSeconds);
        setOtp(["", "", "", "", "", ""]);
      })
      .catch((requestError: unknown) => {
        if (cancelled) return;
        const message = errorMessage(requestError);
        setError(message);
        toast.error(message);
      })
      .finally(() => {
        if (!cancelled) setInitialSendLoading(false);
      });
    return () => { cancelled = true; };
  }, [email, sendOnMount]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setInterval(() => setCountdown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [countdown]);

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
    if (event.key === "Backspace" && !otp[index] && index > 0) inputRefs.current[index - 1]?.focus();
    if (event.key === "ArrowLeft" && index > 0) inputRefs.current[index - 1]?.focus();
    if (event.key === "ArrowRight" && index < 5) inputRefs.current[index + 1]?.focus();
  };

  const resend = async () => {
    if (countdown > 0 || resending || initialSendLoading) return;
    setResending(true);
    setError(null);
    try {
      const response = await authService.resendVerificationOtp(email);
      setCodeReady(true);
      setCountdown(response.data.resendAfterSeconds);
      setOtp(["", "", "", "", "", ""]);
      inputRefs.current[0]?.focus();
      toast.success("A verification code has been requested. Check your email.");
    } catch (requestError) {
      const apiError = toApiError(requestError);
      const retryAfter = Number(apiError.fieldErrors?.retryAfterSeconds);
      if (Number.isFinite(retryAfter) && retryAfter > 0) setCountdown(retryAfter);
      const message = errorMessage(requestError);
      setError(message);
      toast.error(message);
    } finally {
      setResending(false);
    }
  };

  const verify = async () => {
    if (otp.some((digit) => !digit) || verifying) return;
    setVerifying(true);
    setError(null);
    try {
      await authService.verifyEmail(email, otp.join(""));
      setVerified(true);
      toast.success("Email verified successfully.");
      await onVerifiedRef.current();
    } catch (requestError) {
      const message = errorMessage(requestError);
      setError(message);
      toast.error(message);
      setOtp(["", "", "", "", "", ""]);
      inputRefs.current[0]?.focus();
    } finally {
      setVerifying(false);
    }
  };

  if (!codeReady) {
    return (
      <div className="mt-5">
        {initialSendLoading ? (
          <p className="text-center text-sm text-muted">Sending a verification code to {email}…</p>
        ) : (
          <>
            {error ? <p role="alert" className="mb-3 text-center text-sm text-danger">{error}</p> : null}
            <Button type="button" className="w-full" disabled={resending} onClick={() => void resend()}>
              {resending ? "Sending verification code…" : "Send verification code"}
            </Button>
          </>
        )}
      </div>
    );
  }

  if (verified) {
    return <p className="mt-5 rounded-control border border-line bg-surface px-3 py-3 text-center text-sm text-muted">This email address is verified.</p>;
  }

  return (
    <div className="mt-5">
      <p role="status" className="mb-3 text-center text-xs text-muted">
        Enter the six-digit code sent to {email}. Check your spam folder if it does not arrive.
      </p>
      <div className="flex justify-center gap-2 sm:gap-3" aria-label="Six digit verification code">
        {Array.from({ length: 6 }, (_, index) => (
          <input
            key={index}
            ref={(element) => { inputRefs.current[index] = element; }}
            aria-label={`Verification digit ${index + 1}`}
            autoComplete={index === 0 ? "one-time-code" : "off"}
            autoFocus={index === 0}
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
      {error ? <p role="alert" className="mt-3 text-center text-sm text-danger">{error}</p> : null}
      <Button type="button" className="mt-5 w-full" disabled={otp.some((digit) => !digit) || verifying} onClick={() => void verify()}>
        {verifying ? "Verifying…" : "Verify Email"}
      </Button>
      <div className="mt-4 text-center">
        {countdown > 0 ? (
          <p className="text-sm text-muted">Resend code in <span className="font-semibold tabular-nums text-fg">{formatCountdown(countdown)}</span></p>
        ) : (
          <Button variant="ghost" size="sm" disabled={resending} onClick={() => void resend()}>
            {resending ? "Sending new code…" : "Resend verification code"}
          </Button>
        )}
      </div>
    </div>
  );
}
