import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  API_PREFIX: z.string().default("/api").transform((value) => {
    const normalizedPrefix = value.startsWith("/") ? value : "/" + value;
    return normalizedPrefix.replace(/\/+$/, "");
  }),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  CLIENT_URL: z.url().default("http://localhost:5173"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must contain at least 32 characters"),
  JWT_EXPIRES_IN: z.enum(["15m", "30m", "1h", "1d", "7d"]).default("1d"),
  COOKIE_SECURE: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
  ADMIN_NAME: z.string().trim().min(5).max(20).default("CSL Admin"),
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(8).optional(),
  ADMIN_USERNAME: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/).optional().or(z.literal("")),
  ADMIN_MOBILE: z.string().trim().transform((val) => val.replace(/[\s()-]/g, ""))
    .refine((val) => /^(?:\+91)?[6-9]\d{9}$/.test(val), "Invalid ADMIN_MOBILE")
    .transform((val) => (val.startsWith("+91") ? val.slice(3) : val)),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  CLOUDINARY_FOLDER: z.string().trim().min(1).default("csl-2026"),
  UPSTASH_REDIS_REST_URL: z.url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
  UPSTASH_REDIS_REST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(8000),
  EMAIL_OTP_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(600),
  EMAIL_OTP_RESEND_SECONDS: z.coerce.number().int().min(60).max(300).default(60),
  SMTP_HOST: z.string().trim().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  SMTP_USER: z.string().trim().min(1).optional(),
  SMTP_PASSWORD: z.string().min(1).optional(),
  // Render Free blocks outbound SMTP ports. Use the HTTPS provider by default in production;
  // local development keeps SMTP unless EMAIL_PROVIDER is explicitly overridden.
  EMAIL_PROVIDER: z.enum(["smtp", "resend"]).default(
    process.env.NODE_ENV === "production" ? "resend" : "smtp",
  ),
  EMAIL_FROM_ADDRESS: z.email("EMAIL_FROM_ADDRESS must be a valid sender email").optional(),
  RESEND_API_KEY: z.string().trim().min(1).optional(),
  EMAIL_API_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(10000),
});

export const appConfig = envSchema.parse(process.env);
export type AppConfig = z.infer<typeof envSchema>;
