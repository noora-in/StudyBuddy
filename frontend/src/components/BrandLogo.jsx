import { BookOpenCheck } from "lucide-react";
import { Link } from "react-router-dom";

export default function BrandLogo({ light = false, compact = false }) {
  return (
    <Link
      to="/"
      aria-label="StudyBuddy home"
      className={`inline-flex items-center gap-2.5 font-semibold tracking-tight ${
        light ? "text-white" : "text-slate-900"
      }`}
    >
      <span className="grid size-9 place-items-center rounded-xl bg-blue-600 text-white shadow-sm shadow-blue-200">
        <BookOpenCheck size={19} strokeWidth={2.2} />
      </span>
      {!compact && <span className="text-[17px]">StudyBuddy</span>}
    </Link>
  );
}
