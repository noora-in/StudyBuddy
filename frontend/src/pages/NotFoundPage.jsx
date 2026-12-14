import { ArrowLeft } from "lucide-react";
import PrimaryButton from "../components/PrimaryButton.jsx";

export default function NotFoundPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#f7f8fc] px-5 text-center">
      <div>
        <p className="text-sm font-semibold text-blue-600">404 · Page not found</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">We couldn't find that page.</h1>
        <p className="mt-3 text-sm text-slate-500">Check the link, or head back to the home page.</p>
        <PrimaryButton to="/" className="mt-6"><ArrowLeft size={16} /> Back to home</PrimaryButton>
      </div>
    </main>
  );
}
