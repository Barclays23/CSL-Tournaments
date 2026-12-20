import { z } from "zod";

const registrationMobileSchema = z
  .string()
  .trim()
  .min(1)
  .max(24)
  .transform((value) => value.replace(/[\s()-]/g, ""))
  .refine(
    (value) => /^(?:\+91)?[6-9]\d{9}$/.test(value),
    "Enter a valid 10-digit Indian mobile number",
  )
  .transform((value) => (value.startsWith("+91") ? value.slice(3) : value));

const registrationNameSchema = z
  .string()
  .trim()
  .min(1, "Full name is required")
  .min(5, "Full name must contain at least 5 characters")
  .max(20, "Name cannot exceed 20 characters")
  .regex(
    /^[\p{L}\p{M}]+(?:[ .'-][\p{L}\p{M}]+)*\.?$/u,
    "Enter a real name using letters. (spaces, dots, apostrophes and hyphens are allowed)",
  );

const registrationPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password cannot exceed 128 characters")
  .regex(/[a-z]/, "Include at least one lowercase letter")
  .regex(/[A-Z]/, "Include at least one uppercase letter")
  .regex(/\d/, "Include at least one number")
  .regex(/[^\p{L}\p{N}\s]/u, "Include at least one special character");

export const loginSchema = z
  .object({
    identifier: z
      .string()
      .trim()
      .min(1, "Email, mobile number, or username is required")
      .refine(
        (value) =>
          /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ||
          /^(?:\+91)?[6-9]\d{9}$/.test(value.replace(/[\s()-]/g, "")) ||
          /^[a-zA-Z0-9_]{3,30}$/.test(value),
        "Enter a valid email address, mobile number, or username",
      ),
    password: z.string().min(1, "Password is required"),
  })
  .strict();

export const registrationSchema = z
  .object({
    name: registrationNameSchema,
    email: z.email("Enter a valid email address").trim().toLowerCase(),
    mobile: registrationMobileSchema,
    password: registrationPasswordSchema,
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
    email: z.email("Enter a valid email address").trim().toLowerCase(),
    otp: z.string().regex(/^\d{6}$/, "Enter the six-digit verification code"),
  })
  .strict();

export const verificationEmailSchema = z
  .object({
    email: z.email("Enter a valid email address").trim().toLowerCase(),
  })
  .strict();

export const initialPasswordSetupSchema = z.object({
  token: z.string().min(32).max(256),
  password: registrationPasswordSchema,
}).strict();
