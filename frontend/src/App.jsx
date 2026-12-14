import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { GuestOnly, RequireAuth } from "./context/RouteGuards.jsx";
import StudentLayout from "./layouts/StudentLayout.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import EmailChangeConfirmationPage from "./pages/EmailChangeConfirmationPage.jsx";
import EmailConfirmationPage from "./pages/EmailConfirmationPage.jsx";
import LandingPage from "./pages/LandingPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import NotFoundPage from "./pages/NotFoundPage.jsx";
import RegisterPage from "./pages/RegisterPage.jsx";
import ResetPasswordPage from "./pages/ResetPasswordPage.jsx";
import {
  ACCOUNT_SETTINGS_ROUTE,
  NOTIFICATIONS_SETTINGS_ROUTE,
  SETTINGS_ROUTE,
  STUDY_PREFERENCES_SETTINGS_ROUTE,
} from "./utils/settingsNavigation.js";

const AccountInformationPage = lazy(() => import("./pages/AccountInformationPage.jsx"));
const DocumentsPage = lazy(() => import("./pages/DocumentsPage.jsx"));
const FlashcardsPage = lazy(() => import("./pages/FlashcardsPage.jsx"));
const NotificationsPage = lazy(() => import("./pages/NotificationsPage.jsx"));
const QuizzesPage = lazy(() => import("./pages/QuizzesPage.jsx"));
const SettingsPage = lazy(() => import("./pages/SettingsPage.jsx"));
const SmartNotesPage = lazy(() => import("./pages/SmartNotesPage.jsx"));
const StudyPreferencesPage = lazy(() => import("./pages/StudyPreferencesPage.jsx"));
const StudyRoomPage = lazy(() => import("./pages/StudyRoomPage.jsx"));

function PageLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="grid min-h-56 place-items-center rounded-2xl border border-slate-100 bg-white p-6 shadow-sm"
    >
      <div className="flex items-center gap-3 text-sm font-medium text-slate-500">
        <span className="size-2 rounded-full bg-blue-500" />
        Loading your study space…
      </div>
    </div>
  );
}

function SuspendedPage({ Page }) {
  return (
    <Suspense fallback={<PageLoadingFallback />}>
      <Page />
    </Suspense>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/auth/confirm" element={<EmailConfirmationPage />} />
      <Route
        path="/auth/email-change"
        element={<EmailChangeConfirmationPage />}
      />
      <Route element={<GuestOnly />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>
      <Route element={<RequireAuth />}>
        <Route element={<StudentLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/documents" element={<SuspendedPage Page={DocumentsPage} />} />
          <Route path="/study-room" element={<SuspendedPage Page={StudyRoomPage} />} />
          <Route path="/smart-notes" element={<SuspendedPage Page={SmartNotesPage} />} />
          <Route path="/quizzes" element={<SuspendedPage Page={QuizzesPage} />} />
          <Route path="/flashcards" element={<SuspendedPage Page={FlashcardsPage} />} />
          <Route path={SETTINGS_ROUTE} element={<SuspendedPage Page={SettingsPage} />} />
          <Route
            path={ACCOUNT_SETTINGS_ROUTE}
            element={<SuspendedPage Page={AccountInformationPage} />}
          />
          <Route
            path={NOTIFICATIONS_SETTINGS_ROUTE}
            element={<SuspendedPage Page={NotificationsPage} />}
          />
          <Route
            path={STUDY_PREFERENCES_SETTINGS_ROUTE}
            element={<SuspendedPage Page={StudyPreferencesPage} />}
          />
        </Route>
        <Route path="/reset-password" element={<ResetPasswordPage />} />
      </Route>
      <Route path="/not-found" element={<NotFoundPage />} />
      <Route path="*" element={<Navigate to="/not-found" replace />} />
    </Routes>
  );
}
