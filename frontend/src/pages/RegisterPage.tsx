import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Camera, Eye, EyeOff, ImagePlus, Lock, Mail, Phone, User } from "lucide-react";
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

const STEPS = [
  { title: "Create your account", text: "Add your details and a profile photo." },
  { title: "Verify your email", text: "Enter the code we send to your inbox." },
  { title: "Start predicting", text: "Join the league and make your first pick." },
];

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
    <PageContainer className="max-w-5xl">
      <div className="relative isolate">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 -z-10 h-72 w-72 rounded-full bg-accent/20 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-16 left-0 -z-10 h-80 w-80 rounded-full bg-primary/30 blur-3xl" />

        <GlassCard className="grid overflow-hidden p-0 backdrop-blur-2xl lg:grid-cols-[0.8fr_1.2fr]">
          {/* Journey panel */}
          <aside className="pitch-stripes relative hidden flex-col justify-between overflow-hidden p-10 lg:flex">
            <div aria-hidden className="pitch-lines absolute inset-0" />
            <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-bg/80 via-bg/10 to-transparent" />
            <CslLogo variant="full" className="relative h-16 w-52" />
            <div className="relative">
              <h2 className="font-display text-4xl leading-tight text-white">Join the league</h2>
              <p className="mt-3 text-sm leading-6 text-white/80">Three quick steps and you're in the game.</p>
              <ol className="mt-8 grid gap-0">
                {STEPS.map((step, index) => (
                  <li key={step.title} className="relative flex gap-4 pb-6 last:pb-0">
                    {index < STEPS.length - 1 ? (
                      <span aria-hidden className="absolute left-[19px] top-10 h-[calc(100%-2.5rem)] w-px bg-white/25" />
                    ) : null}
                    <span
                      className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-sm font-bold ${
                        index === 0
                          ? "border-accent bg-accent text-accent-fg"
                          : "border-white/30 bg-white/10 text-white backdrop-blur-md"
                      }`}
                    >
                      {index + 1}
                    </span>
                    <span className="pt-1">
                      <span className="block text-sm font-bold text-white">{step.title}</span>
                      <span className="block text-xs leading-5 text-white/75">{step.text}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </aside>

          {/* Form panel */}
          <section className="bg-glass-strong/60 p-6 sm:p-10">
            <CslLogo variant="full" className="mx-auto mb-6 h-16 w-52 max-w-full lg:hidden" />
            <h1 className="font-display text-4xl text-fg sm:text-5xl">Create your account</h1>
            <p className="mt-2 text-sm leading-6 text-muted">Enter your details, then verify your email to activate your CSL account.</p>

            {USE_MOCK_API ? (
              <p className="mt-4 rounded-control border border-line bg-surface/70 px-3 py-2 text-sm text-muted">
                Registration requires the live backend and is unavailable in preview mode.
              </p>
            ) : null}

            <form className="mt-8 grid gap-5 sm:grid-cols-2" onSubmit={submit} noValidate>
              {/* Profile photo */}
              <div className="sm:col-span-2">
                <div className="flex items-center gap-5 rounded-card border border-line bg-glass p-4 backdrop-blur-md">
                  <label
                    htmlFor="registration-profile-photo"
                    className="group relative flex h-24 w-24 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-accent/60 bg-surface transition hover:border-accent"
                  >
                    {photoPreview ? (
                      <img src={photoPreview} alt="Profile preview" className="h-full w-full object-cover" />
                    ) : (
                      <ImagePlus className="h-8 w-8 text-muted" />
                    )}
                    <span className="absolute inset-0 flex items-center justify-center bg-bg/60 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
                      <Camera className="h-6 w-6 text-fg" />
                    </span>
                  </label>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-fg">
                      Profile photo <span className="text-accent">*</span>
                    </p>
                    <label
                      htmlFor="registration-profile-photo"
                      className="mt-2 inline-flex min-h-10 cursor-pointer items-center rounded-full border border-line bg-surface px-4 text-sm font-semibold text-fg transition hover:border-accent"
                    >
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
                    <p className="mt-2 break-all text-xs text-muted">{selectedPhoto?.name ?? "JPG, PNG, WEBP or AVIF, up to 2 MB"}</p>
                  </div>
                </div>
                {form.formState.errors.profilePhoto?.message ? (
                  <p role="alert" className="mt-1.5 text-sm text-danger">{form.formState.errors.profilePhoto.message}</p>
                ) : null}
              </div>

              <div className="sm:col-span-2">
                <FormField label="Full name" required error={form.formState.errors.name?.message}>
                  <div className="relative">
                    <User aria-hidden className={iconClass} />
                    <Input autoComplete="name" placeholder="Enter your full name" className="pl-12" {...form.register("name")} />
                  </div>
                </FormField>
              </div>

              <FormField label="Email address" required error={form.formState.errors.email?.message}>
                <div className="relative">
                  <Mail aria-hidden className={iconClass} />
                  <Input type="email" autoComplete="email" placeholder="you@example.com" className="pl-12" {...form.register("email")} />
                </div>
              </FormField>

              <FormField label="Mobile number" required error={form.formState.errors.mobile?.message} hint="Indian number, with or without +91">
                <div className="relative">
                  <Phone aria-hidden className={iconClass} />
                  <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" className="pl-12" {...form.register("mobile")} />
                </div>
              </FormField>

              <FormField label="Password" required error={form.formState.errors.password?.message} hint="8+ characters with upper and lower case and a number">
                <div className="relative">
                  <Lock aria-hidden className={iconClass} />
                  <Input
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Create a strong password"
                    className="pl-12 pr-12"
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
                  <Lock aria-hidden className={iconClass} />
                  <Input
                    type={showConfirmPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Re-enter your password"
                    className="pl-12 pr-12"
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
                <Button type="submit" className="group w-full shadow-glass" disabled={submitting || USE_MOCK_API}>
                  <span className="inline-flex items-center justify-center gap-2">
                    {submitting ? "Creating account…" : "Create account"}
                    {submitting ? null : <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />}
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
          </section>
        </GlassCard>
      </div>
    </PageContainer>
  );
}