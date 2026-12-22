import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, ArrowRight, CalendarDays, Camera, Eye, EyeOff, Loader2, LockKeyhole, Mail, Phone, UserRound } from "lucide-react";
import { toast } from "sonner";
import { AuthPageShell } from "@/components/auth/AuthPageShell";
import { AuthInput, authSubmitClass } from "@/components/auth/AuthField";
import { USE_MOCK_API } from "@/config/env";
import * as authService from "@/services/authService";
import { registrationFormSchema, type RegistrationFormValues } from "@/schemas/auth.schema";
import { errorMessage, toApiError } from "@/utils/errorHandler";
import { Route } from "@/routes/register";
import { safeReturnPath } from "@/utils/predictionRules";

const eyeButton =
  "mr-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-muted transition hover:bg-accent/10 hover:text-fg";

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
    defaultValues: { name: "", email: "", mobile: "", dateOfBirth: "", password: "", confirmPassword: "" },
  });
  const selectedPhoto = form.watch("profilePhoto");
  const errors = form.formState.errors;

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
      payload.append("dateOfBirth", values.dateOfBirth);
      payload.append("password", values.password);
      payload.append("confirmPassword", values.confirmPassword);
      payload.append("profilePhoto", values.profilePhoto);

      const response = await authService.register(payload);
      toast.success("Registration details saved. Check your email for the verification code.");
      await navigate({ to: "/verify-email", search: { email: response.data.email, returnTo } });
    } catch (error) {
      const apiError = toApiError(error);
      const fieldErrors = apiError.fieldErrors ?? {};
      for (const field of ["name", "email", "mobile", "dateOfBirth", "password", "confirmPassword", "profilePhoto"] as const) {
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
      mode="register"
      returnTo={returnTo}
      eyebrow="Create your account"
      title="Join CSL"
      description="One account for your profile and registered CSL member features."
    >
      {USE_MOCK_API ? (
        <p className="mb-4 rounded-xl border border-line bg-glass px-3 py-2 text-xs leading-5 text-muted backdrop-blur-md">
          Registration requires the live backend and is unavailable in preview mode.
        </p>
      ) : null}

      <form className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2" onSubmit={submit} noValidate>
        {/* Profile photo: same footprint as a field so it sits in the grid */}
        <div>
          <label htmlFor="registration-profile-photo" className="mb-1.5 flex items-center gap-1 text-[13px] font-semibold text-fg">
            Profile photo <span className="text-accent">*</span>
          </label>
          <label
            htmlFor="registration-profile-photo"
            className={`group flex h-12 cursor-pointer items-center gap-2.5 rounded-xl border bg-glass px-1.5 backdrop-blur-md transition duration-200 focus-within:border-accent hover:bg-glass-strong ${
              errors.profilePhoto ? "border-danger/70" : "border-line hover:border-accent/50"
            }`}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-linear-to-br from-accent to-primary p-0.5">
              <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-surface">
                {photoPreview ? (
                  <img src={photoPreview} alt="Profile preview" className="h-full w-full object-cover" />
                ) : (
                  <Camera aria-hidden className="h-4 w-4 text-accent" />
                )}
              </span>
            </span>
            <span className="min-w-0 flex-1 truncate text-[15px] text-faint group-hover:text-fg">
              {selectedPhoto ? <span className="text-fg">{selectedPhoto.name}</span> : "Upload a photo"}
            </span>
            {selectedPhoto ? <span className="mr-2 shrink-0 text-xs font-semibold text-accent">Change</span> : null}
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
          {errors.profilePhoto?.message ? (
            <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs text-danger">
              <AlertCircle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
              {errors.profilePhoto.message}
            </p>
          ) : (
            <p className="mt-1.5 text-xs leading-4 text-muted">JPG, PNG, WEBP or AVIF, max 2 MB</p>
          )}
        </div>

        <AuthInput
          label="Full name"
          required
          icon={UserRound}
          autoComplete="name"
          placeholder="Enter your full name"
          error={errors.name?.message}
          {...form.register("name")}
        />

        <AuthInput
          label="Email address"
          required
          icon={Mail}
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          error={errors.email?.message}
          {...form.register("email")}
        />

        <AuthInput
          label="Mobile number"
          required
          icon={Phone}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="98765 43210"
          hint="Indian number, with or without +91"
          error={errors.mobile?.message}
          {...form.register("mobile")}
        />

        <AuthInput
          label="Date of birth"
          required
          icon={CalendarDays}
          type="date"
          autoComplete="bday"
          error={errors.dateOfBirth?.message}
          {...form.register("dateOfBirth")}
        />

        <AuthInput
          label="Password"
          required
          icon={LockKeyhole}
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          placeholder="Create a strong password"
          hint="8+ characters with upper and lower case, a number and a special character"
          error={errors.password?.message}
          trailing={
            <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((v) => !v)} className={eyeButton}>
              {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          }
          {...form.register("password")}
        />

        <AuthInput
          label="Confirm password"
          required
          icon={LockKeyhole}
          type={showConfirmPassword ? "text" : "password"}
          autoComplete="new-password"
          placeholder="Re-enter your password"
          error={errors.confirmPassword?.message}
          trailing={
            <button type="button" aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"} onClick={() => setShowConfirmPassword((v) => !v)} className={eyeButton}>
              {showConfirmPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          }
          {...form.register("confirmPassword")}
        />

        <div className="mt-1.5 sm:col-span-2">
          <button type="submit" disabled={submitting || USE_MOCK_API} className={authSubmitClass}>
            <span className="relative inline-flex items-center gap-2">
              {submitting ? (
                <>
                  <Loader2 aria-hidden className="h-4 w-4 animate-spin" />
                  Creating account…
                </>
              ) : (
                <>
                  Create my account
                  <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </>
              )}
            </span>
          </button>
        </div>
      </form>
    </AuthPageShell>
  );
}