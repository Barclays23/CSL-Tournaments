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
  const form = useForm<UserProfileValues>({
    resolver: zodResolver(userProfileSchema),
    defaultValues: { name: "", mobile: "" },
  });

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) {
      void navigate({ to: "/login", replace: true });
      return;
    }
    form.reset({ name: user?.name ?? "", mobile: user?.mobile ?? "" });
    setProfilePhoto(user?.profilePic ?? null);
  }, [form, isAuthenticated, isLoading, navigate, user]);

  const submit = form.handleSubmit(async (values) => {
    setSaving(true);
    try {
      await updateMyProfile({ ...values, ...(profilePhoto ? { profilePic: profilePhoto } : { profilePic: null }) });
      await loadCurrentUser();
      toast.success("Your profile has been updated.");
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.fieldErrors?.mobile) form.setError("mobile", { message: apiError.fieldErrors.mobile });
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
          <FormField label="Email address">
            <div className="flex flex-wrap items-center gap-2">
              <Input className="min-w-0 flex-1" value={user.email} readOnly disabled />
              {user.emailVerified !== false ? <Badge tone="accent">Verified</Badge> : <Badge tone="danger">Not verified</Badge>}
            </div>
            <span className="mt-1 block text-xs text-muted">Your email address is used as your account identity and cannot be changed here.</span>
          </FormField>
          <FormField label="Mobile number" required error={form.formState.errors.mobile?.message}>
            <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" disabled={USE_MOCK_API} {...form.register("mobile")} />
          </FormField>
          <Button type="submit" disabled={USE_MOCK_API || saving || (!form.formState.isDirty && profilePhoto === (user.profilePic ?? null))}>
            {saving ? "Saving changes…" : "Save profile"}
          </Button>
        </form>
        {user.emailVerified === false ? (
          <section className="mt-6 rounded-card border border-accent/30 bg-accent/5 p-4">
            <h2 className="font-semibold text-fg">Verify your email address</h2>
            <p className="mt-1 text-sm leading-5 text-muted">Your account email is not verified. Verify it here to submit or edit predictions.</p>
            <EmailOtpVerification email={user.email} onVerified={loadCurrentUser} />
          </section>
        ) : null}
        <p className="mt-5 text-center text-sm text-muted"><Link to="/" className="font-semibold text-accent hover:underline">Back to tournament home</Link></p>
      </GlassCard>
    </PageContainer>
  );
}
