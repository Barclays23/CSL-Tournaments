const BRAND = "Cherukunnu Super League";
const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export interface EmailTemplate {
  subject: string;
  html: string;
  text: string;
}

export function createVerificationEmailTemplate(otp: string, expiryMinutes: number): EmailTemplate {
  return {
    subject: "Verify your CSL account",
    text: `Your Cherukunnu Super League verification code is ${otp}. It expires in ${expiryMinutes} minutes. Do not share this code with anyone.`,
    html: `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:32px 12px;background:#f3f6f3;font-family:Arial,Helvetica,sans-serif;color:#173528">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e1e9e2;border-radius:18px;overflow:hidden">
    <tr><td style="padding:26px 30px;background:#123d2b;color:#ffffff">
      <div style="font-size:12px;letter-spacing:2px;font-weight:700;color:#d7e7a8">CSL TOURNAMENTS</div>
      <div style="margin-top:8px;font-size:22px;font-weight:700">${BRAND}</div>
    </td></tr>
    <tr><td style="padding:34px 30px 28px">
      <h1 style="margin:0 0 12px;font-size:25px;line-height:1.25;color:#173528">Verify your email address</h1>
      <p style="margin:0 0 24px;font-size:15px;line-height:1.65;color:#53645a">Use the verification code below to complete your CSL account registration.</p>
      <div style="padding:20px 12px;border-radius:12px;background:#f2f7ed;text-align:center">
        <div style="font-size:12px;font-weight:700;letter-spacing:2px;color:#60734e">YOUR VERIFICATION CODE</div>
        <div style="margin-top:8px;font-size:36px;letter-spacing:9px;font-weight:800;color:#174c32">${otp}</div>
      </div>
      <p style="margin:22px 0 0;font-size:14px;line-height:1.6;color:#53645a">This code expires in <strong>${expiryMinutes} minutes</strong>. Request a new code if it expires.</p>
      <div style="margin-top:22px;padding:14px 16px;border-left:3px solid #c18b26;background:#fff9e9;font-size:13px;line-height:1.6;color:#6b552a">Security reminder: Never share this code with anyone. CSL administrators will never ask you to disclose your OTP.</div>
    </td></tr>
    <tr><td style="padding:20px 30px;background:#f7f9f7;border-top:1px solid #e6ece7;font-size:12px;line-height:1.6;color:#7a887e">This is an automated account-security email from ${BRAND}. If you did not request this code, you can safely ignore this message.</td></tr>
  </table>
</body></html>`,
  };
}

export function createWelcomeEmailTemplate(name: string, setupUrl?: string): EmailTemplate {
  const safeName = name.replace(/[&<>"']/g, (character) => HTML_ESCAPE_MAP[character] ?? character);
  const safeSetupUrl = setupUrl?.replace(/[&<>"']/g, (character) => HTML_ESCAPE_MAP[character] ?? character);
  const setupText = setupUrl
    ? `Use this secure link to set your password: ${setupUrl}. The link expires in 24 hours and can only be used once.`
    : "Your email address has been verified successfully. Your CSL account is ready to use.";
  const setupHtml = safeSetupUrl
    ? `<p style="font-size:15px;line-height:1.7;color:#53645a">Your account has been created by a CSL administrator. Set your own password using the secure link below.</p><p style="margin:24px 0;text-align:center"><a href="${safeSetupUrl}" style="display:inline-block;padding:13px 24px;border-radius:999px;background:#174c32;color:#fff;text-decoration:none;font-weight:700">Set your password</a></p><p style="font-size:13px;line-height:1.6;color:#6b756e">This link expires in 24 hours and can only be used once. If you did not expect this email, please contact a CSL administrator.</p>`
    : `<p style="font-size:15px;line-height:1.7;color:#53645a">Your email address has been verified successfully. Your CSL account is now ready to use.</p><p style="font-size:14px;line-height:1.7;color:#53645a">Thank you for joining the tournament community.</p>`;
  return {
    subject: setupUrl ? "Welcome to CSL — set up your account" : "Your CSL account is verified",
    text: `Hello ${name}, welcome to Cherukunnu Super League. ${setupText}`,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:32px 12px;background:#f3f6f3;font-family:Arial,Helvetica,sans-serif;color:#173528"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e1e9e2;border-radius:18px;overflow:hidden"><tr><td style="padding:26px 30px;background:#123d2b;color:#fff"><div style="font-size:12px;letter-spacing:2px;font-weight:700;color:#d7e7a8">CSL TOURNAMENTS</div><div style="margin-top:8px;font-size:22px;font-weight:700">Cherukunnu Super League</div></td></tr><tr><td style="padding:34px 30px"><h1 style="margin:0 0 12px;font-size:25px">Welcome, ${safeName}!</h1>${setupHtml}</td></tr><tr><td style="padding:20px 30px;background:#f7f9f7;border-top:1px solid #e6ece7;font-size:12px;color:#7a887e">This is an automated account message from Cherukunnu Super League.</td></tr></table></body></html>`,
  };
}
