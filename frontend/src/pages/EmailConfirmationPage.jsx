import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import BrandLogo from "../components/BrandLogo.jsx";
import { useAuth } from "../context/AuthContext.jsx";

export default function EmailConfirmationPage() {
  const { user, loading, signOutLocally } = useAuth();
  const navigate = useNavigate();
  const handled = useRef(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (loading || handled.current) return;
    handled.current = true;

    const query = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    if (query.has("error") || query.has("error_description") || hash.has("error")) {
      navigate("/login?confirmation=error", { replace: true });
      return;
    }

    async function finishConfirmation() {
      if (user) {
        const { error } = await signOutLocally();
        if (error) {
          setNotice("Your email was confirmed, but we couldn't finish signing you out. Log out from your account settings, then sign in.");
          return;
        }
      }

      navigate("/login?confirmation=success", { replace: true });
    }

    finishConfirmation().catch(() => {
      setNotice("We couldn't finish confirming your email. Please try the confirmation link again or request a new one.");
    });
  }, [loading, navigate, signOutLocally, user]);

  return (
    <main className="auth-background flex min-h-screen items-center justify-center px-4 py-10">
      <section className="w-full max-w-[440px] rounded-3xl border border-slate-100 bg-white p-7 soft-shadow sm:p-9">
        <BrandLogo />
        <h1 className="mt-8 text-2xl font-semibold tracking-tight text-slate-900">Confirming your email</h1>
        <p className="mt-2 text-sm text-slate-500">One moment while we finish setting up your account.</p>
        {notice ? (
          <div className="mt-6">
            <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-800">
              {notice}
            </p>
            {user && (
              <Link to="/settings" className="mt-4 inline-block text-sm font-semibold text-blue-600 hover:text-blue-700">
                Open account settings
              </Link>
            )}
          </div>
        ) : (
          <p role="status" className="mt-6 rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-800">
            Checking your confirmation…
          </p>
        )}
      </section>
    </main>
  );
}
