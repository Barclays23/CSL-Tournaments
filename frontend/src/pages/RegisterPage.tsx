import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, ImagePlus } from "lucide-react";
import { toast } from "sonner";
import { CslLogo } from "@/components/brand/CslLogo";
import { FormField } from "@/components/forms/FormField";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { Input } from "@/components/ui/Input";
import { USE_MOCK_API } from "@/config/env";
import * as authService from "@/services/authService";
import { registrationFormSchema, type RegistrationFormValues } from "@/schemas/auth.schema";
import { errorMessage, toApiError } from "@/utils/errorHandler";
import { Route } from "@/routes/register";
import { safeReturnPath } from "@/utils/predictionRules";

export function RegisterPage() {
  const navigate = useNavigate();
  const { returnTo: requestedReturnTo } = Route.useSearch();
  const returnTo = safeReturnPath(requestedReturnTo);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  const form = useForm<RegistrationFormValues>({
    resolver: zodResolver(registrationFormSchema),
    defaultValues: { name: "", email: "", mobile: "", password: "", confirmPassword: "" },
  });
  const selectedPhoto = form.watch("profilePhoto");

  useEffect(() => {
    if (!selectedPhoto) {
      setPhotoPreview(null);
      return;
    }
    const previewUrl = URL.createObjectURL(selectedPhoto);
    setPhotoPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [selectedPhoto]);

  const submit = form.handleSubmit(async (values) => {
    setSubmitting(true);
    try {
      const payload = new FormData();
      payload.append("name", values.name);
      payload.append("email", values.email);
      payload.append("mobile", values.mobile);
      payload.append("password", values.password);
      payload.append("confirmPassword", values.confirmPassword);
      payload.append("profilePhoto", values.profilePhoto);

      const response = await authService.register(payload);
      toast.success("Registration details saved. Check your email for the verification code.");
      await navigate({ to: "/verify-email", search: { email: response.data.email, returnTo } });
    } catch (error) {
      const apiError = toApiError(error);
      const fieldErrors = apiError.fieldErrors ?? {};
      for (const field of ["name", "email", "mobile", "password", "confirmPassword", "profilePhoto"] as const) {
        const message = fieldErrors[field];
        if (message) form.setError(field, { type: "server", message });
      }
      toast.error(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <PageContainer className="max-w-2xl">
      <GlassCard className="p-5 sm:p-8">
        <CslLogo variant="full" className="mx-auto mb-6 h-16 w-56 max-w-full" />
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">Join the community</p>
        <h1 className="mt-2 font-display text-4xl text-fg sm:text-5xl">Create your account</h1>
        <p className="mt-2 text-sm leading-6 text-muted">Enter your details and verify your email address to activate your CSL account.</p>
        {USE_MOCK_API ? (
          <p className="mt-4 rounded-control border border-line bg-surface px-3 py-2 text-sm text-muted">
            Registration requires the live backend and is unavailable in preview mode.
          </p>
        ) : null}

        <form className="mt-6 grid gap-4 sm:grid-cols-2" onSubmit={submit}>
          <div className="sm:col-span-2">
            <div>
              <span className="mb-1.5 block text-sm font-medium text-fg">
                Profile photo <span className="text-accent">*</span>
              </span>
              <div className="flex flex-wrap items-center gap-4 rounded-control border border-line bg-glass-strong p-3">
                <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-surface">
                  {photoPreview ? (
                    <img src={photoPreview} alt="Profile preview" className="h-full w-full object-cover" />
                  ) : (
                    <ImagePlus className="h-7 w-7 text-muted" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <label htmlFor="registration-profile-photo" className="inline-flex min-h-10 cursor-pointer items-center rounded-full border border-line bg-surface px-4 text-sm font-semibold text-fg hover:border-accent">
                    {selectedPhoto ? "Choose another photo" : "Choose photo"}
                  </label>
                  <input
                    id="registration-profile-photo"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    className="sr-only"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      form.setValue("profilePhoto", file as File, { shouldDirty: true, shouldValidate: true });
                    }}
                  />
                  <p className="mt-2 break-all text-xs text-muted">{selectedPhoto?.name ?? "JPG, PNG, WEBP or AVIF · Maximum 2 MB"}</p>
                </div>
              </div>
              {form.formState.errors.profilePhoto?.message ? (
                <p role="alert" className="mt-1 text-sm text-danger">{form.formState.errors.profilePhoto.message}</p>
              ) : null}
            </div>
          </div>

          <FormField label="Full name" required error={form.formState.errors.name?.message}>
            <Input autoComplete="name" placeholder="Enter your full name" {...form.register("name")} />
          </FormField>
          <FormField label="Email address" required error={form.formState.errors.email?.message}>
            <Input type="email" autoComplete="email" placeholder="you@example.com" {...form.register("email")} />
          </FormField>
          <FormField label="Mobile number" required error={form.formState.errors.mobile?.message} hint="Indian mobile number with or without +91">
            <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" {...form.register("mobile")} />
          </FormField>
          <div className="sm:col-span-2">
            <FormField label="Password" required error={form.formState.errors.password?.message} hint="At least 8 characters, with uppercase, lowercase and a number">
              <div className="relative">
                <Input
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Create a strong password"
                  className="pr-12"
                  {...form.register("password")}
                />
                <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((value) => !value)} className="absolute inset-y-0 right-3 inline-flex items-center text-muted hover:text-fg">
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </FormField>
          </div>
          <div className="sm:col-span-2">
            <FormField label="Confirm password" required error={form.formState.errors.confirmPassword?.message}>
              <div className="relative">
                <Input
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  className="pr-12"
                  {...form.register("confirmPassword")}
                />
                <button type="button" aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"} onClick={() => setShowConfirmPassword((value) => !value)} className="absolute inset-y-0 right-3 inline-flex items-center text-muted hover:text-fg">
                  {showConfirmPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </FormField>
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" className="w-full" disabled={submitting || USE_MOCK_API}>
              {submitting ? "Creating account…" : "Create account"}
            </Button>
          </div>
        </form>

        <p className="mt-6 text-center text-sm text-muted">
          Already have an account? <Link to="/login" search={{ returnTo }} className="font-semibold text-accent hover:underline">Sign in</Link>
        </p>
      </GlassCard>
    </PageContainer>
  );
}
