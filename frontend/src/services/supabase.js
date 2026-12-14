import { createClient } from "@supabase/supabase-js";

const configuredSupabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const bareSupabaseHost = /^[a-z0-9-]+\.supabase\.co\/?$/i;
const supabaseUrl = configuredSupabaseUrl
  ? bareSupabaseHost.test(configuredSupabaseUrl)
    ? `https://${configuredSupabaseUrl}`
    : configuredSupabaseUrl.replace(/^(https?:)\/(?!\/)/i, "$1//")
  : "";
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

function isValidSupabaseUrl(value) {
  if (!/^https?:\/\//i.test(value)) return false;

  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && Boolean(url.hostname);
  } catch {
    return false;
  }
}

export const supabaseConfigError = !supabaseUrl || !supabaseAnonKey
  ? "Supabase settings are missing. Add the project URL and publishable key to frontend/.env.local."
  : !isValidSupabaseUrl(supabaseUrl)
    ? "The Supabase project URL is invalid. Copy the Project URL from your Supabase project settings."
    : "";

export const isSupabaseConfigured = !supabaseConfigError;

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
      },
    })
  : null;
