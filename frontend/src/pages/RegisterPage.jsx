import { ArrowLeft, ArrowRight } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import BrandLogo from "../components/BrandLogo.jsx";
import PrimaryButton from "../components/PrimaryButton.jsx";
import SupabaseConfigNotice from "../components/SupabaseConfigNotice.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { getAuthErrorMessage } from "../services/authErrors.js";

export default function RegisterPage() {
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const { signUp } = useAuth();
  const navigate = useNavigate();

  async function handleSubmit(event) {
    event.preventDefault();
    setNotice("");
    const formData = new FormData(event.currentTarget);
    const fullName = String(formData.get("name") || "").trim();
    const email = String(formData.get("email") || "").trim();
    const password = String(formData.get("password") || "");
    const confirmPassword = String(formData.get("confirmPassword") || "");

    if (fullName.length < 2) {
      setNotice("Enter your full name.");
      return;
    }
    if (password !== confirmPassword) {
      setNotice("Those passwords don't match. Try again.");
      return;
    }

    setBusy(true);
    try {
      const { data, error } = await signUp(fullName, email, password);
      if (error) {
        setNotice(getAuthErrorMessage(error, "sign-up"));
        return;
      }
      if (data.user?.identities?.length === 0) {
        setNotice("An account with this email already exists. Try logging in instead.");
        return;
      }
      if (data.session) {
        navigate("/dashboard", { replace: true });
        return;
      }
      setNotice("Check your inbox and confirm your email. The link will bring you back here to log in.");
    } catch (error) {
      setNotice(getAuthErrorMessage(error, "sign-up"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-background flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-[460px]">
        <Link to="/" className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-slate-800">
          <ArrowLeft size={16} /> Back to home
        </Link>
        <section className="rounded-3xl border border-slate-100 bg-white p-7 soft-shadow sm:p-9">
          <BrandLogo />
          <h1 className="mt-8 text-2xl font-semibold tracking-tight text-slate-900">Create your account</h1>
          <p className="mt-2 text-sm text-slate-500">Create an account to get started.</p>
          <SupabaseConfigNotice />
          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <label className="block text-sm font-medium text-slate-700">
              Full name
              <input name="name" autoComplete="name" required maxLength={120} placeholder="Your full name" className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-4 text-sm outline-none placeholder:text-slate-400 focus:border-blue-400" />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Email address
              <input type="email" name="email" autoComplete="email" required placeholder="you@example.com" className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-4 text-sm outline-none placeholder:text-slate-400 focus:border-blue-400" />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Password
              <input type="password" name="password" autoComplete="new-password" minLength={8} required placeholder="At least 8 characters" className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-4 text-sm outline-none placeholder:text-slate-400 focus:border-blue-400" />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Confirm password
              <input type="password" name="confirmPassword" autoComplete="new-password" minLength={8} required placeholder="Enter your password again" className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-4 text-sm outline-none placeholder:text-slate-400 focus:border-blue-400" />
            </label>
            <PrimaryButton type="submit" disabled={busy} className="mt-2 w-full">
              {busy ? "Creating account..." : "Create account"} <ArrowRight size={16} />
            </PrimaryButton>
            {notice && <p role="status" className="rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-800">{notice}</p>}
          </form>
          <p className="mt-6 text-center text-sm text-slate-500">
            Already have an account?{" "}
            <Link to="/login" className="font-semibold text-blue-600 hover:text-blue-700">Log in</Link>
          </p>
        </section>
      </div>
    </main>
  );
}
