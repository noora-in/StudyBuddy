import { ArrowLeft, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PageHeading from "../components/PageHeading.jsx";
import { api } from "../services/api.js";
import { getApiErrorMessage } from "../services/apiErrors.js";
import {
  DEFAULT_STUDY_PREFERENCES,
  loadStudyPreferences,
  saveStudyPreferences,
} from "../services/studyPreferences.js";
import { SETTINGS_ROUTE } from "../utils/settingsNavigation.js";

const selectClassName =
  "mt-2 h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-700 outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-50";

const preferenceFields = Object.keys(DEFAULT_STUDY_PREFERENCES);

function studyPreferencesErrorMessage(error, fallback) {
  if (error?.code === "INVALID_STUDY_PREFERENCES") return error.message;
  return getApiErrorMessage(error, fallback);
}

export default function StudyPreferencesPage() {
  const [preferences, setPreferences] = useState(DEFAULT_STUDY_PREFERENCES);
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

    loadStudyPreferences(api)
      .then((loadedPreferences) => {
        if (!active) return;
        setPreferences(loadedPreferences);
        setSavedPreferences(loadedPreferences);
      })
      .catch((error) => {
        if (active) {
          setLoadingError(
            studyPreferencesErrorMessage(
              error,
              "Your study preferences couldn't be loaded. Please try again.",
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

  const hasChanges = savedPreferences && preferenceFields.some(
    (field) => preferences[field] !== savedPreferences[field],
  );

  function updatePreference(event) {
    const { name, value } = event.target;
    setPreferences((current) => ({
      ...current,
      [name]: name === "default_quiz_difficulty" ? value : Number(value),
    }));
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
      const updatedPreferences = await saveStudyPreferences(api, preferences);
      setPreferences(updatedPreferences);
      setSavedPreferences(updatedPreferences);
      setNotice("Study preferences saved.");
    } catch (error) {
      setSaveError(
        studyPreferencesErrorMessage(
          error,
          "Your study preferences couldn't be saved. Please try again.",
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
        title="Study Preferences"
        description="Set the defaults that make your StudyBuddy study sessions feel right for you."
      />

      {loading && (
        <p role="status" className="max-w-3xl rounded-xl bg-white px-5 py-4 text-sm text-slate-500 shadow-sm">
          Loading your study preferences…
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
          <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm sm:p-7">
            <div className="grid gap-x-5 gap-y-6 sm:grid-cols-2">
              <label className="block text-sm font-medium text-slate-700">
                Default Smart Quiz question count
                <select
                  name="default_quiz_question_count"
                  value={preferences.default_quiz_question_count}
                  onChange={updatePreference}
                  disabled={saving}
                  className={selectClassName}
                >
                  {[5, 10, 15, 20].map((count) => (
                    <option key={count} value={count}>{count} questions</option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Default Smart Quiz difficulty
                <select
                  name="default_quiz_difficulty"
                  value={preferences.default_quiz_difficulty}
                  onChange={updatePreference}
                  disabled={saving}
                  className={selectClassName}
                >
                  {["Easy", "Medium", "Hard"].map((difficulty) => (
                    <option key={difficulty} value={difficulty}>{difficulty}</option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Default Flashcard set size
                <select
                  name="default_flashcard_set_size"
                  value={preferences.default_flashcard_set_size}
                  onChange={updatePreference}
                  disabled={saving}
                  className={selectClassName}
                >
                  {[10, 15, 20].map((size) => (
                    <option key={size} value={size}>{size} cards</option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-medium text-slate-700">
                Daily study goal
                <select
                  name="daily_study_goal"
                  value={preferences.daily_study_goal}
                  onChange={updatePreference}
                  disabled={saving}
                  className={selectClassName}
                >
                  {[10, 20, 30].map((goal) => (
                    <option key={goal} value={goal}>{goal} cards or quiz questions</option>
                  ))}
                </select>
                <span className="mt-1 block text-xs font-normal text-slate-400">
                  Combined target for cards and quiz questions each day.
                </span>
              </label>
            </div>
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
