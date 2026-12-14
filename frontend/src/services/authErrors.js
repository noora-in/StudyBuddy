function getSignUpErrorMessage(error) {
  const code = typeof error?.code === "string" ? error.code.toLowerCase() : "";
  const message = typeof error?.message === "string" ? error.message.toLowerCase() : "";
  const status = Number(error?.status);

  if (status === 429 || code.includes("rate_limit") || message.includes("rate limit")) {
    return "Too many account or confirmation-email requests were made. Wait a little while, then try again.";
  }
  if (
    code.includes("redirect") ||
    message.includes("redirect url") ||
    message.includes("redirect_to")
  ) {
    return "Supabase rejected the confirmation redirect. Add this app's /auth/confirm URL to the Supabase Auth redirect allowlist.";
  }
  if (
    code === "signup_disabled" ||
    message.includes("signups not allowed") ||
    message.includes("signup is disabled")
  ) {
    return "Account creation is disabled for this Supabase project. Enable email sign-ups in its Auth settings.";
  }
  if (message.includes("database error saving new user")) {
    return "Supabase couldn't save the new account. Check the Auth logs for a database or user-profile trigger error.";
  }
  if (status >= 500) {
    return "Supabase authentication is temporarily unavailable. Please try again shortly.";
  }

  const diagnostic = /^[a-z0-9_-]{1,60}$/.test(code)
    ? ` (error code: ${code})`
    : Number.isInteger(status) && status > 0
      ? ` (HTTP ${status})`
      : "";
  return `We couldn't create your account right now. Please try again.${diagnostic}`;
}

export function getAuthErrorMessage(error, action) {
  if (error?.message?.includes("frontend/.env.local")) {
    return error.message;
  }
  if (error?.code === "email_not_confirmed") {
    return "Please confirm your email before signing in.";
  }
  if (error?.code === "weak_password") {
    return "Choose a stronger password with at least 8 characters.";
  }
  if (error?.code === "user_already_exists") {
    return "An account with this email already exists. Try logging in instead.";
  }
  if (action === "reauthenticate") {
    if (error?.status === 429) {
      return "Too many security-code requests. Please wait a little while and try again.";
    }
    return "We couldn't send a security code. Please try again.";
  }
  if (action === "update-email") {
    if (["email_exists", "user_already_exists"].includes(error?.code)) {
      return "That email address is already associated with an account.";
    }
    if (error?.status === 429) {
      return "Too many email change requests. Please wait a little while and try again.";
    }
    return "We couldn't request the email change. Please try again.";
  }

  if (action === "sign-in") {
    return "We couldn't sign you in with those details. Check your email and password, then try again.";
  }
  if (action === "sign-up") {
    return getSignUpErrorMessage(error);
  }
  if (action === "reset") {
    return "We couldn't send a reset email right now. Please try again.";
  }
  if (action === "update-password") {
    return "Your password couldn't be updated. The reset link may have expired.";
  }
  return "Something went wrong. Please try again.";
}
