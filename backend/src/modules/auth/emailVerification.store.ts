import { createHash } from "node:crypto";
import { appConfig } from "../../config/env.config.js";
import { AppError } from "../../shared/errors/appError.js";

interface RedisRestResponse<T> {
  result: T;
  error?: string;
}

export class EmailVerificationStore {
  constructor(private readonly request: typeof fetch = fetch) {}

  isConfigured(): boolean {
    return Boolean(appConfig.UPSTASH_REDIS_REST_URL && appConfig.UPSTASH_REDIS_REST_TOKEN);
  }

  assertConfigured(): void {
    if (!this.isConfigured()) {
      throw new AppError(
        "Email verification storage is not configured. Set the Upstash Redis REST URL and token.",
        503,
        "VERIFICATION_STORAGE_NOT_CONFIGURED",
      );
    }
  }

  async saveOtpHash(email: string, hash: string): Promise<void> {
    await this.command("SET", this.otpKey(email), hash, "EX", String(appConfig.EMAIL_OTP_TTL_SECONDS));
  }

  async getOtpHash(email: string): Promise<string | null> {
    return this.command<string | null>("GET", this.otpKey(email));
  }

  async getOtpTtl(email: string): Promise<number> {
    const ttl = await this.command<number>("TTL", this.otpKey(email));
    return Math.max(0, Number(ttl) || 0);
  }

  async startResendCooldown(email: string): Promise<void> {
    await this.command("SET", this.cooldownKey(email), "1", "EX", String(appConfig.EMAIL_OTP_RESEND_SECONDS));
  }

  async tryStartResendCooldown(email: string): Promise<boolean> {
    const result = await this.command<string | null>(
      "SET",
      this.cooldownKey(email),
      "1",
      "EX",
      String(appConfig.EMAIL_OTP_RESEND_SECONDS),
      "NX",
    );
    return result === "OK";
  }

  async getResendCooldown(email: string): Promise<number> {
    const ttl = await this.command<number>("TTL", this.cooldownKey(email));
    return Math.max(0, Number(ttl) || 0);
  }

  async incrementAttempts(email: string): Promise<number> {
    const key = this.attemptKey(email);
    const count = Number(await this.command<number>("INCR", key));
    if (count === 1) await this.command("EXPIRE", key, "900");
    return count;
  }

  async resetAttempts(email: string): Promise<void> {
    await this.command("DEL", this.attemptKey(email));
  }

  async clearVerification(email: string): Promise<void> {
    await this.command("DEL", this.otpKey(email), this.cooldownKey(email), this.attemptKey(email));
  }

  private otpKey(email: string): string {
    return "csl:auth:email-otp:" + this.emailKey(email);
  }

  private cooldownKey(email: string): string {
    return "csl:auth:email-otp-resend:" + this.emailKey(email);
  }

  private attemptKey(email: string): string {
    return "csl:auth:email-otp-attempts:" + this.emailKey(email);
  }

  private emailKey(email: string): string {
    return createHash("sha256").update(email.toLowerCase()).digest("hex");
  }

  private async command<T = string | number | null>(...command: string[]): Promise<T> {
    this.assertConfigured();

    let httpStatus: number | undefined;
    try {
      const response = await this.request(appConfig.UPSTASH_REDIS_REST_URL!, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + appConfig.UPSTASH_REDIS_REST_TOKEN!,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(command),
        signal: AbortSignal.timeout(appConfig.UPSTASH_REDIS_REST_TIMEOUT_MS),
      });
      httpStatus = response.status;

      if (!response.ok) {
        throw new Error(`Upstash Redis REST returned HTTP ${response.status}`);
      }

      const payload = await response.json() as RedisRestResponse<T>;
      if (payload.error) {
        throw new Error(payload.error);
      }
      return payload.result;
    } catch (error) {
      const errorDetails = error instanceof Error
        ? error as Error & { code?: unknown }
        : null;
      const message = error instanceof Error ? error.message : String(error);

      console.error("[UPSTASH_REDIS_COMMAND_FAILED]", {
        operation: command[0],
        httpStatus,
        name: error instanceof Error ? error.name : "UnknownError",
        code: typeof errorDetails?.code === "string" ? errorDetails.code : undefined,
        message: message.slice(0, 200),
      });

      throw new AppError(
        "Email verification storage is temporarily unavailable. Please try again.",
        503,
        "VERIFICATION_STORAGE_UNAVAILABLE",
      );
    }
  }
}
