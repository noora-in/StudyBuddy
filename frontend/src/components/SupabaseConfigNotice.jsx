import { useAuth } from "../context/AuthContext.jsx";

export default function SupabaseConfigNotice() {
  const { supabaseConfigError } = useAuth();

  if (!supabaseConfigError) return null;

  return (
    <p
      role="alert"
      className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900"
    >
      {supabaseConfigError} Restart the Vite server after updating the file.
    </p>
  );
}
