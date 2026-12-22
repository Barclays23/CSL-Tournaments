import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Badge } from "@/components/ui/Badge";
import { EmailOtpVerification } from "@/components/auth/EmailOtpVerification";
import { FormField } from "@/components/forms/FormField";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { Input } from "@/components/ui/Input";
import { ImageUploader } from "@/components/ui/ImageUploader";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { useAuth } from "@/contexts/AuthContext";
import { USE_MOCK_API } from "@/config/env";
import { userProfileSchema, type UserProfileValues } from "@/schemas/user.schema";
import { updateMyProfile } from "@/services/userService";
import type { Asset } from "@/types/api.types";
import { errorMessage, toApiError } from "@/utils/errorHandler";

export function ProfilePage() {
  const { user, isAuthenticated, isLoading, loadCurrentUser } = useAuth();
  const navigate = useNavigate();
  const [profilePhoto, setProfilePhoto] = useState<Asset | null>(null);
  const [saving, setSaving] = useState(false);
  const [showEmailOtp, setShowEmailOtp] = useState(false);
  const form = useForm<UserProfileValues>({
    resolver: zodResolver(userProfileSchema),
    defaultValues: { name: "", email: "", mobile: "", dateOfBirth: "" },
  });

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) {
      void navigate({ to: "/login", replace: true });
      return;
    }
    form.reset({
      name: user?.name ?? "",
      email: user?.email ?? "",
      mobile: user?.mobile ?? "",
      dateOfBirth: user?.dateOfBirth ?? "",
    });
    setProfilePhoto(user?.profilePic ?? null);
    setShowEmailOtp(false);
  }, [form, isAuthenticated, isLoading, navigate, user]);

  const submit = form.handleSubmit(async (values) => {
    const emailVerified = user?.emailVerified === true;
    const currentEmail = user?.email ?? "";
    const emailChanged = !emailVerified && values.email.trim().toLowerCase() !== currentEmail.toLowerCase();
    setSaving(true);
    try {
      await updateMyProfile({
        ...values,
        email: emailVerified ? currentEmail : values.email,
        ...(profilePhoto ? { profilePic: profilePhoto } : { profilePic: null }),
      });
      await loadCurrentUser();
      if (emailChanged) {
        toast.success("Your email address has been updated. Verify the new address to restore prediction access.");
      } else {
        toast.success("Your profile has been updated.");
      }
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.fieldErrors?.email) form.setError("email", { message: apiError.fieldErrors.email });
      if (apiError.fieldErrors?.mobile) form.setError("mobile", { message: apiError.fieldErrors.mobile });
      if (apiError.fieldErrors?.dateOfBirth) form.setError("dateOfBirth", { message: apiError.fieldErrors.dateOfBirth });
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  });

  if (isLoading || !user) {
    return <PageContainer><LoadingSpinner label="Loading your profile" /></PageContainer>;
  }

  return (
    <PageContainer className="max-w-2xl">
      <GlassCard className="p-5 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">Account settings</p>
        <h1 className="mt-2 font-display text-4xl text-fg sm:text-5xl">Your profile</h1>
        <p className="mt-2 text-sm text-muted">Keep your personal details and profile photo up to date.</p>
        <form className="mt-6 grid gap-4" onSubmit={submit}>
          {USE_MOCK_API ? (
            <p className="rounded-control border border-line bg-surface px-3 py-2 text-sm text-muted">
              Profile changes require the live backend and are unavailable in preview mode.
            </p>
          ) : (
            <ImageUploader label="Profile photo" purpose="user-profile" value={profilePhoto} onChange={setProfilePhoto} />
          )}
          <FormField label="Full name" required error={form.formState.errors.name?.message}>
            <Input autoComplete="name" placeholder="Your full name" disabled={USE_MOCK_API} {...form.register("name")} />
          </FormField>
          <FormField label="Email address" required error={form.formState.errors.email?.message}>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="email"
                autoComplete="email"
                className={`min-w-0 flex-1 ${user.emailVerified === true ? "opacity-80" : ""}`}
                placeholder="you@example.com"
                disabled={USE_MOCK_API}
                readOnly={user.emailVerified === true}
                {...form.register("email")}
              />
              {user.emailVerified === true ? <Badge tone="accent">Verified</Badge> : <Badge tone="danger">Not verified</Badge>}
            </div>
            <span className="mt-1 block text-xs text-muted">
              {user.emailVerified === true
                ? "Your email address is verified and cannot be changed."
                : "You can change this email address. Any new address must be verified before you can submit or edit predictions."}
            </span>
          </FormField>
          <FormField label="Date of birth" required error={form.formState.errors.dateOfBirth?.message}>
            <Input type="date" autoComplete="bday" disabled={USE_MOCK_API} {...form.register("dateOfBirth")} />
            <span className="mt-1 block text-xs text-muted">You must be at least 13 years old. Your date of birth is kept in your account profile.</span>
          </FormField>
          <FormField label="Mobile number" required error={form.formState.errors.mobile?.message}>
            <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" disabled={USE_MOCK_API} {...form.register("mobile")} />
          </FormField>
          <Button type="submit" disabled={USE_MOCK_API || saving || (!form.formState.isDirty && profilePhoto === (user.profilePic ?? null))}>
            {saving ? "Saving changes…" : "Save profile"}
          </Button>
        </form>
        {user.emailVerified !== true ? (
          <section className="mt-6 rounded-card border border-accent/30 bg-accent/5 p-4">
            <h2 className="font-semibold text-fg">Verify your email address</h2>
            <p className="mt-1 text-sm leading-5 text-muted">Verify this address to submit or edit predictions.</p>
            {showEmailOtp ? (
              <>
                <EmailOtpVerification email={user.email} onVerified={loadCurrentUser} sendOnMount />
                <div className="mt-2 text-center">
                  <Button type="button" size="sm" variant="surface" onClick={() => setShowEmailOtp(false)}>
                    Cancel Verification
                  </Button>
                </div>
              </>
            ) : (
              <Button type="button" className="mt-4 w-full" onClick={() => setShowEmailOtp(true)}>
                Verify email
              </Button>
            )}
          </section>
        ) : null}
        <p className="mt-5 text-center text-sm text-muted"><Link to="/" className="font-semibold text-accent hover:underline">Back to tournament home</Link></p>
      </GlassCard>
    </PageContainer>
  );
}
