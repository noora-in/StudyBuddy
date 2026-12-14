import assert from "node:assert/strict";
import test from "node:test";

import {
  clearPendingEmailChange,
  confirmEmailChange,
  getPendingEmailChange,
  normalizeEmail,
  readEmailChangeCallback,
  requestEmailChange,
  requestPasswordReauthentication,
  savePendingEmailChange,
  updatePasswordWithNonce,
} from "./authActions.js";

function createStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

test("email change uses Supabase Auth updateUser with its confirmation redirect", async () => {
  const auth = {
    updateUser: async (...args) => ({ args }),
  };

  const result = await requestEmailChange(
    auth,
    "student@example.com",
    "http://localhost:5173/auth/email-change",
  );

  assert.deepEqual(result.args, [
    { email: "student@example.com" },
    { emailRedirectTo: "http://localhost:5173/auth/email-change" },
  ]);
});

test("pending email change persists the normalized email and original user ID", () => {
  const storage = createStorage();
  savePendingEmailChange(storage, " Student@Example.com ", "user-1");

  const pending = getPendingEmailChange(storage);
  assert.equal(pending.email, "student@example.com");
  assert.equal(pending.userId, "user-1");
  assert.equal(typeof pending.createdAt, "number");
  assert.equal(normalizeEmail(" Student@Example.com "), "student@example.com");
  clearPendingEmailChange(storage);
  assert.equal(getPendingEmailChange(storage), null);
});

test("callback parser supports implicit sessions and token-hash links", () => {
  assert.deepEqual(
    readEmailChangeCallback("", "#access_token=access&refresh_token=refresh&type=email_change"),
    { type: "email_change", tokenHash: "", hasImplicitSession: true, error: "" },
  );
  assert.deepEqual(
    readEmailChangeCallback("?token_hash=hash&type=email_change"),
    { type: "email_change", tokenHash: "hash", hasImplicitSession: false, error: "" },
  );
});

test("implicit email confirmation succeeds only for the original account and requested email", async () => {
  const auth = {
    getUser: async () => ({
      data: { user: { id: "user-1", email: "STUDENT@example.com" } },
      error: null,
    }),
    verifyOtp: async () => {
      throw new Error("Implicit callbacks are processed by the SDK.");
    },
  };

  const result = await confirmEmailChange({
    auth,
    pending: { userId: "user-1", email: "student@example.com" },
    callback: readEmailChangeCallback("", "#access_token=a&refresh_token=b&type=email_change"),
  });
  assert.deepEqual(result, { verified: true, email: "STUDENT@example.com" });
});

test("token-hash callback verifies the email-change OTP before checking the active user", async () => {
  const calls = [];
  const auth = {
    verifyOtp: async (params) => {
      calls.push(["verifyOtp", params]);
      return { error: null };
    },
    getUser: async () => {
      calls.push(["getUser"]);
      return { data: { user: { id: "user-1", email: "student@example.com" } }, error: null };
    },
  };

  const result = await confirmEmailChange({
    auth,
    pending: { userId: "user-1", email: "student@example.com" },
    callback: readEmailChangeCallback("?token_hash=secret-token&type=email_change"),
  });

  assert.deepEqual(calls, [
    ["verifyOtp", { token_hash: "secret-token", type: "email_change" }],
    ["getUser"],
  ]);
  assert.equal(result.verified, true);
});

test("email confirmation rejects mismatched account identity or email", async (t) => {
  const cases = [
    {
      name: "different account",
      user: { id: "other-user", email: "student@example.com" },
      reason: "account_mismatch",
    },
    {
      name: "different email",
      user: { id: "user-1", email: "other@example.com" },
      reason: "email_mismatch",
    },
  ];

  for (const item of cases) {
    await t.test(item.name, async () => {
      const result = await confirmEmailChange({
        auth: {
          getUser: async () => ({ data: { user: item.user }, error: null }),
        },
        pending: { userId: "user-1", email: "student@example.com" },
        callback: readEmailChangeCallback("", "#access_token=a&refresh_token=b&type=email_change"),
      });
      assert.deepEqual(result, { verified: false, reason: item.reason });
    });
  }
});

test("missing requests, incomplete links, callback errors, and invalid OTPs never succeed", async (t) => {
  await t.test("missing pending request", async () => {
    const result = await confirmEmailChange({
      auth: {},
      pending: null,
      callback: readEmailChangeCallback("", "#access_token=a&refresh_token=b&type=email_change"),
    });
    assert.deepEqual(result, { verified: false, reason: "missing_request" });
  });

  await t.test("incomplete callback", async () => {
    const result = await confirmEmailChange({
      auth: { getUser: async () => ({ data: { user: {} }, error: null }) },
      pending: { userId: "user-1", email: "student@example.com" },
      callback: readEmailChangeCallback(),
    });
    assert.deepEqual(result, { verified: false, reason: "incomplete_confirmation" });
  });

  await t.test("callback error", async () => {
    let userLookupCalled = false;
    const result = await confirmEmailChange({
      auth: { getUser: async () => { userLookupCalled = true; } },
      pending: { userId: "user-1", email: "student@example.com" },
      callback: readEmailChangeCallback("?error=access_denied"),
    });
    assert.equal(result.reason, "invalid_confirmation");
    assert.equal(userLookupCalled, false);
  });

  await t.test("invalid token hash", async () => {
    let userLookupCalled = false;
    const result = await confirmEmailChange({
      auth: {
        verifyOtp: async () => ({ error: new Error("invalid token") }),
        getUser: async () => { userLookupCalled = true; },
      },
      pending: { userId: "user-1", email: "student@example.com" },
      callback: readEmailChangeCallback("?token_hash=bad"),
    });
    assert.equal(result.reason, "invalid_confirmation");
    assert.equal(userLookupCalled, false);
  });
});

test("password reauthentication uses the SDK flow and never updates the password itself", async () => {
  let called = false;
  const result = await requestPasswordReauthentication(async () => {
    called = true;
    return { error: null };
  });
  assert.equal(called, true);
  assert.deepEqual(result, { error: null });
});

test("password update requires successful reauthentication and a nonce", async (t) => {
  await t.test("no update after failed reauthentication", async () => {
    let updateCalled = false;
    const result = await updatePasswordWithNonce({
      updatePassword: async () => { updateCalled = true; },
      password: "new-password",
      nonce: "123456",
      reauthenticationCompleted: false,
    });
    assert.ok(result.error);
    assert.equal(updateCalled, false);
  });

  await t.test("no update without nonce", async () => {
    let updateCalled = false;
    const result = await updatePasswordWithNonce({
      updatePassword: async () => { updateCalled = true; },
      password: "new-password",
      nonce: "",
      reauthenticationCompleted: true,
    });
    assert.ok(result.error);
    assert.equal(updateCalled, false);
  });

  await t.test("passes nonce to Supabase after reauthentication", async () => {
    const calls = [];
    const result = await updatePasswordWithNonce({
      updatePassword: async (...args) => {
        calls.push(args);
        return { error: null };
      },
      password: "new-password",
      nonce: "  123456  ",
      reauthenticationCompleted: true,
    });
    assert.deepEqual(calls, [["new-password", "123456"]]);
    assert.deepEqual(result, { error: null });
  });
});
