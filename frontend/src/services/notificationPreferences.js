export const DEFAULT_NOTIFICATION_PREFERENCES = {
  study_reminders_enabled: true,
  milestone_summaries_enabled: true,
  quiet_mode_enabled: false,
};

const preferenceFields = Object.keys(DEFAULT_NOTIFICATION_PREFERENCES);

function assertNotificationPreferences(data) {
  if (!data || !preferenceFields.every((field) => typeof data[field] === "boolean")) {
    const error = new Error("The server returned incomplete notification settings. Please try again.");
    error.code = "INVALID_NOTIFICATION_PREFERENCES";
    throw error;
  }

  return Object.fromEntries(
    preferenceFields.map((field) => [field, data[field]]),
  );
}

export async function loadNotificationPreferences(api) {
  const { data } = await api.get("/api/profile");
  return assertNotificationPreferences(data);
}

export async function saveNotificationPreferences(api, preferences) {
  const payload = assertNotificationPreferences(preferences);
  const { data } = await api.patch("/api/profile", payload);
  return assertNotificationPreferences(data);
}
