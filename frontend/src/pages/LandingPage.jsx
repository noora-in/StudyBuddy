import {
  ArrowRight,
  BookOpenCheck,
  BrainCircuit,
  FileText,
  Sparkles,
} from "lucide-react";
import BrandLogo from "../components/BrandLogo.jsx";
import PrimaryButton from "../components/PrimaryButton.jsx";

const features = [
  {
    icon: FileText,
    title: "All your notes in one place",
    description: "Keep class notes and study materials together, so they're easy to find when you need them.",
    color: "bg-blue-50 text-blue-600",
  },
  {
    icon: BrainCircuit,
    title: "Get help with tricky topics",
    description: "Work through confusing concepts in a dedicated space for asking questions.",
    color: "bg-violet-50 text-violet-600",
  },
  {
    icon: BookOpenCheck,
    title: "Make time for focused study",
    description: "Keep your sessions organized and build a routine that works for you.",
    color: "bg-emerald-50 text-emerald-600",
  },
];

export default function LandingPage() {
  return (
    <div className="overflow-hidden bg-white">
      <header className="page-width flex h-[76px] items-center justify-between">
        <BrandLogo />
        <nav className="hidden items-center gap-8 text-sm font-medium text-slate-500 md:flex">
          <a href="#features" className="hover:text-slate-900">Features</a>
          <a href="#how-it-works" className="hover:text-slate-900">How it works</a>
        </nav>
        <div className="flex items-center gap-2 sm:gap-4">
          <PrimaryButton to="/login" variant="secondary" className="min-h-10 border-0 px-3 sm:px-4">
            Log in
          </PrimaryButton>
          <PrimaryButton to="/register" className="min-h-10 px-4 sm:px-5">
            Get started <ArrowRight size={16} />
          </PrimaryButton>
        </div>
      </header>

      <main>
        <section className="page-width grid min-h-[600px] items-center gap-12 py-16 lg:grid-cols-[1.05fr_0.95fr] lg:py-20">
          <div className="max-w-[590px]">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-blue-100 bg-blue-50/70 px-3.5 py-2 text-xs font-semibold text-blue-700">
              <Sparkles size={14} /> Your study space, all in one place
            </div>
            <h1 className="text-[42px] font-semibold leading-[1.1] tracking-[-0.045em] text-slate-900 sm:text-6xl">
              Study better,
              <span className="block text-blue-600">without the clutter.</span>
            </h1>
            <p className="mt-6 max-w-[480px] text-base leading-7 text-slate-500 sm:text-lg sm:leading-8">
              Keep your notes, study sessions, and learning tools together. StudyBuddy gives you
              one place to stay organized and focus on what you're learning.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <PrimaryButton to="/register" className="min-h-12 px-6">
                Get started <ArrowRight size={17} />
              </PrimaryButton>
              <PrimaryButton to="/login" variant="secondary" className="min-h-12 px-6">
                Log in
              </PrimaryButton>
            </div>
            <p className="mt-4 text-xs text-slate-400">Made for the way you study.</p>
          </div>

          <div className="relative mx-auto w-full max-w-[520px]">
            <div className="absolute -left-8 top-12 size-28 rounded-full bg-violet-100/70 blur-2xl" />
            <div className="absolute -right-7 bottom-8 size-36 rounded-full bg-blue-100 blur-2xl" />
            <div className="relative rounded-[26px] border border-slate-100 bg-white p-4 soft-shadow sm:p-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Your study space</p>
                  <p className="mt-1 text-xs text-slate-400">Keep your week on track</p>
                </div>
                <span className="grid size-10 place-items-center rounded-xl bg-blue-50 text-blue-600">
                  <BookOpenCheck size={19} />
                </span>
              </div>
              <div className="mt-5 rounded-2xl bg-[#f7f8fc] p-4 sm:p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium text-slate-500">This week</p>
                    <p className="mt-1 text-xl font-semibold text-slate-900">Your week at a glance</p>
                  </div>
                  <span className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-slate-500">
                    Weekly plan
                  </span>
                </div>
                <div className="mt-6 flex h-28 items-end justify-between gap-2" aria-label="Illustrative study activity">
                  {[34, 52, 42, 78, 60, 92, 48].map((height, index) => (
                    <div key={index} className="flex h-full flex-1 flex-col justify-end">
                      <div
                        className={`rounded-t-md ${index === 5 ? "bg-blue-600" : "bg-blue-200"}`}
                        style={{ height: `${height}%` }}
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex justify-between text-[10px] text-slate-400">
                  {["M", "T", "W", "T", "F", "S", "S"].map((day, index) => (
                    <span key={index} className="flex-1 text-center">{day}</span>
                  ))}
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-slate-100 p-4">
                  <span className="grid size-8 place-items-center rounded-lg bg-violet-50 text-violet-600">
                    <BrainCircuit size={17} />
                  </span>
                  <p className="mt-3 text-sm font-semibold text-slate-800">Study room</p>
                  <p className="mt-1 text-xs text-slate-400">Work through a topic</p>
                </div>
                <div className="rounded-2xl border border-slate-100 p-4">
                  <span className="grid size-8 place-items-center rounded-lg bg-emerald-50 text-emerald-600">
                    <FileText size={17} />
                  </span>
                  <p className="mt-3 text-sm font-semibold text-slate-800">Study materials</p>
                  <p className="mt-1 text-xs text-slate-400">Notes and resources together</p>
                </div>
              </div>
              <p className="mt-3 text-center text-[10px] text-slate-400">Illustrative preview · Sample workspace</p>
            </div>
          </div>
        </section>

        <section id="features" className="bg-[#f7f8fc] py-20 sm:py-24">
          <div className="page-width">
            <div className="mx-auto max-w-[560px] text-center">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-600">For your day-to-day study</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
                A place for all your study materials
              </h2>
              <p className="mt-4 text-sm leading-6 text-slate-500 sm:text-base">
                Keep your notes, ideas, and study sessions together, so it's easier to pick up where you left off.
              </p>
            </div>
            <div className="mt-12 grid gap-4 md:grid-cols-3">
              {features.map(({ icon: Icon, title, description, color }) => (
                <article key={title} className="rounded-2xl border border-slate-100 bg-white p-6 sm:p-7">
                  <span className={`grid size-11 place-items-center rounded-xl ${color}`}>
                    <Icon size={21} />
                  </span>
                  <h3 className="mt-5 text-base font-semibold text-slate-900">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-500">{description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="how-it-works" className="page-width py-20 sm:py-24">
          <div className="grid gap-12 md:grid-cols-[0.85fr_1.15fr] md:items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-600">Getting started</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
                Get set up in a few steps
              </h2>
              <p className="mt-4 text-sm leading-6 text-slate-500">
                Bring your studies together, then build a routine that works for you.
              </p>
            </div>
            <div className="space-y-3">
              {[
                ["01", "Set up your study space", "Keep the classes and materials you're working on close by."],
                ["02", "Study your way", "Review your notes and work through topics at your own pace."],
                ["03", "Pick up where you left off", "Come back to your materials whenever you're ready for another session."],
              ].map(([number, title, description]) => (
                <div key={number} className="flex gap-4 rounded-2xl border border-slate-100 p-5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-xs font-semibold text-blue-700">{number}</span>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
                    <p className="mt-1 text-sm leading-5 text-slate-500">{description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-100 bg-[#f7f8fc]">
        <div className="page-width flex flex-col gap-3 py-7 sm:flex-row sm:items-center sm:justify-between">
          <BrandLogo />
          <p className="text-xs text-slate-400">For all the things you're learning.</p>
          <p className="text-xs text-slate-400">© 2026 StudyBuddy</p>
        </div>
      </footer>
    </div>
  );
}
