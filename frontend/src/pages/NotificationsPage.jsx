import { ArrowLeft, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PageHeading from "../components/PageHeading.jsx";
import { api } from "../services/api.js";
import { getApiErrorMessage } from "../services/apiErrors.js";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  loadNotificationPreferences,
  saveNotificationPreferences,
} from "../services/notificationPreferences.js";
import { SETTINGS_ROUTE } from "../utils/settingsNavigation.js";

const notificationOptions = [
  {
    key: "study_reminders_enabled",
    title: "Study & revision reminders",
    description: "Get a nudge to return to your study goals and review flashcards.",
  },
  {
    key: "milestone_summaries_enabled",
    title: "Quiz & flashcard milestone summary",
    description: "See summaries when you complete quizzes or reach learning milestones.",
  },
  {
    key: "quiet_mode_enabled",
    title: "Quiet mode",
    description: "Mute non-essential reminders while keeping important account updates available.",
  },
];

function notificationErrorMessage(error, fallback) {
  if (error?.code === "INVALID_NOTIFICATION_PREFERENCES") return error.message;
  return getApiErrorMessage(error, fallback);
}

function ToggleRow({ title, description, checked, onChange, disabled }) {
  return (
    <div className="flex items-center justify-between gap-5 py-5">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        <p className="mt-1 text-sm leading-6 text-slate-500">{description}</p>
      </div>
      <label className="relative inline-flex shrink-0 cursor-pointer items-center">
        <input
          type="checkbox"
          role="switch"
          aria-label={title}
          checked={checked}
          onChange={onChange}
          disabled={disabled}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="relative h-6 w-11 rounded-full bg-slate-200 transition-colors after:absolute after:left-1 after:top-1 after:size-4 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-blue-600 peer-checked:after:translate-x-5 peer-focus-visible:outline-none peer-focus-visible:ring-4 peer-focus-visible:ring-blue-100 peer-disabled:cursor-not-allowed peer-disabled:opacity-60"
        />
      </label>
    </div>
  );
}

export default function NotificationsPage() {
  const [preferences, setPreferences] = useState(DEFAULT_NOTIFICATION_PREFERENCES);
  const [savedPreferences, setSavedPreferences] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingError, setLoadingError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadingError("");

    loadNotificationPreferences(api)
      .then((loadedPreferences) => {
        if (!active) return;
        setPreferences(loadedPreferences);
        setSavedPreferences(loadedPreferences);
      })
      .catch((error) => {
        if (active) {
          setLoadingError(
            notificationErrorMessage(
              error,
              "Your notification settings couldn't be loaded. Please try again.",
            ),
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadAttempt]);

  const hasChanges = savedPreferences && notificationOptions.some(
    ({ key }) => preferences[key] !== savedPreferences[key],
  );

  function toggleNotification(key) {
    setPreferences((current) => ({ ...current, [key]: !current[key] }));
    setSaveError("");
    setNotice("");
  }

  async function handleSave(event) {
    event.preventDefault();
    if (!hasChanges || saving) return;

    setSaving(true);
    setSaveError("");
    setNotice("");
    try {
      const updatedPreferences = await saveNotificationPreferences(api, preferences);
      setPreferences(updatedPreferences);
      setSavedPreferences(updatedPreferences);
      setNotice("Notification preferences saved.");
    } catch (error) {
      setSaveError(
        notificationErrorMessage(
          error,
          "Your notification preferences couldn't be saved. Please try again.",
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Link
        to={SETTINGS_ROUTE}
        className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-slate-500 transition-colors hover:text-blue-700"
      >
        <ArrowLeft size={16} /> Back to Settings
      </Link>
      <PageHeading
        eyebrow="Study & app settings"
        title="Notifications"
        description="Choose which learning updates and reminders you'd like to receive."
      />

      {loading && (
        <p role="status" className="max-w-3xl rounded-xl bg-white px-5 py-4 text-sm text-slate-500 shadow-sm">
          Loading your notification settings…
        </p>
      )}
      {!loading && loadingError && (
        <div className="max-w-3xl rounded-xl bg-rose-50 px-5 py-4">
          <p role="alert" className="text-sm text-rose-700">{loadingError}</p>
          <button
            type="button"
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            className="mt-3 text-sm font-semibold text-rose-700 hover:text-rose-900"
          >
            Try again
          </button>
        </div>
      )}
      {!loading && !loadingError && (
        <form onSubmit={handleSave} className="max-w-3xl">
          <section className="divide-y divide-slate-100 rounded-2xl border border-slate-100 bg-white px-5 shadow-sm sm:px-7">
            {notificationOptions.map(({ key, title, description }) => (
              <ToggleRow
                key={key}
                title={title}
                description={description}
                checked={preferences[key]}
                onChange={() => toggleNotification(key)}
                disabled={saving}
              />
            ))}
          </section>
          {saveError && (
            <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {saveError}
            </p>
          )}
          {notice && (
            <p role="status" className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
              {notice}
            </p>
          )}
          <div className="mt-5 flex justify-end">
            <button
              type="submit"
              disabled={!hasChanges || saving}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save size={16} /> {saving ? "Saving…" : "Save changes"}
            </button>
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-400">
            These preferences are saved to your profile and apply when you return to StudyBuddy.
          </p>
        </form>
      )}
    </>
  );
}
