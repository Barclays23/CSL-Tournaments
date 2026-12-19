import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";
import { CslLogo } from "@/components/brand/CslLogo";
import { FormField } from "@/components/forms/FormField";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { Input } from "@/components/ui/Input";
import { completeInitialPasswordSetup } from "@/services/authService";
import { initialPasswordSetupSchema, type InitialPasswordSetupValues } from "@/schemas/auth.schema";
import { errorMessage } from "@/utils/errorHandler";
import { Route } from "@/routes/set-password";

export function SetPasswordPage() {
  const { token } = Route.useSearch();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [pageError, setPageError] = useState("");
  const form = useForm<InitialPasswordSetupValues>({
    resolver: zodResolver(initialPasswordSetupSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const submit = form.handleSubmit(async (values) => {
    if (!token) {
      setPageError("This password setup link is invalid or incomplete. Contact a CSL administrator.");
      return;
    }
    setSaving(true);
    setPageError("");
    try {
      await completeInitialPasswordSetup(token, values.password);
      toast.success("Your password has been set. You can now sign in.");
      await navigate({ to: "/login" });
    } catch (error) {
      const message = errorMessage(error);
      setPageError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  });

  return (
    <PageContainer className="max-w-lg">
      <GlassCard className="p-5 sm:p-8">
        <CslLogo variant="full" className="mx-auto mb-6 h-16 w-56 max-w-full" />
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-accent/15 text-accent">
          <KeyRound className="h-7 w-7" />
        </div>
        <p className="mt-5 text-center text-xs font-semibold uppercase tracking-[0.18em] text-accent">Account setup</p>
        <h1 className="mt-2 text-center font-display text-4xl text-fg">Create your password</h1>
        <p className="mt-3 text-center text-sm leading-6 text-muted">Choose a password for your CSL account. This secure setup link can only be used once and expires after 24 hours.</p>
        {token ? (
          <form className="mt-6 grid gap-4" onSubmit={submit}>
            <FormField label="New password" required error={form.formState.errors.password?.message}>
              <Input type="password" autoComplete="new-password" {...form.register("password")} />
            </FormField>
            <FormField label="Confirm password" required error={form.formState.errors.confirmPassword?.message}>
              <Input type="password" autoComplete="new-password" {...form.register("confirmPassword")} />
            </FormField>
            {pageError ? <p role="alert" className="text-sm text-danger">{pageError}</p> : null}
            <Button type="submit" disabled={saving}>{saving ? "Saving password…" : "Set password"}</Button>
          </form>
        ) : (
          <p role="alert" className="mt-6 text-center text-sm text-danger">This password setup link is missing its token. Contact a CSL administrator for a new link.</p>
        )}
        <p className="mt-5 text-center text-sm text-muted"><Link to="/login" className="font-semibold text-accent hover:underline">Back to sign in</Link></p>
      </GlassCard>
    </PageContainer>
  );
}
