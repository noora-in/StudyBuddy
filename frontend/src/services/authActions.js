export const PENDING_EMAIL_CHANGE_KEY = "studybuddy.pending-email-change";

export function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

export function savePendingEmailChange(storage, email, userId) {
  const normalizedEmail = normalizeEmail(email);
  if (!storage || !normalizedEmail || typeof userId !== "string" || !userId) {
    throw new Error("A valid email and user are required.");
  }

  storage.setItem(
    PENDING_EMAIL_CHANGE_KEY,
    JSON.stringify({ email: normalizedEmail, userId, createdAt: Date.now() }),
  );
}

export function getPendingEmailChange(storage) {
  if (!storage) return null;

  try {
    const value = JSON.parse(storage.getItem(PENDING_EMAIL_CHANGE_KEY) || "null");
    if (
      !value ||
      typeof value.email !== "string" ||
      typeof value.userId !== "string" ||
      !value.userId ||
      typeof value.createdAt !== "number" ||
      Date.now() - value.createdAt > 24 * 60 * 60 * 1000
    ) {
      return null;
    }

    return { ...value, email: normalizeEmail(value.email) };
  } catch {
    return null;
  }
}

export function clearPendingEmailChange(storage) {
  try {
    storage?.removeItem(PENDING_EMAIL_CHANGE_KEY);
  } catch {
    // Storage cleanup is best-effort after confirmation.
  }
}

export function readEmailChangeCallback(search = "", hash = "") {
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  const get = (key) => query.get(key) || fragment.get(key) || "";

  return {
    type: get("type"),
    tokenHash: get("token_hash"),
    hasImplicitSession: Boolean(get("access_token") && get("refresh_token")),
    error: get("error") || get("error_code") || get("error_description"),
  };
}

export async function confirmEmailChange({ auth, pending, callback }) {
  if (!pending?.userId || !normalizeEmail(pending.email)) {
    return { verified: false, reason: "missing_request" };
  }

  if (callback.error) {
    return { verified: false, reason: "invalid_confirmation" };
  }

  if (callback.tokenHash) {
    const { error } = await auth.verifyOtp({
      token_hash: callback.tokenHash,
      type: "email_change",
    });
    if (error) return { verified: false, reason: "invalid_confirmation" };
  } else if (callback.type !== "email_change" || !callback.hasImplicitSession) {
    return { verified: false, reason: "incomplete_confirmation" };
  }

  const { data, error } = await auth.getUser();
  if (error || !data?.user) {
    return { verified: false, reason: "unverified_session" };
  }

  if (data.user.id !== pending.userId) {
    return { verified: false, reason: "account_mismatch" };
  }

  if (normalizeEmail(data.user.email) !== normalizeEmail(pending.email)) {
    return { verified: false, reason: "email_mismatch" };
  }

  return { verified: true, email: data.user.email };
}

export async function requestPasswordReauthentication(reauthenticate) {
  try {
    const { error } = await reauthenticate();
    return { error: error || null };
  } catch (error) {
    return { error };
  }
}

export async function updatePasswordWithNonce({
  updatePassword,
  password,
  nonce,
  reauthenticationCompleted,
}) {
  if (!reauthenticationCompleted || typeof nonce !== "string" || !nonce.trim()) {
    return { error: new Error("Password reauthentication is required.") };
  }

  return updatePassword(password, nonce.trim());
}

export async function requestEmailChange(auth, email, redirectTo) {
  return auth.updateUser({ email }, { emailRedirectTo: redirectTo });
}
