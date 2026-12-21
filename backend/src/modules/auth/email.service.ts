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

type DeliveryErrorDetails = Error & {
  code?: unknown;
  command?: unknown;
  responseCode?: unknown;
};

type EmailProvider = "smtp" | "nodemailer" | "resend";

interface EmailServiceOptions {
  provider?: EmailProvider;
  resendApiKey?: string;
  fromAddress?: string;
  apiTimeoutMs?: number;
  fetcher?: typeof fetch;
}

type SmtpConnectionOptions =
  | { service: string; host?: never; port?: never; secure?: never }
  | { service?: never; host: string; port: number; secure: boolean };

/**
 * Resolve either Nodemailer's well-known provider preset or explicit SMTP
 * connection settings. A service preset such as "gmail" supplies its own
 * host, port and TLS mode; it does not bypass network-level SMTP restrictions.
 */
export function buildSmtpConnectionOptions(config: {
  service?: string;
  host?: string;
  port: number;
  secure: boolean;
}): SmtpConnectionOptions {
  if (config.service) return { service: config.service };
  if (!config.host) {
    throw new Error("SMTP_HOST is required when SMTP_SERVICE is not configured.");
  }
  return { host: config.host, port: config.port, secure: config.secure };
}

function createDefaultSmtpTransporter(): SmtpTransporter {
  const connectionOptions = buildSmtpConnectionOptions({
    service: appConfig.SMTP_SERVICE,
    host: appConfig.SMTP_HOST,
    port: appConfig.SMTP_PORT,
    secure: appConfig.SMTP_SECURE,
  });
  const password = appConfig.SMTP_PASS ?? appConfig.SMTP_PASSWORD;

  return nodemailer.createTransport({
    ...connectionOptions,
    auth: {
      user: appConfig.SMTP_USER!,
      pass: password!,
    },
    pool: true,
    maxConnections: 2,
    maxMessages: 50,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

export class EmailService {
  private transporter: SmtpTransporter | null = null;
  private transporterVerification: Promise<void> | null = null;

  constructor(
    private readonly transporterFactory: () => SmtpTransporter = createDefaultSmtpTransporter,
    private readonly options: EmailServiceOptions = {},
  ) {}

  isConfigured(): boolean {
    if (this.provider === "resend") {
      return Boolean(this.resendApiKey && this.fromAddress);
    }

    const hasSmtpConnection = Boolean(appConfig.SMTP_SERVICE || appConfig.SMTP_HOST);
    const smtpPassword = appConfig.SMTP_PASS ?? appConfig.SMTP_PASSWORD;

    return Boolean(
      this.fromAddress &&
      appConfig.SMTP_USER &&
      smtpPassword &&
      hasSmtpConnection,
    );
  }

  assertConfigured(): void {
    if (this.isConfigured()) return;

    const message = this.provider === "resend"
      ? "Email delivery is not configured. Set RESEND_API_KEY and EMAIL_FROM_ADDRESS to use the Resend API."
      : "Email delivery is not configured. Set SMTP_USER, SMTP_PASS and either SMTP_SERVICE or SMTP_HOST.";

    throw new AppError(message, 503, "EMAIL_SERVICE_NOT_CONFIGURED");
  }

  async sendVerificationEmail(to: string, otp: string): Promise<void> {
    this.assertConfigured();
    const expiryMinutes = Math.ceil(appConfig.EMAIL_OTP_TTL_SECONDS / 60);
    const template = createVerificationEmailTemplate(otp, expiryMinutes);

    await this.deliver({
      from: { name: "CSL Tournaments", address: this.fromAddress },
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
      from: { name: "CSL Tournaments", address: this.fromAddress },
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

  private get provider(): EmailProvider {
    return this.options.provider ?? appConfig.EMAIL_PROVIDER;
  }

  private get resendApiKey(): string | undefined {
    return this.options.resendApiKey ?? appConfig.RESEND_API_KEY;
  }

  private get fromAddress(): string {
    return this.options.fromAddress
      ?? appConfig.EMAIL_FROM_ADDRESS
      ?? appConfig.SMTP_USER
      ?? appConfig.ADMIN_EMAIL
      ?? "";
  }

  private get apiTimeoutMs(): number {
    return this.options.apiTimeoutMs ?? appConfig.EMAIL_API_TIMEOUT_MS;
  }

  private get fetcher(): typeof fetch {
    return this.options.fetcher ?? fetch;
  }

  private async deliver(message: OutgoingEmail): Promise<void> {
    const provider = this.provider;
    if (provider === "resend") {
      await this.deliverViaResend(message);
      return;
    }

    const transporter = this.getTransporter();

    try {
      await this.verifyTransporter(transporter);
      await transporter.sendMail(message);
    } catch (error) {
      this.logDeliveryFailure(error, provider);
      this.close();
      throw this.createProviderUnavailableError();
    }
  }

  private async deliverViaResend(message: OutgoingEmail): Promise<void> {
    try {
      const response = await this.fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.resendApiKey}`,
          "Content-Type": "application/json",
          "User-Agent": "CSL-Tournaments/1.0",
        },
        body: JSON.stringify({
          from: `${message.from.name} <${message.from.address}>`,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
        }),
        signal: AbortSignal.timeout(this.apiTimeoutMs),
      });

      if (!response.ok) {
        throw Object.assign(new Error(`Resend API returned HTTP ${response.status}`), {
          code: "RESEND_API_ERROR",
          command: "POST /emails",
          responseCode: response.status,
        });
      }
    } catch (error) {
      this.logDeliveryFailure(error, "resend");
      throw this.createProviderUnavailableError();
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

  private createProviderUnavailableError(): AppError {
    return new AppError(
      "The configured email provider could not deliver the message.",
      503,
      "EMAIL_PROVIDER_UNAVAILABLE",
    );
  }

  private logDeliveryFailure(error: unknown, provider: EmailProvider): void {
    const details = error instanceof Error ? (error as DeliveryErrorDetails) : null;
    let message = error instanceof Error ? error.message : String(error);

    for (const secret of [
      appConfig.SMTP_PASSWORD,
      appConfig.SMTP_PASS,
      appConfig.SMTP_USER,
      this.resendApiKey,
      this.fromAddress,
    ]) {
      if (secret) message = message.split(secret).join("[REDACTED]");
    }

    const isResend = provider === "resend";
    const usesServicePreset = !isResend && Boolean(appConfig.SMTP_SERVICE);

    console.error("[EMAIL_DELIVERY_FAILED]", {
      provider,
      service: usesServicePreset ? appConfig.SMTP_SERVICE : undefined,
      host: isResend ? "api.resend.com" : usesServicePreset ? undefined : appConfig.SMTP_HOST,
      port: isResend ? 443 : usesServicePreset ? undefined : appConfig.SMTP_PORT,
      secure: isResend ? true : usesServicePreset ? undefined : appConfig.SMTP_SECURE,
      name: error instanceof Error ? error.name : "UnknownError",
      code: typeof details?.code === "string" ? details.code : undefined,
      command: typeof details?.command === "string" ? details.command : undefined,
      responseCode: typeof details?.responseCode === "number" ? details.responseCode : undefined,
      message: message.slice(0, 300),
    });
  }
}
