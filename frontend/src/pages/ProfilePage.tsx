import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useForm, useWatch, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  ArrowUpRight,
  BadgeCheck,
  Calendar,
  Camera,
  Lock,
  Mail,
  Pencil,
  Phone,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { EmailOtpVerification } from "@/components/auth/EmailOtpVerification";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ImageUploader } from "@/components/ui/ImageUploader";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { useAuth } from "@/contexts/AuthContext";
import { USE_MOCK_API } from "@/config/env";
import { userProfileSchema, type UserProfileValues } from "@/schemas/user.schema";
import { updateMyProfile } from "@/services/userService";
import type { Asset } from "@/types/api.types";
import { errorMessage, toApiError } from "@/utils/errorHandler";

type EditableField = keyof UserProfileValues;
type EditingFieldMap = Record<EditableField, boolean>;
type SectionTone = "accent" | "primary" | "gold";
type RowTone = "accent" | "info" | "primary" | "success" | "gold";

interface SectionToneStyle {
  readonly card: string;
  readonly topLine: string;
  readonly glow: string;
  readonly header: string;
  readonly icon: string;
  readonly kicker: string;
  readonly divider: string;
}

interface RowToneStyle {
  readonly icon: string;
  readonly hoverRow: string;
  readonly hoverPencil: string;
  readonly metaPill: string;
  readonly editSurface: string;
  readonly editIcon: string;
  readonly editLabel: string;
}

interface ProfileCompletion {
  readonly completed: number;
  readonly total: number;
  readonly percent: number;
}

interface ProfileSectionCardProps {
  readonly tone: SectionTone;
  readonly icon: ReactNode;
  readonly kicker: string;
  readonly title: string;
  readonly aside?: ReactNode;
  readonly children: ReactNode;
}

interface DetailRowProps {
  readonly tone: RowTone;
  readonly icon: ReactNode;
  readonly label: string;
  readonly value: string;
  readonly placeholder: string;
  readonly meta?: string;
  readonly badge?: ReactNode;
  readonly editable: boolean;
  readonly onEdit: () => void;
}

interface EditableFieldRowProps {
  readonly id: string;
  readonly tone: RowTone;
  readonly icon: ReactNode;
  readonly label: string;
  readonly required?: boolean;
  readonly badge?: ReactNode;
  readonly error?: string;
  readonly hint?: string;
  readonly children: ReactNode;
}

interface ProfileHeaderProps {
  readonly name: string;
  readonly email: string;
  readonly photo: Asset | null;
  readonly emailVerified: boolean;
  readonly completion: ProfileCompletion;
  readonly canEdit: boolean;
  readonly allFieldsEditing: boolean;
  readonly onEditAll: () => void;
  readonly onPickPhoto: () => void;
}

interface VerificationStripProps {
  readonly email: string;
  readonly showOtp: boolean;
  readonly hasUnsavedEmailEdit: boolean;
  readonly onOpenOtp: () => void;
  readonly onCloseOtp: () => void;
  readonly onVerified: () => void | Promise<void>;
}

interface ProfileActionBarProps {
  readonly hasChanges: boolean;
  readonly photoChanged: boolean;
  readonly saving: boolean;
  readonly onCancel: () => void;
}

const INITIAL_EDITING_FIELDS: EditingFieldMap = {
  name: false,
  dateOfBirth: false,
  email: false,
  mobile: false,
};

const FIELD_INPUT_IDS: Record<EditableField, string> = {
  name: "profile-input-name",
  dateOfBirth: "profile-input-dob",
  email: "profile-input-email",
  mobile: "profile-input-mobile",
};

const SECTION_TONE_STYLES: Record<SectionTone, SectionToneStyle> = {
  accent: {
    card: "border-accent/30 bg-linear-to-br from-accent/8 via-glass-strong/92 to-bg-secondary/88",
    topLine: "from-transparent via-accent/80 to-info/60",
    glow: "bg-accent/18",
    header: "border-accent/20 bg-linear-to-r from-accent/14 via-surface/65 to-transparent",
    icon: "border-accent/40 bg-accent/15 text-accent",
    kicker: "text-accent",
    divider: "divide-accent/15",
  },
  primary: {
    card: "border-primary/40 bg-linear-to-br from-primary/14 via-glass-strong/92 to-bg-secondary/88",
    topLine: "from-transparent via-success/75 to-primary/70",
    glow: "bg-primary/28",
    header: "border-primary/25 bg-linear-to-r from-primary/22 via-surface/65 to-transparent",
    icon: "border-primary/45 bg-primary/22 text-success",
    kicker: "text-success",
    divider: "divide-primary/20",
  },
  gold: {
    card: "border-gold/40 bg-linear-to-br from-gold/12 via-glass-strong/92 to-bg-secondary/88",
    topLine: "from-transparent via-gold/85 to-danger/50",
    glow: "bg-gold/22",
    header: "border-gold/25 bg-linear-to-r from-gold/18 via-surface/65 to-transparent",
    icon: "border-gold/45 bg-gold/18 text-gold",
    kicker: "text-gold",
    divider: "divide-gold/18",
  },
};

const ROW_TONE_STYLES: Record<RowTone, RowToneStyle> = {
  accent: {
    icon: "border-accent/35 bg-accent/12 text-accent group-hover/row:border-accent/60 group-hover/row:bg-accent/18",
    hoverRow: "hover:bg-accent/6 focus-visible:bg-accent/8",
    hoverPencil: "group-hover/row:bg-accent/15 group-hover/row:text-accent",
    metaPill: "border-accent/35 bg-accent/12 text-accent",
    editSurface: "border-l-accent bg-accent/6",
    editIcon: "border-accent/45 bg-accent/16 text-accent",
    editLabel: "text-accent",
  },
  info: {
    icon: "border-info/35 bg-info/12 text-info group-hover/row:border-info/60 group-hover/row:bg-info/18",
    hoverRow: "hover:bg-info/6 focus-visible:bg-info/8",
    hoverPencil: "group-hover/row:bg-info/15 group-hover/row:text-info",
    metaPill: "border-info/35 bg-info/12 text-info",
    editSurface: "border-l-info bg-info/6",
    editIcon: "border-info/45 bg-info/16 text-info",
    editLabel: "text-info",
  },
  primary: {
    icon: "border-primary/45 bg-primary/18 text-success group-hover/row:border-success/55 group-hover/row:bg-primary/25",
    hoverRow: "hover:bg-primary/10 focus-visible:bg-primary/12",
    hoverPencil: "group-hover/row:bg-primary/25 group-hover/row:text-success",
    metaPill: "border-primary/40 bg-primary/18 text-success",
    editSurface: "border-l-primary bg-primary/10",
    editIcon: "border-primary/50 bg-primary/24 text-success",
    editLabel: "text-success",
  },
  success: {
    icon: "border-success/35 bg-success/12 text-success",
    hoverRow: "hover:bg-success/6 focus-visible:bg-success/8",
    hoverPencil: "group-hover/row:bg-success/15 group-hover/row:text-success",
    metaPill: "border-success/35 bg-success/12 text-success",
    editSurface: "border-l-success bg-success/6",
    editIcon: "border-success/45 bg-success/16 text-success",
    editLabel: "text-success",
  },
  gold: {
    icon: "border-gold/40 bg-gold/14 text-gold group-hover/row:border-gold/65 group-hover/row:bg-gold/22",
    hoverRow: "hover:bg-gold/8 focus-visible:bg-gold/10",
    hoverPencil: "group-hover/row:bg-gold/18 group-hover/row:text-gold",
    metaPill: "border-gold/40 bg-gold/14 text-gold",
    editSurface: "border-l-gold bg-gold/8",
    editIcon: "border-gold/45 bg-gold/18 text-gold",
    editLabel: "text-gold",
  },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function calculateAge(dateOfBirth?: string): number | null {
  if (!dateOfBirth) return null;
  const parsed = new Date(`${dateOfBirth}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - parsed.getFullYear();
  const monthDiff = today.getMonth() - parsed.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < parsed.getDate())) {
    age -= 1;
  }
  return age >= 0 && age <= 120 ? age : null;
}

function formatReadableDate(dateOfBirth?: string): string | null {
  if (!dateOfBirth) return null;
  const parsed = new Date(`${dateOfBirth}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

function calculateCompletion(
  values: Partial<UserProfileValues>,
  photo: Asset | null,
): ProfileCompletion {
  const checks = [
    Boolean(values.name?.trim()),
    Boolean(values.email?.trim()),
    Boolean(values.mobile?.trim()),
    Boolean(values.dateOfBirth?.trim()),
    Boolean(photo?.url),
  ];
  const completed = checks.filter(Boolean).length;
  const total = checks.length;
  return {
    completed,
    total,
    percent: Math.round((completed / total) * 100),
  };
}

function ProfileSectionCard({
  tone,
  icon,
  kicker,
  title,
  aside,
  children,
}: ProfileSectionCardProps) {
  const style = SECTION_TONE_STYLES[tone];

  return (
    <section
      className={`relative overflow-hidden rounded-3xl border shadow-glass backdrop-blur-xl ${style.card}`}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-linear-to-r ${style.topLine}`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -top-14 -right-14 h-36 w-36 rounded-full opacity-55 blur-3xl ${style.glow}`}
      />

      <header
        className={`relative flex items-center justify-between gap-3 border-b px-5 py-4 sm:px-6 ${style.header}`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border shadow-xs ${style.icon}`}
          >
            {icon}
          </span>
          <div className="min-w-0">
            <p className={`text-[10px] font-extrabold uppercase tracking-[0.18em] ${style.kicker}`}>
              {kicker}
            </p>
            <h2 className="truncate font-display text-lg leading-tight tracking-wide text-fg">
              {title}
            </h2>
          </div>
        </div>

        {aside ? <div className="shrink-0">{aside}</div> : null}
      </header>

      <div className={`relative divide-y ${style.divider}`}>{children}</div>
    </section>
  );
}

function DetailRow({
  tone,
  icon,
  label,
  value,
  placeholder,
  meta,
  badge,
  editable,
  onEdit,
}: DetailRowProps) {
  const style = ROW_TONE_STYLES[tone];
  const isEmpty = value.trim().length === 0;

  const content = (
    <div className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-3.5">
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border transition-colors ${style.icon}`}
        >
          {icon}
        </span>

        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
            {label}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            <span
              className={`truncate text-sm font-semibold sm:text-base ${
                isEmpty ? "text-accent" : "text-fg"
              }`}
            >
              {isEmpty ? placeholder : value}
            </span>
            {meta ? (
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-bold tabular ${style.metaPill}`}
              >
                {meta}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        {badge}
        {editable ? (
          <span
            className={`flex h-8 w-8 items-center justify-center rounded-xl text-faint transition-all ${style.hoverPencil}`}
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        ) : null}
      </div>
    </div>
  );

  if (!editable) {
    return <div className="transition-colors">{content}</div>;
  }

  return (
    <button
      type="button"
      onClick={onEdit}
      className={`group/row block w-full text-left transition-colors focus-visible:outline-none ${style.hoverRow}`}
    >
      {content}
    </button>
  );
}

function EditableFieldRow({
  id,
  tone,
  icon,
  label,
  required = false,
  badge,
  error,
  hint,
  children,
}: EditableFieldRowProps) {
  const style = ROW_TONE_STYLES[tone];
  const hasError = Boolean(error);

  return (
    <div
      className={`border-l-4 px-5 py-4 transition-colors sm:px-6 ${
        hasError ? "border-l-danger bg-danger/6" : style.editSurface
      }`}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
              hasError
                ? "border-danger/45 bg-danger/15 text-danger"
                : style.editIcon
            }`}
          >
            {icon}
          </span>
          <label
            htmlFor={id}
            className={`truncate text-[11px] font-extrabold uppercase tracking-wider ${
              hasError ? "text-danger" : style.editLabel
            }`}
          >
            {label}
            {required ? <span className="ml-1 text-fg">*</span> : null}
          </label>
        </div>

        {badge ? <div className="shrink-0">{badge}</div> : null}
      </div>

      {children}

      {error ? (
        <p role="alert" className="mt-2 text-xs font-semibold text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-2 text-[11px] leading-relaxed text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

function ProfileHeader({
  name,
  email,
  photo,
  emailVerified,
  completion,
  canEdit,
  allFieldsEditing,
  onEditAll,
  onPickPhoto,
}: ProfileHeaderProps) {
  return (
    <section className="relative overflow-hidden rounded-4xl border border-line bg-glass-strong/95 shadow-glass backdrop-blur-2xl">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-linear-to-r from-primary/50 via-accent/60 to-info/50 opacity-70"
      />
      <div
        aria-hidden="true"
        className="pitch-lines pointer-events-none absolute inset-0 opacity-25"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-16 h-72 w-72 rounded-full bg-primary/25 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-0 h-72 w-72 rounded-full bg-accent/18 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 left-1/2 h-56 w-80 -translate-x-1/2 rounded-full bg-info/12 blur-3xl"
      />

      {/* Identity Spotlight */}
      <div className="relative flex flex-col gap-6 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div className="flex min-w-0 flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
          {/* Interactive Avatar */}
          <div className="relative shrink-0">
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute -inset-2 rounded-4xl opacity-60 blur-xl ${
                emailVerified ? "bg-accent/30" : "bg-gold/30"
              }`}
            />
            <div className="relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-[1.75rem] border-2 border-line/80 bg-linear-to-b from-surface to-bg-secondary shadow-xl ring-4 ring-bg/40 sm:h-28 sm:w-28">
              {photo?.url ? (
                <img
                  src={photo.url}
                  alt={name ? `${name} profile photo` : "Profile photo"}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="font-display text-3xl tracking-wider text-accent sm:text-4xl">
                  {getInitials(name)}
                </span>
              )}
            </div>

            {canEdit ? (
              <button
                type="button"
                aria-label="Change profile photo"
                title="Change profile photo"
                onClick={onPickPhoto}
                className="absolute -right-1.5 -bottom-1.5 flex h-9 w-9 items-center justify-center rounded-2xl border-2 border-bg-secondary bg-accent text-accent-fg shadow-md transition-transform hover:scale-105"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {/* Name & Verified Status */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <h1 className="truncate font-display text-3xl leading-tight tracking-tight text-fg sm:text-4xl">
                {name}
              </h1>
              {emailVerified ? (
                <BadgeCheck
                  className="h-6 w-6 shrink-0 text-accent"
                  aria-label="Verified account"
                />
              ) : null}
            </div>

            <p className="mt-1 truncate text-sm font-medium text-muted">
              {email}
            </p>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              {emailVerified ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-success/35 bg-success/10 px-3 py-1 text-[11px] font-bold text-success">
                  <span className="h-1.5 w-1.5 rounded-full bg-success" />
                  Verified member
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/45 bg-gold/12 px-3 py-1 text-[11px] font-bold text-gold">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-gold" />
                  Verification pending
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Edit Profile Button */}
        {canEdit ? (
          <div className="flex shrink-0 items-center justify-center sm:justify-end">
            <button
              type="button"
              disabled={allFieldsEditing}
              onClick={onEditAll}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-accent px-5 text-sm font-extrabold text-accent-fg shadow-[0_12px_30px_-10px_var(--csl-accent)] transition hover:brightness-105 disabled:cursor-default disabled:opacity-65"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Edit Profile
            </button>
          </div>
        ) : null}
      </div>

      {/* Minimalist Integrated Metrics Strip */}
      <div className="relative grid grid-cols-3 divide-x divide-line/60 border-t border-line/60 bg-surface/40">
        <div className="px-4 py-3.5 text-center sm:px-6 sm:text-left">
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted">
            Account
          </p>
          <p
            className={`mt-1 font-display text-lg leading-none sm:text-xl ${
              emailVerified ? "text-success" : "text-gold"
            }`}
          >
            {emailVerified ? "Verified" : "Unverified"}
          </p>
        </div>

        <div className="px-4 py-3.5 text-center sm:px-6 sm:text-left">
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted">
            Predictions
          </p>
          <p
            className={`mt-1 font-display text-lg leading-none sm:text-xl ${
              emailVerified ? "text-accent" : "text-danger"
            }`}
          >
            {emailVerified ? "Active" : "Locked"}
          </p>
        </div>

        <div className="px-4 py-3.5 sm:px-6">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-widest text-muted">
              Profile
            </p>
            <span className="font-display text-sm leading-none text-fg tabular sm:text-base">
              {completion.percent}%
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-bg/70">
            <div
              className="h-full rounded-full bg-linear-to-r from-accent to-gold transition-all duration-300"
              style={{ width: `${completion.percent}%` }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function VerificationStrip({
  email,
  showOtp,
  hasUnsavedEmailEdit,
  onOpenOtp,
  onCloseOtp,
  onVerified,
}: VerificationStripProps) {
  return (
    <section className="overflow-hidden rounded-3xl border border-gold/45 bg-linear-to-r from-gold/14 via-glass-strong/92 to-bg-secondary/90 p-5 shadow-glass backdrop-blur-xl sm:px-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-gold/45 bg-gold/18 text-gold">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-lg leading-tight text-fg sm:text-xl">
              Verify your email to unlock predictions
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted sm:text-sm">
              Confirm <strong className="font-semibold text-fg">{email}</strong> with a
              quick one-time code to submit and edit match scorelines.
            </p>
          </div>
        </div>

        {!showOtp ? (
          <Button
            type="button"
            variant="gold"
            onClick={onOpenOtp}
            className="h-10 shrink-0 gap-2 rounded-full px-5 text-xs font-extrabold shadow-[0_10px_24px_-10px_var(--csl-gold)] sm:text-sm"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Verify email
          </Button>
        ) : null}
      </div>

      {hasUnsavedEmailEdit ? (
        <p className="mt-3 rounded-2xl border border-gold/35 bg-bg/50 px-3.5 py-2 text-xs text-muted">
          Save your new email address first if you want the verification code sent to the
          updated inbox.
        </p>
      ) : null}

      {showOtp ? (
        <div className="mt-4 rounded-2xl border border-gold/35 bg-bg/55 p-4">
          <EmailOtpVerification email={email} onVerified={onVerified} sendOnMount />
          <div className="mt-3 flex justify-end">
            <Button type="button" size="sm" variant="surface" onClick={onCloseOtp}>
              Cancel verification
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function ProfileActionBar({
  hasChanges,
  photoChanged,
  saving,
  onCancel,
}: ProfileActionBarProps) {
  const statusLabel = hasChanges
    ? photoChanged
      ? "Unsaved profile & photo changes"
      : "You have unsaved changes"
    : "Editing selected fields";

  return (
    <div className="sticky bottom-4 z-30 flex justify-center pt-1">
      <div
        className={`flex w-full flex-col gap-3 rounded-3xl border px-4 py-3 shadow-[0_22px_50px_-14px_rgba(0,0,0,0.6)] backdrop-blur-2xl transition-all sm:flex-row sm:items-center sm:justify-between sm:rounded-full sm:py-2.5 sm:pr-2.5 sm:pl-5 ${
          hasChanges
            ? "border-gold/60 bg-glass-strong/95 shadow-[0_20px_50px_-12px_var(--csl-gold)]"
            : "border-line/90 bg-glass-strong/92"
        }`}
      >
        <div className="flex items-center gap-2.5">
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
              hasChanges ? "animate-pulse bg-gold" : "bg-accent"
            }`}
          />
          <p className="text-xs font-bold text-fg sm:text-sm">{statusLabel}</p>
        </div>

        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            size="sm"
            variant="surface"
            disabled={saving}
            onClick={onCancel}
            className="h-10 rounded-full px-4 text-xs font-bold"
          >
            Cancel
          </Button>

          <button
            type="submit"
            disabled={saving || !hasChanges}
            className={`inline-flex h-10 items-center justify-center gap-2 rounded-full px-5 text-xs font-extrabold tracking-wide transition-all disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm ${
              hasChanges
                ? "bg-linear-to-r from-accent to-gold text-accent-fg shadow-[0_12px_28px_-10px_var(--csl-gold)] hover:brightness-105"
                : "border border-line bg-surface text-muted"
            }`}
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ProfilePage() {
  const { user, isAuthenticated, isLoading, loadCurrentUser } = useAuth();
  const navigate = useNavigate();
  const photoUploaderRef = useRef<HTMLDivElement | null>(null);

  const [editingFields, setEditingFields] = useState<EditingFieldMap>(INITIAL_EDITING_FIELDS);
  const [pendingFocusField, setPendingFocusField] = useState<EditableField | null>(null);
  const [profilePhoto, setProfilePhoto] = useState<Asset | null>(null);
  const [saving, setSaving] = useState(false);
  const [showEmailOtp, setShowEmailOtp] = useState(false);

  const form = useForm<UserProfileValues>({
    resolver: zodResolver(userProfileSchema),
    mode: "onTouched",
    reValidateMode: "onChange",
    shouldUnregister: false,
    defaultValues: { name: "", email: "", mobile: "", dateOfBirth: "" },
  });

  const watchedValues = useWatch({ control: form.control });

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
    setEditingFields(INITIAL_EDITING_FIELDS);
    setShowEmailOtp(false);
  }, [form, isAuthenticated, isLoading, navigate, user]);

  useEffect(() => {
    if (!pendingFocusField || !editingFields[pendingFocusField]) return;
    form.setFocus(pendingFocusField);
    setPendingFocusField(null);
  }, [editingFields, form, pendingFocusField]);

  const handleInvalidSubmit = (errors: FieldErrors<UserProfileValues>) => {
    const emailIsVerified = user?.emailVerified === true;
    const errorFields: EditableField[] = [];

    if (errors.name) errorFields.push("name");
    if (errors.dateOfBirth) errorFields.push("dateOfBirth");
    if (errors.email && !emailIsVerified) errorFields.push("email");
    if (errors.mobile) errorFields.push("mobile");

    if (errorFields.length > 0) {
      setEditingFields((current) => {
        const next = { ...current };
        for (const field of errorFields) {
          next[field] = true;
        }
        return next;
      });
      setPendingFocusField(errorFields[0]);
    }
  };

  const handleValidSubmit = async (values: UserProfileValues) => {
    const isVerified = user?.emailVerified === true;
    const currentEmail = user?.email ?? "";
    const emailChanged =
      !isVerified && values.email.trim().toLowerCase() !== currentEmail.toLowerCase();

    setSaving(true);
    try {
      await updateMyProfile({
        ...values,
        email: isVerified ? currentEmail : values.email,
        ...(profilePhoto ? { profilePic: profilePhoto } : { profilePic: null }),
      });
      await loadCurrentUser();
      setEditingFields(INITIAL_EDITING_FIELDS);
      if (emailChanged) {
        toast.success(
          "Your email address has been updated. Verify the new address to restore prediction access.",
        );
      } else {
        toast.success("Your profile has been updated.");
      }
    } catch (error) {
      const apiError = toApiError(error);
      const nextOpenFields: Partial<EditingFieldMap> = {};
      let focusTarget: EditableField | null = null;

      if (apiError.fieldErrors?.email) {
        form.setError("email", { message: apiError.fieldErrors.email });
        if (!isVerified) {
          nextOpenFields.email = true;
          focusTarget ??= "email";
        }
      }
      if (apiError.fieldErrors?.mobile) {
        form.setError("mobile", { message: apiError.fieldErrors.mobile });
        nextOpenFields.mobile = true;
        focusTarget ??= "mobile";
      }
      if (apiError.fieldErrors?.dateOfBirth) {
        form.setError("dateOfBirth", { message: apiError.fieldErrors.dateOfBirth });
        nextOpenFields.dateOfBirth = true;
        focusTarget ??= "dateOfBirth";
      }

      if (Object.keys(nextOpenFields).length > 0) {
        setEditingFields((current) => ({ ...current, ...nextOpenFields }));
        if (focusTarget) setPendingFocusField(focusTarget);
      }
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleProfileSubmit = form.handleSubmit(handleValidSubmit, handleInvalidSubmit);

  const openSingleField = (field: EditableField) => {
    if (USE_MOCK_API) return;
    if (field === "email" && user?.emailVerified === true) return;
    setEditingFields((current) => ({ ...current, [field]: true }));
    setPendingFocusField(field);
  };

  const handleEditName = () => openSingleField("name");
  const handleEditDob = () => openSingleField("dateOfBirth");
  const handleEditEmail = () => openSingleField("email");
  const handleEditMobile = () => openSingleField("mobile");

  const handleEditAll = () => {
    if (USE_MOCK_API) return;
    const isVerified = user?.emailVerified === true;
    setEditingFields({
      name: true,
      dateOfBirth: true,
      email: !isVerified,
      mobile: true,
    });
    setPendingFocusField("name");
  };

  const handleCancelEdit = () => {
    if (user) {
      form.reset({
        name: user.name ?? "",
        email: user.email ?? "",
        mobile: user.mobile ?? "",
        dateOfBirth: user.dateOfBirth ?? "",
      });
      setProfilePhoto(user.profilePic ?? null);
    }
    setEditingFields(INITIAL_EDITING_FIELDS);
    setPendingFocusField(null);
  };

  const handleTriggerPhotoPicker = () => {
    if (USE_MOCK_API) return;
    const container = photoUploaderRef.current;
    if (!container) return;
    const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (fileInput) {
      fileInput.click();
      return;
    }
    container.querySelector<HTMLButtonElement>("button")?.click();
  };

  const handlePhotoChange = (nextPhoto: Asset | null) => {
    setProfilePhoto(nextPhoto);
  };

  const handleOpenOtp = () => setShowEmailOtp(true);
  const handleCloseOtp = () => setShowEmailOtp(false);

  const liveAge = useMemo(
    () => calculateAge(watchedValues.dateOfBirth),
    [watchedValues.dateOfBirth],
  );

  const formattedDob = useMemo(
    () => formatReadableDate(watchedValues.dateOfBirth),
    [watchedValues.dateOfBirth],
  );

  const completion = useMemo(
    () => calculateCompletion(watchedValues, profilePhoto),
    [watchedValues, profilePhoto],
  );

  if (isLoading || !user) {
    return (
      <PageContainer>
        <LoadingSpinner label="Loading your profile" />
      </PageContainer>
    );
  }

  const emailVerified = user.emailVerified === true;
  const canEdit = !USE_MOCK_API;
  const { errors } = form.formState;

  const photoChanged =
    (profilePhoto?.url ?? null) !== (user.profilePic?.url ?? null);
  const hasChanges = form.formState.isDirty || photoChanged;

  const isAnyFieldEditing =
    editingFields.name ||
    editingFields.dateOfBirth ||
    (!emailVerified && editingFields.email) ||
    editingFields.mobile;

  const allFieldsEditing =
    editingFields.name &&
    editingFields.dateOfBirth &&
    editingFields.mobile &&
    (emailVerified || editingFields.email);

  const showActionBar = canEdit && (isAnyFieldEditing || photoChanged);

  const watchedName = watchedValues.name?.trim() ?? "";
  const watchedEmail = watchedValues.email?.trim() ?? "";
  const watchedMobile = watchedValues.mobile?.trim() ?? "";

  const displayName = watchedName || user.name || "Your profile";
  const displayEmail = watchedEmail || user.email;
  const displayMobile = watchedMobile || user.mobile || "";
  const hasUnsavedEmailEdit =
    !emailVerified &&
    watchedEmail.length > 0 &&
    watchedEmail.toLowerCase() !== user.email.toLowerCase();

  const contactSectionTone: SectionTone = emailVerified ? "primary" : "gold";
  const emailRowTone: RowTone = emailVerified ? "success" : "gold";

  return (
    <PageContainer className="max-w-4xl">
      {/* Hidden ImageUploader Bridge for Direct Camera Selection */}
      {canEdit ? (
        <div ref={photoUploaderRef} className="sr-only" aria-hidden="true">
          <ImageUploader
            label="Profile photo"
            purpose="user-profile"
            value={profilePhoto}
            onChange={handlePhotoChange}
          />
        </div>
      ) : null}

      {/* Top Utility Navigation */}
      <nav
        aria-label="Profile navigation"
        className="mb-4 flex items-center justify-between gap-3"
      >
        <Link
          to="/"
          className="group inline-flex h-9 items-center gap-1.5 rounded-full border border-gold/40 bg-gold/15 px-3.5 text-xs font-bold text-fg backdrop-blur-md transition hover:border-gold hover:bg-gold/25"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Home
        </Link>

        <Link
          to="/my-predictions"
          className="group inline-flex h-9 items-center gap-1.5 rounded-full border border-gold/40 bg-gold/15 px-3.5 text-xs font-bold text-fg backdrop-blur-md transition hover:border-gold hover:bg-gold/25"
        >
          <Trophy className="h-3.5 w-3.5 text-gold" aria-hidden="true" />
          My predictions
          <ArrowUpRight
            className="h-3.5 w-3.5 text-gold transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
            aria-hidden="true"
          />
        </Link>
      </nav>

      <div className="mb-10 space-y-5">
        {/* 1. Persistent Profile Header (never collapses or switches layout) */}
        <ProfileHeader
          name={displayName}
          email={displayEmail}
          photo={profilePhoto}
          emailVerified={emailVerified}
          completion={completion}
          canEdit={canEdit}
          allFieldsEditing={allFieldsEditing}
          onEditAll={handleEditAll}
          onPickPhoto={handleTriggerPhotoPicker}
        />

        {/* Preview Mode Notice */}
        {USE_MOCK_API ? (
          <div className="flex items-center gap-3 rounded-2xl border border-info/35 bg-info/10 px-4 py-3 text-xs font-medium text-muted">
            <Lock className="h-4 w-4 shrink-0 text-info" aria-hidden="true" />
            <span>
              Profile editing requires the live backend and is disabled in preview mode.
            </span>
          </div>
        ) : null}

        {/* 2. Conditional Email Verification Strip (outside <form>) */}
        {!emailVerified ? (
          <VerificationStrip
            email={user.email}
            showOtp={showEmailOtp}
            hasUnsavedEmailEdit={hasUnsavedEmailEdit}
            onOpenOtp={handleOpenOtp}
            onCloseOtp={handleCloseOtp}
            onVerified={loadCurrentUser}
          />
        ) : null}

        {/* 3. Persistent Two-Card Detail Layout with Per-Field Inline Editing & Tone Variations */}
        <form onSubmit={handleProfileSubmit} className="space-y-5">
          <div className="grid items-start gap-5 md:grid-cols-2">
            {/* Group 1: Personal Identity (Tone: Accent / Info) */}
            <ProfileSectionCard
              tone="accent"
              icon={<UserRound className="h-4.5 w-4.5" aria-hidden="true" />}
              kicker="Profile Details"
              title="Personal Identity"
              aside={
                canEdit && !(editingFields.name && editingFields.dateOfBirth) ? (
                  <span className="rounded-full border border-accent/30 bg-accent/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent">
                    Click to edit
                  </span>
                ) : null
              }
            >
              {editingFields.name && canEdit ? (
                <EditableFieldRow
                  id={FIELD_INPUT_IDS.name}
                  tone="accent"
                  icon={<UserRound className="h-4 w-4" aria-hidden="true" />}
                  label="Full name"
                  required
                  error={errors.name?.message}
                  hint="Displayed on standings, match predictions, and leaderboards."
                >
                  <Input
                    id={FIELD_INPUT_IDS.name}
                    autoComplete="name"
                    placeholder="Your full name"
                    aria-invalid={Boolean(errors.name)}
                    className="h-12 rounded-2xl border-accent/35 bg-bg/65 px-4 text-base font-semibold text-fg transition-all focus:border-accent focus:bg-bg/90"
                    {...form.register("name")}
                  />
                </EditableFieldRow>
              ) : (
                <DetailRow
                  tone="accent"
                  icon={<UserRound className="h-4 w-4" aria-hidden="true" />}
                  label="Full name"
                  value={displayName}
                  placeholder="Add your full name"
                  editable={canEdit}
                  onEdit={handleEditName}
                />
              )}

              {editingFields.dateOfBirth && canEdit ? (
                <EditableFieldRow
                  id={FIELD_INPUT_IDS.dateOfBirth}
                  tone="info"
                  icon={<Calendar className="h-4 w-4" aria-hidden="true" />}
                  label="Date of birth"
                  required
                  error={errors.dateOfBirth?.message}
                  hint="Must be at least 13 years old."
                  badge={
                    liveAge !== null ? (
                      <span className="rounded-full border border-info/40 bg-info/15 px-2.5 py-0.5 text-[11px] font-extrabold text-info tabular">
                        {liveAge} yrs
                      </span>
                    ) : null
                  }
                >
                  <Input
                    id={FIELD_INPUT_IDS.dateOfBirth}
                    type="date"
                    autoComplete="bday"
                    aria-invalid={Boolean(errors.dateOfBirth)}
                    className="h-12 rounded-2xl border-info/35 bg-bg/65 px-4 text-base font-semibold text-fg transition-all focus:border-info focus:bg-bg/90"
                    {...form.register("dateOfBirth")}
                  />
                </EditableFieldRow>
              ) : (
                <DetailRow
                  tone="info"
                  icon={<Calendar className="h-4 w-4" aria-hidden="true" />}
                  label="Date of birth"
                  value={formattedDob ?? ""}
                  placeholder="Add your date of birth"
                  meta={liveAge !== null ? `${liveAge} yrs` : undefined}
                  editable={canEdit}
                  onEdit={handleEditDob}
                />
              )}
            </ProfileSectionCard>

            {/* Group 2: Contact & Access (Tone: Primary/Success when verified, Gold when unverified) */}
            <ProfileSectionCard
              tone={contactSectionTone}
              icon={
                emailVerified ? (
                  <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="h-4.5 w-4.5" aria-hidden="true" />
                )
              }
              kicker="Security & Login"
              title="Contact & Access"
              aside={
                emailVerified ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-success/35 bg-success/12 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-success">
                    <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                    Protected
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-gold/45 bg-gold/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-gold">
                    Action needed
                  </span>
                )
              }
            >
              {editingFields.email && canEdit && !emailVerified ? (
                <EditableFieldRow
                  id={FIELD_INPUT_IDS.email}
                  tone="gold"
                  icon={<Mail className="h-4 w-4" aria-hidden="true" />}
                  label="Email address"
                  required
                  error={errors.email?.message}
                  hint="Save your new email first, then verify it to restore prediction access."
                  badge={
                    <span className="inline-flex items-center rounded-full border border-gold/45 bg-gold/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-gold">
                      Editable
                    </span>
                  }
                >
                  <Input
                    id={FIELD_INPUT_IDS.email}
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    aria-invalid={Boolean(errors.email)}
                    className="h-12 rounded-2xl border-gold/40 bg-bg/65 px-4 text-base font-semibold text-fg transition-all focus:border-gold focus:bg-bg/90"
                    {...form.register("email")}
                  />
                </EditableFieldRow>
              ) : (
                <DetailRow
                  tone={emailRowTone}
                  icon={<Mail className="h-4 w-4" aria-hidden="true" />}
                  label="Email address"
                  value={displayEmail}
                  placeholder="Add email address"
                  badge={
                    emailVerified ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-success/35 bg-success/12 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-success">
                        <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                        Verified
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full border border-danger/35 bg-danger/12 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-danger">
                        Unverified
                      </span>
                    )
                  }
                  editable={canEdit && !emailVerified}
                  onEdit={handleEditEmail}
                />
              )}

              {editingFields.mobile && canEdit ? (
                <EditableFieldRow
                  id={FIELD_INPUT_IDS.mobile}
                  tone="primary"
                  icon={<Phone className="h-4 w-4" aria-hidden="true" />}
                  label="Mobile number"
                  required
                  error={errors.mobile?.message}
                  hint="Used for account recovery and league updates."
                >
                  <Input
                    id={FIELD_INPUT_IDS.mobile}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="98765 43210"
                    aria-invalid={Boolean(errors.mobile)}
                    className="h-12 rounded-2xl border-primary/45 bg-bg/65 px-4 text-base font-semibold text-fg tabular transition-all focus:border-primary focus:bg-bg/90"
                    {...form.register("mobile")}
                  />
                </EditableFieldRow>
              ) : (
                <DetailRow
                  tone="primary"
                  icon={<Phone className="h-4 w-4" aria-hidden="true" />}
                  label="Mobile number"
                  value={displayMobile}
                  placeholder="Add mobile number"
                  editable={canEdit}
                  onEdit={handleEditMobile}
                />
              )}
            </ProfileSectionCard>
          </div>

          {/* Floating Cancel & Save Bar (appears only when editing a field or photo) */}
          {showActionBar ? (
            <ProfileActionBar
              hasChanges={hasChanges}
              photoChanged={photoChanged}
              saving={saving}
              onCancel={handleCancelEdit}
            />
          ) : null}
        </form>
      </div>
    </PageContainer>
  );
}