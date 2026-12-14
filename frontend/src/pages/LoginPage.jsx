import { ArrowLeft, ArrowRight } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import BrandLogo from "../components/BrandLogo.jsx";
import PrimaryButton from "../components/PrimaryButton.jsx";
import SupabaseConfigNotice from "../components/SupabaseConfigNotice.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { getAuthErrorMessage } from "../services/authErrors.js";

export default function LoginPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const confirmation = new URLSearchParams(location.search).get("confirmation");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState(
    confirmation === "success"
      ? "Your email is confirmed. Please log in."
      : confirmation === "error"
        ? "That confirmation link is invalid or expired. Request a new one and try again."
        : "",
  );
  const [busy, setBusy] = useState(false);
  const { signIn, sendPasswordReset } = useAuth();

  async function handleSubmit(event) {
    event.preventDefault();
    setNotice("");
    setBusy(true);
    try {
      const { error } = await signIn(email.trim(), password);
      if (error) {
        setNotice(getAuthErrorMessage(error, "sign-in"));
        return;
      }
      navigate(location.state?.from?.pathname || "/dashboard", { replace: true });
    } catch (error) {
      setNotice(getAuthErrorMessage(error, "sign-in"));
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordReset() {
    setNotice("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setNotice("Enter your email address above, then choose forgot password.");
      return;
    }

    setBusy(true);
    try {
      const { error } = await sendPasswordReset(email.trim());
      if (error) {
        setNotice(getAuthErrorMessage(error, "reset"));
        return;
      }
      setNotice("If there's an account for that email, we'll send a reset link shortly.");
    } catch (error) {
      setNotice(getAuthErrorMessage(error, "reset"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-background flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-[440px]">
        <Link to="/" className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-slate-800">
          <ArrowLeft size={16} /> Back to home
        </Link>
        <section className="rounded-3xl border border-slate-100 bg-white p-7 soft-shadow sm:p-9">
          <BrandLogo />
          <h1 className="mt-8 text-2xl font-semibold tracking-tight text-slate-900">Good to see you again</h1>
          <p className="mt-2 text-sm text-slate-500">Sign in to pick up where you left off.</p>
          <SupabaseConfigNotice />
          <form onSubmit={handleSubmit} className="mt-7 space-y-5">
            <label className="block text-sm font-medium text-slate-700">
              Email address
              <input
                type="email"
                name="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none placeholder:text-slate-400 focus:border-blue-400"
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Password
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none placeholder:text-slate-400 focus:border-blue-400"
              />
            </label>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={handlePasswordReset}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 disabled:opacity-50"
              >
                Forgot password?
              </button>
            </div>
            <PrimaryButton type="submit" disabled={busy} className="w-full">
              {busy ? "Signing in..." : "Log in"} <ArrowRight size={16} />
            </PrimaryButton>
            {notice && <p role="status" className="rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-800">{notice}</p>}
          </form>
          <p className="mt-6 text-center text-sm text-slate-500">
            New to StudyBuddy?{" "}
            <Link to="/register" className="font-semibold text-blue-600 hover:text-blue-700">Create an account</Link>
          </p>
        </section>
        <p className="mt-6 text-center text-xs text-slate-400">Your study space is right where you left it.</p>
      </div>
    </main>
  );
}
