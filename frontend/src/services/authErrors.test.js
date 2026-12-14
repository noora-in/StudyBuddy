import assert from "node:assert/strict";
import test from "node:test";

import { getAuthErrorMessage } from "./authErrors.js";

test("signup reports profile-trigger database errors safely", () => {
  const message = getAuthErrorMessage(
    {
      code: "unexpected_failure",
      status: 500,
      message: "Database error saving new user",
    },
    "sign-up",
  );

  assert.match(message, /Auth logs/);
  assert.match(message, /profile trigger/);
});

test("signup explains redirect allowlist errors", () => {
  const message = getAuthErrorMessage(
    { code: "redirect_url_not_allowed", status: 400 },
    "sign-up",
  );

  assert.match(message, /redirect allowlist/);
});

test("signup reports rate limits without leaking provider details", () => {
  const message = getAuthErrorMessage(
    {
      code: "over_email_send_rate_limit",
      status: 429,
      message: "private details that should not be shown",
    },
    "sign-up",
  );

  assert.match(message, /Too many/);
  assert.doesNotMatch(message, /private details/);
});

test("unknown signup errors include a safe diagnostic code only", () => {
  const message = getAuthErrorMessage(
    {
      code: "custom_failure_42",
      status: 400,
      message: "private@example.com",
    },
    "sign-up",
  );

  assert.match(message, /custom_failure_42/);
  assert.doesNotMatch(message, /private@example.com/);
});

test("email change and security-code errors are actionable without raw details", () => {
  const emailMessage = getAuthErrorMessage(
    { code: "email_exists", message: "private details" },
    "update-email",
  );
  const passwordMessage = getAuthErrorMessage(
    { code: "invalid_credentials", message: "private details" },
    "reauthenticate",
  );

  assert.match(emailMessage, /already associated/);
  assert.match(passwordMessage, /send a security code/);
  assert.doesNotMatch(`${emailMessage} ${passwordMessage}`, /private details/);
});
