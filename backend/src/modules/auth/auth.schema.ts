import { z } from "zod";
import {
  userEmailSchema,
  userMobileSchema,
  userNameSchema,
  userPasswordSchema,
  userUsernameSchema,
  userDateOfBirthSchema,
} from "../users/user.schema.js";

export const loginSchema = z
  .object({
    identifier: z
      .string()
      .trim()
      .min(1, "Email, mobile number, or username is required")
      .refine(
        (value) =>
          userEmailSchema.safeParse(value).success ||
          userMobileSchema.safeParse(value).success ||
          userUsernameSchema.safeParse(value).success,
        "Enter a valid email address, mobile number, or username",
      ),
    // Login verifies presence only; password strength is enforced when a password is created or changed.
    password: z.string().min(1, "Password is required"),
  })
  .strict();

export const registrationSchema = z
  .object({
    name: userNameSchema,
    email: userEmailSchema,
    mobile: userMobileSchema,
    dateOfBirth: userDateOfBirthSchema,
    password: userPasswordSchema,
    confirmPassword: z.string().min(1, "Confirm your password"),
  })
  .strict()
  .superRefine((values, context) => {
    if (values.password !== values.confirmPassword) {
      context.addIssue({
        code: "custom",
        path: ["confirmPassword"],
        message: "Passwords do not match",
      });
    }
  });

export const verifyEmailSchema = z
  .object({
    email: userEmailSchema,
    otp: z.string().regex(/^\d{6}$/, "Enter the six-digit verification code"),
  })
  .strict();

export const verificationEmailSchema = z
  .object({ email: userEmailSchema })
  .strict();

export const initialPasswordSetupSchema = z.object({
  token: z.string().min(32).max(256),
  password: userPasswordSchema,
}).strict();
