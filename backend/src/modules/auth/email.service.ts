import nodemailer from "nodemailer";
import { appConfig } from "../../config/env.config.js";
import { AppError } from "../../shared/errors/appError.js";
import { createVerificationEmailTemplate, createWelcomeEmailTemplate } from "./emailTemplates.js";

export type SmtpTransporter = ReturnType<typeof nodemailer.createTransport>;

interface OutgoingEmail {
  from: { name: string; address: string };
  to: string;
  subject: string;
  text: string;
  html: string;
}

type SmtpErrorDetails = Error & {
  code?: unknown;
  command?: unknown;
  responseCode?: unknown;
};

export class EmailService {
  private transporter: SmtpTransporter | null = null;
  private transporterVerification: Promise<void> | null = null;

  constructor(
    private readonly transporterFactory: () => SmtpTransporter = () =>
      nodemailer.createTransport({
        host: appConfig.SMTP_HOST!,
        port: appConfig.SMTP_PORT,
        secure: appConfig.SMTP_SECURE,
        auth: {
          user: appConfig.SMTP_USER!,
          pass: appConfig.SMTP_PASSWORD!,
        },
        pool: true,
        maxConnections: 2,
        maxMessages: 50,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
      }),
  ) {}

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

    await this.deliver({
      from: { name: "CSL Tournaments", address: appConfig.ADMIN_EMAIL! },
      to,
      subject: template.subject,
      text: template.text,
      html: template.html,
    });
  }

  async sendWelcomeEmail(to: string, name: string, setupUrl?: string): Promise<void> {
    this.assertConfigured();
    const template = createWelcomeEmailTemplate(name, setupUrl);

    await this.deliver({
      from: { name: "CSL Tournaments", address: appConfig.ADMIN_EMAIL! },
      to,
      subject: template.subject,
      text: template.text,
      html: template.html,
    });
  }

  close(): void {
    this.transporter?.close();
    this.transporter = null;
    this.transporterVerification = null;
  }

  private async deliver(message: OutgoingEmail): Promise<void> {
    const transporter = this.getTransporter();

    try {
      await this.verifyTransporter(transporter);
      await transporter.sendMail(message);
    } catch (error) {
      this.logDeliveryFailure(error);
      this.close();
      throw new AppError(
        "The configured email provider could not deliver the message.",
        503,
        "EMAIL_PROVIDER_UNAVAILABLE",
      );
    }
  }

  private getTransporter(): SmtpTransporter {
    if (!this.transporter) {
      this.transporter = this.transporterFactory();
    }
    return this.transporter;
  }

  private async verifyTransporter(transporter: SmtpTransporter): Promise<void> {
    if (!this.transporterVerification) {
      this.transporterVerification = transporter.verify().then(() => undefined);
    }
    await this.transporterVerification;
  }

  private logDeliveryFailure(error: unknown): void {
    const details = error instanceof Error ? (error as SmtpErrorDetails) : null;
    let message = error instanceof Error ? error.message : String(error);

    for (const secret of [appConfig.SMTP_PASSWORD, appConfig.SMTP_USER, appConfig.ADMIN_EMAIL]) {
      if (secret) message = message.split(secret).join("[REDACTED]");
    }

    console.error("[SMTP_DELIVERY_FAILED]", {
      host: appConfig.SMTP_HOST,
      port: appConfig.SMTP_PORT,
      secure: appConfig.SMTP_SECURE,
      name: error instanceof Error ? error.name : "UnknownError",
      code: typeof details?.code === "string" ? details.code : undefined,
      command: typeof details?.command === "string" ? details.command : undefined,
      responseCode: typeof details?.responseCode === "number" ? details.responseCode : undefined,
      message: message.slice(0, 300),
    });
  }
}
