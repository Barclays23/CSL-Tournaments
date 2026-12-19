import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Camera, Eye, EyeOff, ImagePlus, LockKeyhole, Mail, Phone, UserRound } from "lucide-react";
import { toast } from "sonner";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { FormField } from "@/components/forms/FormField";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { USE_MOCK_API } from "@/config/env";
import * as authService from "@/services/authService";
import { registrationFormSchema, type RegistrationFormValues } from "@/schemas/auth.schema";
import { errorMessage, toApiError } from "@/utils/errorHandler";
import { Route } from "@/routes/register";
import { safeReturnPath } from "@/utils/predictionRules";

const iconClass = "pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-faint";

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
    <AuthPageShell
      eyebrow="Create your account"
      title="Join the CSL community"
      description="Create one account for your profile and the experiences available to registered CSL members."
    >
      {USE_MOCK_API ? (
        <p className="mb-6 rounded-2xl border border-line bg-surface px-4 py-3 text-sm leading-6 text-muted">
          Registration requires the live backend and is unavailable in preview mode.
        </p>
      ) : null}

      <form className="grid gap-5 sm:grid-cols-2" onSubmit={submit} noValidate>
        <div className="sm:col-span-2">
          <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface p-4 sm:flex-nowrap">
            <label
              htmlFor="registration-profile-photo"
              className="group relative flex h-20 w-20 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-2xl border border-dashed border-accent/70 bg-glass transition hover:border-accent sm:h-24 sm:w-24"
            >
              {photoPreview ? (
                <img src={photoPreview} alt="Profile preview" className="h-full w-full object-cover" />
              ) : (
                <ImagePlus aria-hidden className="h-8 w-8 text-muted" />
              )}
              <span className="absolute inset-0 flex items-center justify-center bg-bg/60 opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
                <Camera aria-hidden className="h-6 w-6 text-fg" />
              </span>
            </label>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-fg">
                Profile photo <span className="text-accent">*</span>
              </p>
              <label
                htmlFor="registration-profile-photo"
                className="mt-2 inline-flex min-h-10 cursor-pointer items-center rounded-full border border-line bg-glass px-4 text-sm font-semibold text-fg transition hover:border-accent"
              >
                {selectedPhoto ? "Choose another photo" : "Upload a photo"}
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
            <p role="alert" className="mt-1.5 text-sm text-danger">{form.formState.errors.profilePhoto.message}</p>
          ) : null}
        </div>

        <div className="sm:col-span-2">
          <FormField label="Full name" required error={form.formState.errors.name?.message}>
            <div className="relative">
              <UserRound aria-hidden className={iconClass} />
              <Input autoComplete="name" placeholder="Enter your full name" className="h-12 rounded-xl pl-12" {...form.register("name")} />
            </div>
          </FormField>
        </div>

        <FormField label="Email address" required error={form.formState.errors.email?.message}>
          <div className="relative">
            <Mail aria-hidden className={iconClass} />
            <Input type="email" autoComplete="email" placeholder="you@example.com" className="h-12 rounded-xl pl-12" {...form.register("email")} />
          </div>
        </FormField>

        <FormField label="Mobile number" required error={form.formState.errors.mobile?.message} hint="Indian number, with or without +91">
          <div className="relative">
            <Phone aria-hidden className={iconClass} />
            <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" className="h-12 rounded-xl pl-12" {...form.register("mobile")} />
          </div>
        </FormField>

        <FormField label="Password" required error={form.formState.errors.password?.message} hint="8+ characters with upper and lower case and a number">
          <div className="relative">
            <LockKeyhole aria-hidden className={iconClass} />
            <Input
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Create a strong password"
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

        <FormField label="Confirm password" required error={form.formState.errors.confirmPassword?.message}>
          <div className="relative">
            <LockKeyhole aria-hidden className={iconClass} />
            <Input
              type={showConfirmPassword ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Re-enter your password"
              className="h-12 rounded-xl pl-12 pr-12"
              {...form.register("confirmPassword")}
            />
            <button
              type="button"
              aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
              onClick={() => setShowConfirmPassword((value) => !value)}
              className="absolute inset-y-0 right-2 inline-flex w-10 items-center justify-center rounded-full text-muted transition hover:text-fg"
            >
              {showConfirmPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          </div>
        </FormField>

        <div className="sm:col-span-2">
          <Button type="submit" className="group h-12 w-full rounded-xl shadow-glass" disabled={submitting || USE_MOCK_API}>
            <span className="inline-flex items-center justify-center gap-2">
              {submitting ? "Creating account…" : "Create my account"}
              {submitting ? null : <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
            </span>
          </Button>
        </div>
      </form>

      <p className="mt-8 border-t border-line pt-6 text-center text-sm text-muted">
        Already have an account?{" "}
        <Link to="/login" search={{ returnTo }} className="font-semibold text-accent hover:underline">
          Sign in
        </Link>
      </p>
    </AuthPageShell>
  );
}
