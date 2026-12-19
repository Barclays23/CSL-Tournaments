import test from "node:test";
import assert from "node:assert/strict";
import { createVerificationEmailTemplate, createWelcomeEmailTemplate } from "./emailTemplates.js";

test("verification email includes the OTP, expiry, and safety warning", () => {
  const template = createVerificationEmailTemplate("012345", 10);
  assert.equal(template.subject, "Verify your CSL account");
  assert.ok(template.text.includes("012345"));
  assert.ok(template.html.includes("012345"));
  assert.ok(template.html.includes("10 minutes"));
  assert.ok(template.html.includes("Never share this code"));
  assert.ok(template.html.includes("CSL TOURNAMENTS"));
});

test("welcome email escapes the displayed name in HTML", () => {
  const template = createWelcomeEmailTemplate("<Sajeer & Co>");
  assert.ok(template.text.includes("<Sajeer & Co>"));
  assert.ok(template.html.includes("&lt;Sajeer &amp; Co&gt;"));
  assert.ok(!template.html.includes("<Sajeer & Co>"));
});
