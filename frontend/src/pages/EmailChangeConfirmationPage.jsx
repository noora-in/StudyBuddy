import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import BrandLogo from "../components/BrandLogo.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import {
  clearPendingEmailChange,
  confirmEmailChange,
  getPendingEmailChange,
  readEmailChangeCallback,
} from "../services/authActions.js";
import { supabase } from "../services/supabase.js";

const callback = typeof window === "undefined"
  ? null
  : readEmailChangeCallback(window.location.search, window.location.hash);

const failureMessages = {
  missing_request: "This confirmation link cannot be matched to an email change request. Start a new request from Settings.",
  invalid_confirmation: "That email confirmation link is invalid or expired. Request a new email change from Settings.",
  incomplete_confirmation: "The confirmation link is incomplete. Open the full link from your email or request a new one from Settings.",
  unverified_session: "We couldn't verify the signed-in account. Sign in and open the confirmation link again.",
  account_mismatch: "This confirmation link belongs to a different account. Sign in to the account that requested the change.",
  email_mismatch: "The confirmed email doesn't match the pending request. No success was recorded.",
};

export default function EmailChangeConfirmationPage() {
  const { user, loading } = useAuth();
  const [result, setResult] = useState(null);
  const processed = useRef(false);

  useEffect(() => {
    if (loading || processed.current) return;
    processed.current = true;

    async function verifyConfirmation() {
      if (!supabase || !callback) {
        setResult({ verified: false, reason: "incomplete_confirmation" });
        return;
      }

      let pending = null;
      try {
        pending = getPendingEmailChange(window.localStorage);
      } catch {
        pending = null;
      }

      try {
        const verification = await confirmEmailChange({
          auth: supabase.auth,
          pending,
          callback,
        });
        if (verification.verified) {
          clearPendingEmailChange(window.localStorage);
        }
        setResult(verification);
      } catch {
        setResult({ verified: false, reason: "unverified_session" });
      }
    }

    verifyConfirmation();
  }, [loading]);

  const message = result?.verified
    ? `Your email change is confirmed. Your current account email is ${result.email}.`
    : result
      ? failureMessages[result.reason] || "We couldn't verify this email change."
      : "";

  return (
    <main className="auth-background flex min-h-screen items-center justify-center px-4 py-10">
      <section className="w-full max-w-[440px] rounded-3xl border border-slate-100 bg-white p-7 soft-shadow sm:p-9">
        <BrandLogo />
        <h1 className="mt-8 text-2xl font-semibold tracking-tight text-slate-900">
          Confirm email change
        </h1>
        {loading || !result ? (
          <p role="status" className="mt-5 text-sm text-slate-500">
            Checking your confirmation…
          </p>
        ) : result.verified ? (
          <p role="status" className="mt-5 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {message}
          </p>
        ) : (
          <p role="alert" className="mt-5 rounded-xl bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-800">
            {message}
          </p>
        )}
        <Link
          to={user ? "/settings" : "/login"}
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          {user ? "Return to Settings" : "Go to login"}
        </Link>
      </section>
    </main>
  );
}
