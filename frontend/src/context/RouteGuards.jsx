import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext.jsx";

function RouteLoading() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#f7f8fc] px-5">
      <p role="status" className="text-sm text-slate-500">Checking your account…</p>
    </main>
  );
}

export function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <RouteLoading />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return <Outlet />;
}

export function GuestOnly() {
  const { user, loading } = useAuth();

  if (loading) return <RouteLoading />;
  if (user) return <Navigate to="/dashboard" replace />;
  return <Outlet />;
}
