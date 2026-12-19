import nodemailer from "nodemailer";
import { appConfig } from "../../config/env.config.js";
import { AppError } from "../../shared/errors/appError.js";
import { createVerificationEmailTemplate, createWelcomeEmailTemplate } from "./emailTemplates.js";

export class EmailService {
  isConfigured(): boolean {
    return Boolean(
      appConfig.ADMIN_EMAIL &&
      appConfig.SMTP_HOST &&
      appConfig.SMTP_USER &&
      appConfig.SMTP_PASSWORD,
    );
  }

  assertConfigured(): void {
    if (!this.isConfigured()) {
      throw new AppError(
        "Email delivery is not configured. Set ADMIN_EMAIL and the SMTP environment variables.",
        503,
        "EMAIL_SERVICE_NOT_CONFIGURED",
      );
    }
  }

  async sendVerificationEmail(to: string, otp: string): Promise<void> {
    this.assertConfigured();
    const expiryMinutes = Math.ceil(appConfig.EMAIL_OTP_TTL_SECONDS / 60);
    const template = createVerificationEmailTemplate(otp, expiryMinutes);
    await this.createTransporter().sendMail({
      from: { name: "CSL Tournaments", address: appConfig.ADMIN_EMAIL! },
      to,
      subject: template.subject,
      text: template.text,
      html: template.html,
    });
  }

  async sendWelcomeEmail(to: string, name: string): Promise<void> {
    this.assertConfigured();
    const template = createWelcomeEmailTemplate(name);
    await this.createTransporter().sendMail({
      from: { name: "CSL Tournaments", address: appConfig.ADMIN_EMAIL! },
      to,
      subject: template.subject,
      text: template.text,
      html: template.html,
    });
  }

  private createTransporter() {
    this.assertConfigured();
    return nodemailer.createTransport({
      host: appConfig.SMTP_HOST!,
      port: appConfig.SMTP_PORT,
      secure: appConfig.SMTP_SECURE,
      auth: {
        user: appConfig.SMTP_USER!,
        pass: appConfig.SMTP_PASSWORD!,
      },
    });
  }
}
