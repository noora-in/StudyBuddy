import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import BrandLogo from "../components/BrandLogo.jsx";
import PrimaryButton from "../components/PrimaryButton.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { getAuthErrorMessage } from "../services/authErrors.js";

export default function ResetPasswordPage() {
  const [notice, setNotice] = useState("");
  const [updated, setUpdated] = useState(false);
  const [busy, setBusy] = useState(false);
  const { updatePassword } = useAuth();
  const navigate = useNavigate();

  async function handleSubmit(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const password = String(formData.get("password") || "");
    const confirmation = String(formData.get("confirmPassword") || "");
    if (password !== confirmation) {
      setNotice("Those passwords don't match. Try again.");
      return;
    }

    setNotice("");
    setBusy(true);
    try {
      const { error } = await updatePassword(password);
      if (error) {
        setNotice(getAuthErrorMessage(error, "update-password"));
        return;
      }
      setUpdated(true);
    } catch (error) {
      setNotice(getAuthErrorMessage(error, "update-password"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-background flex min-h-screen items-center justify-center px-4 py-10">
      <section className="w-full max-w-[440px] rounded-3xl border border-slate-100 bg-white p-7 soft-shadow sm:p-9">
        <BrandLogo />
        <h1 className="mt-8 text-2xl font-semibold tracking-tight text-slate-900">Choose a new password</h1>
        <p className="mt-2 text-sm text-slate-500">Use at least 8 characters for your new password.</p>
        {updated ? (
          <div className="mt-7">
            <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              Your password has been updated.
            </p>
            <PrimaryButton type="button" onClick={() => navigate("/dashboard")} className="mt-5 w-full">
              Continue to StudyBuddy <ArrowRight size={16} />
            </PrimaryButton>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-7 space-y-5">
            <label className="block text-sm font-medium text-slate-700">
              New password
              <input type="password" name="password" autoComplete="new-password" minLength={8} required className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-4 text-sm outline-none focus:border-blue-400" />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Confirm new password
              <input type="password" name="confirmPassword" autoComplete="new-password" minLength={8} required className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-4 text-sm outline-none focus:border-blue-400" />
            </label>
            <PrimaryButton type="submit" disabled={busy} className="w-full">
              {busy ? "Updating password..." : "Update password"}
            </PrimaryButton>
            {notice && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">{notice}</p>}
          </form>
        )}
      </section>
    </main>
  );
}
