import { z } from "zod";
import { emailBase, mobileBase, passwordBase } from "@/schemas/common.schema";

const usernameBase = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9_]{3,30}$/,
    "Enter a valid email, mobile number, or username",
  );

const registrationNameBase = z
  .string()
  .trim()
  .min(1, "Full name is required")
  .min(5, "Full name must contain at least 5 characters")
  .max(20, "Name cannot exceed 20 characters")
  .regex(
    /^[\p{L}\p{M}]+(?:[ .'-][\p{L}\p{M}]+)*\.?$/u,
    "Enter a real name using letters. (spaces, dots, apostrophes and hyphens are allowed)",
  );

const registrationPasswordBase = z
  .string()
  .min(1, "Password is required")
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password cannot exceed 128 characters")
  .regex(/[a-z]/, "Include at least one lowercase letter")
  .regex(/[A-Z]/, "Include at least one uppercase letter")
  .regex(/\d/, "Include at least one number")
  .regex(/[^\p{L}\p{N}\s]/u, "Include at least one special character");

export const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, "Email, mobile number, or username is required")
    .refine(
      (val) =>
        emailBase.safeParse(val).success ||
        mobileBase.safeParse(val).success ||
        usernameBase.safeParse(val).success,
      "Enter a valid email address, 10-digit mobile number, or username",
    ),
  password: passwordBase,
});

export type LoginValues = z.infer<typeof loginSchema>;
import {
  PHOTO_MAX_BYTES,
  PHOTO_MIME_TYPES,
  PHOTO_VALIDATION_MESSAGES,
  type SupportedPhotoMimeType,
} from "@/constants/file.constants";

const profilePhotoSchema = z
  .custom<File>(
    (value) => typeof File !== "undefined" && value instanceof File,
    "A profile photo is required. And the photo should contain your clear face.",
  )
  .refine(
    (file) => PHOTO_MIME_TYPES.includes(file.type as SupportedPhotoMimeType),
    PHOTO_VALIDATION_MESSAGES.INVALID_TYPE,
  )
  .refine(
    (file) => file.size > 0 && file.size <= PHOTO_MAX_BYTES,
    PHOTO_VALIDATION_MESSAGES.FILE_TOO_LARGE,
  );

export const registrationFormSchema = z
  .object({
    name: registrationNameBase,
    email: emailBase,
    mobile: mobileBase,
    password: registrationPasswordBase,
    confirmPassword: z.string().min(1, "Confirm your password"),
    profilePhoto: profilePhotoSchema,
  })
  .superRefine((values, context) => {
    if (values.password !== values.confirmPassword) {
      context.addIssue({
        code: "custom",
        path: ["confirmPassword"],
        message: "Passwords do not match",
      });
    }
  });

export type RegistrationFormValues = z.infer<typeof registrationFormSchema>;
export type VerifyEmailFormValues = { email: string; otp: string };

export const initialPasswordSetupSchema = z.object({
  password: registrationPasswordBase,
  confirmPassword: z.string().min(1, "Confirm your password"),
}).superRefine((values, context) => {
  if (values.password !== values.confirmPassword) {
    context.addIssue({ code: "custom", path: ["confirmPassword"], message: "Passwords do not match" });
  }
});
export type InitialPasswordSetupValues = z.infer<typeof initialPasswordSetupSchema>;
