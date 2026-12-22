import { z } from "zod";
import {
  userEmailBase,
  userMobileBase,
  userNameBase,
  userDateOfBirthBase,
  userPasswordBase,
  userUsernameBase,
} from "./user.schema.js";

export const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, "Email, mobile number, or username is required")
    .refine(
      (value) =>
        userEmailBase.safeParse(value).success ||
        userMobileBase.safeParse(value).success ||
        userUsernameBase.safeParse(value).success,
      "Enter a valid email address, 10-digit mobile number, or username",
    ),
  // Login checks that a password was entered; strength rules are for creating/changing passwords.
  password: z.string().min(1, "Password is required"),
});

export type LoginValues = z.infer<typeof loginSchema>;
import {
  PHOTO_MAX_BYTES,
  PHOTO_MIME_TYPES,
  PHOTO_VALIDATION_MESSAGES,
  type SupportedPhotoMimeType,
} from "../constants/file.constants.js";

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
    name: userNameBase,
    email: userEmailBase,
    mobile: userMobileBase,
    dateOfBirth: userDateOfBirthBase,
    password: userPasswordBase,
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
  password: userPasswordBase,
  confirmPassword: z.string().min(1, "Confirm your password"),
}).superRefine((values, context) => {
  if (values.password !== values.confirmPassword) {
    context.addIssue({ code: "custom", path: ["confirmPassword"], message: "Passwords do not match" });
  }
});
export type InitialPasswordSetupValues = z.infer<typeof initialPasswordSetupSchema>;
