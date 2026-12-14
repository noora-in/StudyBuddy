import axios from "axios";
import {
  ArrowRight,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  FileText,
  GraduationCap,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PageHeading from "../components/PageHeading.jsx";
import PrimaryButton from "../components/PrimaryButton.jsx";
import StatCard from "../components/StatCard.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { api } from "../services/api.js";
import { getApiErrorMessage } from "../services/apiErrors.js";
import {
  DEFAULT_STUDY_PREFERENCES,
  loadStudyPreferencesWithFallback,
  toDashboardStudyGoal,
} from "../services/studyPreferences.js";
import { getQuizStats } from "../utils/studyTools.js";
import { getDisplayName } from "../utils/user.js";

const quickActions = [
  { title: "Open your library", description: "See your study materials", to: "/documents", icon: FileText, color: "bg-blue-50 text-blue-600" },
  { title: "Visit the study room", description: "Work through a topic", to: "/study-room", icon: BrainCircuit, color: "bg-violet-50 text-violet-600" },
  { title: "Browse quizzes", description: "Visit your practice space", to: "/quizzes", icon: BookOpen, color: "bg-emerald-50 text-emerald-600" },
];

function BackendStatus() {
  const [status, setStatus] = useState("checking");

  useEffect(() => {
    const controller = new AbortController();
    api
      .get("/health", { signal: controller.signal })
      .then(({ data }) => {
        setStatus(data.status === "healthy" ? "connected" : "disconnected");
      })
      .catch((error) => {
        if (!axios.isCancel(error)) setStatus("disconnected");
      });

    return () => controller.abort();
  }, []);

  const connected = status === "connected";
  const label = status === "checking" ? "Checking connection" : connected ? "Connected" : "Disconnected";

  return (
    <div
      role="status"
      aria-label={`Backend status: ${label}`}
      className="inline-flex items-center gap-2 rounded-full border border-slate-100 bg-white px-3 py-2 text-xs font-medium text-slate-600"
    >
      <span className={`size-2 rounded-full ${status === "checking" ? "bg-amber-400" : connected ? "bg-emerald-500" : "bg-rose-500"}`} />
      Backend {label}
    </div>
  );
}

function formatDocumentDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date);
}

export default function DashboardPage() {
  const { user, profile } = useAuth();
  const [documents, setDocuments] = useState([]);
  const [documentsLoading, setDocumentsLoading] = useState(true);
  const [documentsError, setDocumentsError] = useState("");
  const [quizAttempts, setQuizAttempts] = useState([]);
  const [quizzesLoading, setQuizzesLoading] = useState(true);
  const [quizzesError, setQuizzesError] = useState("");
  const [dailyStudyGoal, setDailyStudyGoal] = useState(
    toDashboardStudyGoal(DEFAULT_STUDY_PREFERENCES),
  );
  const [studyGoalUsingFallback, setStudyGoalUsingFallback] = useState(false);
  const { completed: completedQuizCount, averageScore } = getQuizStats(quizAttempts);
  const today = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date());

  useEffect(() => {
    const controller = new AbortController();
    async function loadDashboard() {
      const [documentsResult, quizzesResult] = await Promise.allSettled([
        api.get("/api/documents", { signal: controller.signal }),
        api.get("/api/quizzes/attempts", { signal: controller.signal }),
      ]);
      if (controller.signal.aborted) return;

      if (documentsResult.status === "fulfilled") {
        setDocuments(documentsResult.value.data);
      } else if (!axios.isCancel(documentsResult.reason)) {
        setDocumentsError(
          getApiErrorMessage(documentsResult.reason, "Your documents couldn't be loaded."),
        );
      }
      setDocumentsLoading(false);

      if (quizzesResult.status === "fulfilled") {
        setQuizAttempts(quizzesResult.value.data);
      } else if (!axios.isCancel(quizzesResult.reason)) {
        setQuizzesError(
          getApiErrorMessage(quizzesResult.reason, "Your completed quizzes couldn't be loaded."),
        );
      }
      setQuizzesLoading(false);
    }

    loadDashboard();
    return () => controller.abort();
  }, [user.id]);

  useEffect(() => {
    let active = true;
    loadStudyPreferencesWithFallback(api).then(({ preferences, error }) => {
      if (!active) return;
      setDailyStudyGoal(toDashboardStudyGoal(preferences));
      setStudyGoalUsingFallback(Boolean(error));
    });

    return () => {
      active = false;
    };
  }, [user.id]);

  return (
    <>
      <PageHeading
        eyebrow={today}
        title={`Welcome back, ${getDisplayName(user, profile)}`}
        description="Ready to pick up where you left off?"
        action={<BackendStatus />}
      />

      <div className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          label="Total documents"
          value={documentsLoading ? "…" : String(documents.length)}
          note={documentsLoading ? "Loading your documents" : documents.length === 1 ? "1 uploaded PDF" : `${documents.length} uploaded PDFs`}
          icon={FileText}
          tone="blue"
        />
        <StatCard
          label="Quizzes completed"
          value={quizzesLoading ? "…" : quizzesError ? "—" : String(completedQuizCount)}
          note={quizzesLoading ? "Loading quiz history" : quizzesError ? "Quiz history unavailable" : completedQuizCount === 1 ? "1 completed attempt" : `${completedQuizCount} completed attempts`}
          icon={CheckCircle2}
          tone="violet"
        />
        <StatCard
          label="Average score"
          value={quizzesLoading ? "…" : quizzesError || averageScore === null ? "—" : `${averageScore}%`}
          note={quizzesLoading ? "Loading quiz scores" : quizzesError ? "Quiz scores unavailable" : averageScore === null ? "Complete a quiz to see your average" : "Across completed quizzes"}
          icon={GraduationCap}
          tone="amber"
        />
      </div>

      <section className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-violet-100 bg-violet-50/50 p-5 sm:px-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-violet-600">Study Preferences</p>
          <p className="mt-1 text-base font-semibold text-slate-900">
            Daily goal: {dailyStudyGoal} cards/quizzes
          </p>
          {studyGoalUsingFallback && (
            <p className="mt-1 text-xs text-slate-500">
              Saved preferences are unavailable; showing the default goal.
            </p>
          )}
        </div>
        <Link
          to="/settings/study-preferences"
          className="text-sm font-semibold text-violet-700 transition-colors hover:text-violet-900"
        >
          Edit preferences
        </Link>
      </section>

      <section className="mb-8 rounded-2xl border border-blue-100 bg-blue-50/60 p-5 sm:flex sm:items-center sm:justify-between sm:px-7">
        <div className="flex gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-blue-600">
            <Sparkles size={20} />
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-900">What would you like to study today?</p>
            <p className="mt-1 text-sm text-slate-500">Jump back into a topic or choose something new.</p>
          </div>
        </div>
        <PrimaryButton to="/study-room" className="mt-4 shrink-0 sm:ml-4 sm:mt-0">
          Go to study room <ArrowRight size={16} />
        </PrimaryButton>
      </section>

      <section className="mb-8">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Quick actions</h2>
          <span className="text-xs text-slate-400">A few useful places to start</span>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {quickActions.map(({ title, description, to, icon: Icon, color }) => (
            <Link key={to} to={to} className="group flex items-center gap-4 rounded-2xl border border-slate-100 bg-white p-4 transition-colors hover:border-blue-100 hover:bg-blue-50/30">
              <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${color}`}><Icon size={20} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-slate-800">{title}</span>
                <span className="mt-1 block text-xs text-slate-400">{description}</span>
              </span>
              <ArrowRight size={16} className="text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600" />
            </Link>
          ))}
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
        <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Recent documents</h2>
              <p className="mt-1 text-xs text-slate-400">Your latest uploads</p>
            </div>
            <Link to="/documents" className="text-xs font-semibold text-blue-600 hover:text-blue-700">View all</Link>
          </div>
          {documentsError ? (
            <p role="alert" className="text-sm text-rose-600">{documentsError}</p>
          ) : documentsLoading ? (
            <p className="text-sm text-slate-400">Loading your documents…</p>
          ) : documents.length === 0 ? (
            <p className="text-sm text-slate-400">Your uploaded PDFs will show up here.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {documents.slice(0, 4).map((document) => (
                <div key={document.id} className="flex items-center gap-3 py-3.5 first:pt-0 last:pb-0">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600"><FileText size={18} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-800">{document.file_name}</p>
                    <p className="mt-1 text-xs text-slate-400">
                      {document.page_count == null ? "Pages not processed" : `${document.page_count} ${document.page_count === 1 ? "page" : "pages"}`}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-slate-400">{formatDocumentDate(document.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Recent activity</h2>
              <p className="mt-1 text-xs text-slate-400">Your latest completed quizzes</p>
            </div>
            <Link to="/quizzes" className="shrink-0 text-xs font-semibold text-blue-600 hover:text-blue-700">View all</Link>
          </div>
          {quizzesError ? (
            <p role="alert" className="text-sm text-rose-600">{quizzesError}</p>
          ) : quizzesLoading ? (
            <p className="text-sm text-slate-400">Loading quiz history…</p>
          ) : quizAttempts.length === 0 ? (
            <div className="flex min-h-28 items-center gap-3 text-sm text-slate-500">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-slate-50 text-slate-500"><CheckCircle2 size={16} /></span>
              Completed quizzes will show up here.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {quizAttempts.slice(0, 4).map((attempt) => (
                <li key={attempt.id} className="flex items-center gap-3 py-3.5 first:pt-0 last:pb-0">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-violet-50 text-violet-600"><GraduationCap size={17} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-800">{attempt.title}</p>
                    <p className="mt-1 truncate text-xs text-slate-400">{attempt.source_file_name} · {formatDocumentDate(attempt.submitted_at)}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">{Math.round(Number(attempt.percentage))}%</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
