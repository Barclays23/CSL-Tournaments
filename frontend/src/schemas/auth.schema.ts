import { z } from "zod";
import { emailBase, mobileBase, passwordBase } from "@/schemas/common.schema";



const usernameBase = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,30}$/, "Enter a valid email, mobile number, or username");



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
      "Enter a valid email address, 10-digit mobile number, or username"
    ),
  password: passwordBase,
});


export type LoginValues = z.infer<typeof loginSchema>;
import { PHOTO_MAX_BYTES, PHOTO_MIME_TYPES, PHOTO_VALIDATION_MESSAGES, type SupportedPhotoMimeType } from "@/constants/file.constants";

const profilePhotoSchema = z.custom<File>(
  (value) => typeof File !== "undefined" && value instanceof File,
  "A profile photo is required",
).refine(
  (file) => PHOTO_MIME_TYPES.includes(file.type as SupportedPhotoMimeType),
  PHOTO_VALIDATION_MESSAGES.INVALID_TYPE,
).refine(
  (file) => file.size > 0 && file.size <= PHOTO_MAX_BYTES,
  PHOTO_VALIDATION_MESSAGES.FILE_TOO_LARGE,
);

export const registrationFormSchema = z.object({
  name: z.string().trim().min(2, "Full name must contain at least 2 characters").max(80, "Name cannot exceed 80 characters"),
  email: emailBase,
  mobile: mobileBase,
  password: passwordBase.max(128),
  confirmPassword: z.string().min(1, "Confirm your password"),
  profilePhoto: profilePhotoSchema,
}).superRefine((values, context) => {
  if (values.password !== values.confirmPassword) {
    context.addIssue({ code: "custom", path: ["confirmPassword"], message: "Passwords do not match" });
  }
});

export type RegistrationFormValues = z.infer<typeof registrationFormSchema>;
export type VerifyEmailFormValues = { email: string; otp: string };
