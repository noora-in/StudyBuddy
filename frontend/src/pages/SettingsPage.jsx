import {
  Bell,
  ChevronRight,
  SlidersHorizontal,
} from "lucide-react";
import { Link } from "react-router-dom";
import PageHeading from "../components/PageHeading.jsx";
import {
  NOTIFICATIONS_SETTINGS_ROUTE,
  STUDY_PREFERENCES_SETTINGS_ROUTE,
} from "../utils/settingsNavigation.js";

const settingsSections = [
  {
    title: "Notifications",
    description: "Set your study, revision, quiz, and flashcard reminders.",
    icon: Bell,
    to: NOTIFICATIONS_SETTINGS_ROUTE,
  },
  {
    title: "Study Preferences",
    description: "Choose quiz defaults, flashcard set size, and a daily study goal.",
    icon: SlidersHorizontal,
    to: STUDY_PREFERENCES_SETTINGS_ROUTE,
  },
];

export default function SettingsPage() {
  return (
    <>
      <PageHeading
        eyebrow="Your workspace"
        title="Settings"
        description="Manage your account and personalize your StudyBuddy experience."
      />

      <div className="max-w-3xl space-y-3">
        {settingsSections.map(({ title, description, icon: Icon, to }) => (
          <Link
            key={title}
            to={to}
            className="group flex min-h-24 items-center gap-4 rounded-2xl border border-slate-100 bg-white p-5 shadow-sm transition hover:border-blue-200 hover:shadow-md focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-100 sm:px-6"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600">
              <Icon size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-slate-900">{title}</span>
              <span className="mt-1 block text-sm leading-5 text-slate-500">
                {description}
              </span>
            </span>
            <ChevronRight size={19} className="shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-blue-600" />
          </Link>
        ))}
      </div>
    </>
  );
}
