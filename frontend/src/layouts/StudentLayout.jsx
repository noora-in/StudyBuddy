import { useState } from "react";
import {
  BrainCircuit,
  ChevronLeft,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Sparkles,
  Layers3,
  ClipboardCheck,
  X,
} from "lucide-react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import BrandLogo from "../components/BrandLogo.jsx";
import ProfileAvatar from "../components/ProfileAvatar.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { getDisplayName } from "../utils/user.js";
import {
  ACCOUNT_SETTINGS_ROUTE,
  isSettingsPath,
  SETTINGS_ROUTE,
} from "../utils/settingsNavigation.js";

const navigation = [
  { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
  { label: "My Documents", to: "/documents", icon: FileText },
  { label: "AI Study Room", to: "/study-room", icon: BrainCircuit },
  { label: "Smart Notes", to: "/smart-notes", icon: Sparkles },
  { label: "Smart Quiz", to: "/quizzes", icon: ClipboardCheck },
  { label: "Flashcards", to: "/flashcards", icon: Layers3 },
];

function SidebarContent({ user, profile, settingsActive, onNavigate, onLogout }) {
  return (
    <div className="flex h-full flex-col px-4 py-6">
      <div className="px-2">
        <BrandLogo />
      </div>
      <p className="mb-3 mt-10 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
        Workspace
      </p>
      <nav aria-label="Main navigation" className="space-y-1">
        {navigation.map(({ label, to, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${
                isActive
                  ? "bg-blue-50 text-blue-700"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon size={18} strokeWidth={isActive ? 2.2 : 1.8} />
                <span className="flex-1">{label}</span>
                {isActive && <span className="h-5 w-0.5 rounded-full bg-blue-600" />}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto">
        <NavLink
          to={SETTINGS_ROUTE}
          onClick={onNavigate}
          className={({ isActive }) => {
            const active = settingsActive || isActive;
            return `flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium ${
              active ? "bg-blue-50 text-blue-700" : "text-slate-500 hover:bg-slate-50"
            }`;
          }}
        >
          <Settings size={18} />
          Settings
        </NavLink>
        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="flex items-center gap-3 rounded-xl px-2 py-2">
            <Link
              to={ACCOUNT_SETTINGS_ROUTE}
              onClick={onNavigate}
              aria-label="Open account information"
              className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-1 text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-100"
            >
              <ProfileAvatar user={user} profile={profile} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-800">
                  {getDisplayName(user, profile)}
                </span>
                <span className="block text-xs text-slate-400">Student account</span>
              </span>
            </Link>
            <button
              type="button"
              aria-label="Log out"
              title="Log out"
              onClick={() => {
                onNavigate?.();
                onLogout();
              }}
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function StudentLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const location = useLocation();
  const settingsActive = isSettingsPath(location.pathname);
  const navigate = useNavigate();
  const { user, profile, signOut } = useAuth();

  async function handleLogout() {
    setLogoutError("");
    try {
      const { error } = await signOut();
      if (error) {
        setLogoutError("We couldn't log you out. Please try again.");
        return;
      }
      navigate("/login", { replace: true });
    } catch {
      setLogoutError("We couldn't log you out. Please try again.");
    }
  }

  return (
    <div className="min-h-screen bg-[#f7f8fc]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[258px] border-r border-slate-100 bg-white lg:block">
        <SidebarContent
          user={user}
          profile={profile}
          settingsActive={settingsActive}
          onLogout={handleLogout}
        />
      </aside>

      <header className="sticky top-0 z-20 flex h-[68px] items-center justify-between border-b border-slate-100 bg-white/95 px-5 backdrop-blur lg:hidden">
        <button
          type="button"
          aria-label={menuOpen ? "Close navigation" : "Open navigation"}
          onClick={() => setMenuOpen((open) => !open)}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
        >
          {menuOpen ? <X size={21} /> : <Menu size={21} />}
        </button>
        <BrandLogo />
        <span className="size-9" aria-hidden="true" />
      </header>

      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation overlay"
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 bg-slate-900/25"
          />
          <aside className="relative h-full w-[min(84vw,300px)] bg-white shadow-xl">
            <div className="absolute right-3 top-4">
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMenuOpen(false)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              >
                <ChevronLeft size={20} />
              </button>
            </div>
            <SidebarContent
              user={user}
              profile={profile}
              settingsActive={settingsActive}
              onNavigate={() => setMenuOpen(false)}
              onLogout={handleLogout}
            />
          </aside>
        </div>
      )}

      <main className="min-h-[calc(100vh-68px)] lg:ml-[258px] lg:min-h-screen">
        <div className="mx-auto max-w-[1440px] px-5 py-7 sm:px-8 sm:py-9 lg:px-10 lg:py-10">
          {logoutError && (
            <p role="alert" className="mb-5 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {logoutError}
            </p>
          )}
          <Outlet key={location.pathname} />
        </div>
      </main>
    </div>
  );
}
