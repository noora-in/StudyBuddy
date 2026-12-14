import assert from "node:assert/strict";
import test from "node:test";

import {
  loadNotificationPreferences,
  saveNotificationPreferences,
} from "./notificationPreferences.js";

const preferences = {
  study_reminders_enabled: false,
  milestone_summaries_enabled: true,
  quiet_mode_enabled: true,
};

test("notification preferences load from the authenticated profile endpoint", async () => {
  const calls = [];
  const api = {
    get: async (...args) => {
      calls.push(["get", ...args]);
      return { data: { id: "profile-id", ...preferences } };
    },
  };

  const result = await loadNotificationPreferences(api);

  assert.deepEqual(calls, [["get", "/api/profile"]]);
  assert.deepEqual(result, preferences);
});

test("notification preference changes are saved through the profile PATCH endpoint", async () => {
  const calls = [];
  const api = {
    patch: async (...args) => {
      calls.push(["patch", ...args]);
      return { data: { id: "profile-id", ...preferences } };
    },
  };

  const result = await saveNotificationPreferences(api, preferences);

  assert.deepEqual(calls, [["patch", "/api/profile", preferences]]);
  assert.deepEqual(result, preferences);
});

test("invalid profile responses and API failures are surfaced to the page", async (t) => {
  await t.test("rejects incomplete preference data", async () => {
    await assert.rejects(
      loadNotificationPreferences({
        get: async () => ({ data: { study_reminders_enabled: true } }),
      }),
      { code: "INVALID_NOTIFICATION_PREFERENCES" },
    );
  });

  await t.test("propagates profile endpoint failures", async () => {
    const failure = new Error("profile request failed");
    await assert.rejects(
      saveNotificationPreferences({
        patch: async () => { throw failure; },
      }, preferences),
      (error) => error === failure,
    );
  });
});
