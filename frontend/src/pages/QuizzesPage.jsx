import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock3,
  FileText,
  LoaderCircle,
  RotateCcw,
  Trash2,
  Trophy,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import PageHeading from "../components/PageHeading.jsx";
import { api } from "../services/api.js";
import { getApiErrorMessage } from "../services/apiErrors.js";
import {
  DEFAULT_STUDY_PREFERENCES,
  loadStudyPreferencesWithFallback,
  toQuizGenerationDefaults,
} from "../services/studyPreferences.js";
import { getAnsweredQuestionCount, getQuizPercentage } from "../utils/studyTools.js";

const QUESTION_COUNTS = [5, 10, 15, 20];
const DIFFICULTIES = ["easy", "medium", "hard"];
const OPTION_KEYS = ["A", "B", "C", "D"];
const DEFAULT_QUIZ_GENERATION = toQuizGenerationDefaults(DEFAULT_STUDY_PREFERENCES);

function formatDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(date);
}

function normalizeQuiz(quiz) {
  return quiz?.quiz ?? quiz;
}

function QuizResults({ attempt, onBack, onRetake }) {
  const questions = attempt.questions ?? [];
  const answers = attempt.answers ?? {};
  const correctCount = attempt.correct_count ?? attempt.score ?? 0;
  const percentage = attempt.percentage ?? getQuizPercentage(correctCount, questions.length);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft size={16} /> Back to quizzes
        </button>
        <button
          type="button"
          onClick={onRetake}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RotateCcw size={15} /> New quiz
        </button>
      </div>
      <section className="mb-6 rounded-2xl border border-slate-100 bg-white p-5 sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">Quiz results</p>
            <h2 className="mt-1 text-xl font-semibold text-slate-900">{attempt.title || "Completed quiz"}</h2>
            <p className="mt-1 text-sm text-slate-500">{attempt.source_file_name}</p>
          </div>
          <div className="flex items-center gap-3 rounded-2xl bg-blue-50 px-5 py-3">
            <Trophy className="text-blue-600" size={25} />
            <div>
              <p className="text-2xl font-bold text-slate-900">{percentage}%</p>
              <p className="text-xs text-slate-500">Final score</p>
            </div>
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Questions", questions.length],
            ["Correct", correctCount],
            ["Incorrect", attempt.incorrect_count ?? questions.length - correctCount],
            ["Completed", formatDate(attempt.submitted_at ?? attempt.created_at)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl bg-slate-50 px-4 py-3">
              <p className="text-xs text-slate-500">{label}</p>
              <p className="mt-1 text-base font-semibold text-slate-800">{value}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="space-y-4">
        {questions.map((question, index) => {
          const userAnswer = answers[index] ?? answers[String(index)] ?? null;
          const isCorrect = userAnswer === question.correct_answer;
          return (
            <article key={`${index}-${question.question}`} className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold ${isCorrect ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-6 text-slate-900">{question.question}</p>
                  {OPTION_KEYS.map((key) => (
                    <p
                      key={key}
                      className={`mt-2 rounded-lg px-3 py-2 text-sm ${
                        key === question.correct_answer
                          ? "bg-emerald-50 text-emerald-800"
                          : key === userAnswer
                            ? "bg-rose-50 text-rose-800"
                            : "text-slate-600"
                      }`}
                    >
                      <span className="mr-2 font-semibold">{key}.</span>
                      {question.options?.[key]}
                      {key === question.correct_answer && <span className="ml-2 text-xs font-semibold">Correct answer</span>}
                      {key === userAnswer && !isCorrect && <span className="ml-2 text-xs font-semibold">Your answer</span>}
                    </p>
                  ))}
                  <p className="mt-3 text-sm leading-6 text-slate-600">{question.explanation}</p>
                  {question.page_references?.length > 0 && (
                    <p className="mt-2 text-xs font-medium text-violet-700">
                      {question.page_references.map((page) => `Page ${page}`).join(" · ")}
                    </p>
                  )}
                  {!userAnswer && <p className="mt-2 text-xs font-medium text-amber-700">Not answered</p>}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

export default function QuizzesPage() {
  const [documents, setDocuments] = useState([]);
  const [history, setHistory] = useState([]);
  const [documentsLoading, setDocumentsLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [actionError, setActionError] = useState("");
  const [preferenceError, setPreferenceError] = useState("");
  const [notice, setNotice] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [difficulty, setDifficulty] = useState(DEFAULT_QUIZ_GENERATION.difficulty);
  const [questionCount, setQuestionCount] = useState(DEFAULT_QUIZ_GENERATION.questionCount);
  const userAdjustedQuizPreferences = useRef({
    difficulty: false,
    questionCount: false,
  });
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedQuiz, setGeneratedQuiz] = useState(null);
  const [answers, setAnswers] = useState({});
  const [questionIndex, setQuestionIndex] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeAttempt, setActiveAttempt] = useState(null);
  const [loadingAttemptId, setLoadingAttemptId] = useState("");
  const [deletingAttemptId, setDeletingAttemptId] = useState("");

  const readyDocuments = useMemo(
    () => documents.filter((document) => document.processing_status === "completed"),
    [documents],
  );
  const currentQuestion = generatedQuiz?.questions?.[questionIndex];
  const answeredCount = getAnsweredQuestionCount(answers);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [documentsResult, historyResult] = await Promise.all([
          api.get("/api/documents"),
          api.get("/api/quizzes/attempts"),
        ]);
        if (active) {
          setDocuments(documentsResult.data);
          setHistory(historyResult.data);
        }
      } catch (error) {
        if (active) setPageError(getApiErrorMessage(error, "Quiz information couldn't be loaded."));
      } finally {
        if (active) {
          setDocumentsLoading(false);
          setHistoryLoading(false);
        }
      }
    }
    load();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    loadStudyPreferencesWithFallback(api)
      .then(({ preferences, error }) => {
        if (!active) return;
        if (error) {
          setPreferenceError(
            getApiErrorMessage(
              error,
              "Saved quiz preferences couldn't be loaded. Using the default selections.",
            ),
          );
        }
        const defaults = toQuizGenerationDefaults(preferences);
        if (!userAdjustedQuizPreferences.current.difficulty) {
          setDifficulty(defaults.difficulty);
        }
        if (!userAdjustedQuizPreferences.current.questionCount) {
          setQuestionCount(defaults.questionCount);
        }
      });

    return () => { active = false; };
  }, []);

  function resetQuiz() {
    setGeneratedQuiz(null);
    setAnswers({});
    setQuestionIndex(0);
    setActiveAttempt(null);
    setActionError("");
    setNotice("");
  }

  async function handleGenerate(event) {
    event.preventDefault();
    if (!documentId || isGenerating) return;
    setIsGenerating(true);
    setActionError("");
    setNotice("");
    setActiveAttempt(null);
    setAnswers({});
    setQuestionIndex(0);
    try {
      const { data } = await api.post(
        "/api/quizzes/generate",
        { document_id: documentId, difficulty, question_count: questionCount },
        { timeout: 100_000 },
      );
      setGeneratedQuiz(normalizeQuiz(data));
    } catch (error) {
      setActionError(getApiErrorMessage(error, "Your quiz couldn't be generated."));
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleSubmitQuiz() {
    if (!generatedQuiz || isSubmitting) return;
    setIsSubmitting(true);
    setActionError("");
    try {
      const { data } = await api.post(
        `/api/quizzes/attempts/${generatedQuiz.attempt_id}/submit`,
        { answers },
      );
      setActiveAttempt(data);
      setHistory((items) => [data, ...items.filter((item) => item.id !== data.id)]);
      setNotice("Quiz submitted. Your results are ready.");
    } catch (error) {
      setActionError(getApiErrorMessage(error, "Your quiz couldn't be submitted."));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleOpenAttempt(id) {
    setLoadingAttemptId(id);
    setActionError("");
    setNotice("");
    try {
      const { data } = await api.get(`/api/quizzes/attempts/${id}`);
      setActiveAttempt(data);
      setGeneratedQuiz(null);
    } catch (error) {
      setActionError(getApiErrorMessage(error, "That quiz result couldn't be opened."));
    } finally {
      setLoadingAttemptId("");
    }
  }

  async function handleDeleteAttempt(attempt) {
    if (!window.confirm(`Delete "${attempt.title || "this quiz result"}"? This can't be undone.`)) return;
    setDeletingAttemptId(attempt.id);
    setActionError("");
    try {
      await api.delete(`/api/quizzes/attempts/${attempt.id}`);
      setHistory((items) => items.filter((item) => item.id !== attempt.id));
      if (activeAttempt?.id === attempt.id) setActiveAttempt(null);
      setNotice("Quiz result deleted.");
    } catch (error) {
      setActionError(getApiErrorMessage(error, "That quiz result couldn't be deleted."));
    } finally {
      setDeletingAttemptId("");
    }
  }

  const selectedDocument = readyDocuments.find((item) => item.id === documentId);

  return (
    <>
      <PageHeading
        eyebrow="Practice"
        title="Smart Quiz"
        description="Build a focused quiz from your course PDF, then review what you know."
      />

      {pageError && <p role="alert" className="mb-5 flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700"><AlertCircle size={16} />{pageError}</p>}
      {actionError && <p role="alert" className="mb-5 flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700"><AlertCircle size={16} />{actionError}</p>}
      {notice && <p role="status" className="mb-5 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><CheckCircle2 size={16} />{notice}</p>}

      {activeAttempt ? (
        <QuizResults attempt={activeAttempt} onBack={() => setActiveAttempt(null)} onRetake={resetQuiz} />
      ) : generatedQuiz ? (
        <section className="rounded-2xl border border-slate-100 bg-white p-5 sm:p-7">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">{generatedQuiz.source_file_name} · {generatedQuiz.difficulty} difficulty</p>
              <h2 className="mt-1 text-xl font-semibold text-slate-900">{generatedQuiz.title || "Your practice quiz"}</h2>
              <p className="mt-1 text-sm text-slate-500">{answeredCount} of {generatedQuiz.questions.length} answered</p>
            </div>
            <button type="button" onClick={resetQuiz} className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">Start over</button>
          </div>
          <div className="mb-5 h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${((questionIndex + 1) / generatedQuiz.questions.length) * 100}%` }} />
          </div>
          {currentQuestion && (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_220px]">
              <div>
                <p className="text-xs font-semibold text-slate-400">QUESTION {questionIndex + 1} OF {generatedQuiz.questions.length}</p>
                <h3 className="mt-2 text-lg font-semibold leading-7 text-slate-900">{currentQuestion.question}</h3>
                <div className="mt-5 space-y-3">
                  {OPTION_KEYS.map((key) => {
                    const selected = answers[questionIndex] === key;
                    return (
                      <button key={key} type="button" onClick={() => setAnswers((current) => ({ ...current, [questionIndex]: key }))} aria-pressed={selected} className={`flex w-full items-start gap-3 rounded-xl border p-4 text-left transition ${selected ? "border-blue-300 bg-blue-50" : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"}`}>
                        <span className={`grid size-7 shrink-0 place-items-center rounded-lg text-xs font-bold ${selected ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"}`}>{key}</span>
                        <span className="pt-0.5 text-sm leading-6 text-slate-700">{currentQuestion.options?.[key]}</span>
                      </button>
                    );
                  })}
                </div>
                {currentQuestion.page_references?.length > 0 && <p className="mt-4 text-xs font-medium text-violet-700">PDF reference: {currentQuestion.page_references.map((page) => `Page ${page}`).join(" · ")}</p>}
                <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
                  <button type="button" disabled={questionIndex === 0} onClick={() => setQuestionIndex((index) => index - 1)} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"><ArrowLeft size={15} /> Previous</button>
                  {questionIndex < generatedQuiz.questions.length - 1 ? (
                    <button type="button" onClick={() => setQuestionIndex((index) => index + 1)} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700">Next <ArrowRight size={15} /></button>
                  ) : (
                    <button type="button" onClick={handleSubmitQuiz} disabled={isSubmitting} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">{isSubmitting ? <LoaderCircle size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}{isSubmitting ? "Submitting…" : "Submit quiz"}</button>
                  )}
                </div>
              </div>
              <aside className="rounded-xl bg-slate-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Question review</p>
                <div className="mt-3 grid grid-cols-5 gap-2 lg:grid-cols-4">
                  {generatedQuiz.questions.map((_, index) => (
                    <button key={index} type="button" aria-label={`Go to question ${index + 1}${answers[index] ? ", answered" : ", unanswered"}`} onClick={() => setQuestionIndex(index)} className={`grid aspect-square place-items-center rounded-lg text-xs font-semibold ${questionIndex === index ? "bg-blue-600 text-white" : answers[index] ? "bg-emerald-100 text-emerald-800" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>{index + 1}</button>
                  ))}
                </div>
                <p className="mt-3 text-xs leading-5 text-slate-500">Select any number to review it. You can submit with unanswered questions.</p>
              </aside>
            </div>
          )}
        </section>
      ) : (
        <section className="mb-8 rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
          <form onSubmit={handleGenerate}>
            {preferenceError && (
              <p role="alert" className="mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
                {preferenceError}
              </p>
            )}
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
              <label className="md:col-span-2">
                <span className="text-sm font-semibold text-slate-800">Choose a processed PDF</span>
                <span className="relative mt-2 block">
                  <select value={documentId} onChange={(event) => setDocumentId(event.target.value)} disabled={documentsLoading || readyDocuments.length === 0 || isGenerating} className="h-12 w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 px-3 pr-10 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-50 disabled:opacity-60">
                    <option value="">{documentsLoading ? "Loading documents…" : "Select your PDF"}</option>
                    {readyDocuments.map((document) => <option key={document.id} value={document.id}>{document.file_name}</option>)}
                  </select>
                  <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
                </span>
              </label>
              <label>
                <span className="text-sm font-semibold text-slate-800">Difficulty</span>
                <span className="relative mt-2 block">
                  <select value={difficulty} onChange={(event) => {
                    userAdjustedQuizPreferences.current.difficulty = true;
                    setDifficulty(event.target.value);
                  }} className="h-12 w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 px-3 pr-10 text-sm capitalize text-slate-800 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-50">
                    {DIFFICULTIES.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select><ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
                </span>
              </label>
              <label>
                <span className="text-sm font-semibold text-slate-800">Questions</span>
                <span className="relative mt-2 block">
                  <select value={questionCount} onChange={(event) => {
                    userAdjustedQuizPreferences.current.questionCount = true;
                    setQuestionCount(Number(event.target.value));
                  }} className="h-12 w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 px-3 pr-10 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-50">
                    {QUESTION_COUNTS.map((count) => <option key={count} value={count}>{count} questions</option>)}
                  </select><ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
                </span>
              </label>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <p className="text-xs text-slate-400">{selectedDocument ? `Questions will be based on ${selectedDocument.file_name}.` : "Only your processed PDFs can be used."}</p>
              <button type="submit" disabled={!documentId || isGenerating || documentsLoading} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500">
                {isGenerating ? <LoaderCircle size={16} className="animate-spin" /> : <ClipboardCheck size={16} />}
                {isGenerating ? "Building your quiz…" : "Generate quiz"}
              </button>
            </div>
            {!documentsLoading && readyDocuments.length === 0 && (
              <div className="mt-4 flex items-center gap-3 rounded-xl border border-dashed border-slate-200 p-4">
                <FileText size={18} className="text-slate-400" />
                <p className="text-sm text-slate-600">No processed PDFs yet. Upload a text-based PDF before creating a quiz.</p>
              </div>
            )}
          </form>
        </section>
      )}

      {!generatedQuiz && !activeAttempt && (
        <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Quiz history</h2>
              <p className="mt-1 text-xs text-slate-400">Completed attempts saved to your account.</p>
            </div>
            <Clock3 size={18} className="text-slate-400" />
          </div>
          {historyLoading ? (
            <div className="flex items-center justify-center gap-2 px-5 py-12 text-sm text-slate-500"><LoaderCircle size={17} className="animate-spin" /> Loading your quiz history…</div>
          ) : history.length ? (
            <ul className="divide-y divide-slate-100">
              {history.map((attempt) => (
                <li key={attempt.id} className="flex flex-wrap items-center gap-3 px-5 py-4 sm:px-6">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><Trophy size={18} /></span>
                  <button type="button" onClick={() => handleOpenAttempt(attempt.id)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-sm font-semibold text-slate-800">{attempt.title || "Quiz attempt"}</span>
                    <span className="mt-1 block text-xs text-slate-500">{attempt.source_file_name} · {formatDate(attempt.submitted_at ?? attempt.created_at)}</span>
                  </button>
                  <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-700">{attempt.percentage ?? getQuizPercentage(attempt.correct_count ?? attempt.score ?? 0, attempt.question_count ?? attempt.questions?.length ?? 0)}%</span>
                  <button type="button" aria-label={`Delete ${attempt.title || "quiz attempt"}`} onClick={() => handleDeleteAttempt(attempt)} disabled={deletingAttemptId === attempt.id} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50">
                    {deletingAttemptId === attempt.id ? <LoaderCircle size={16} className="animate-spin" /> : <Trash2 size={16} />}
                  </button>
                  {loadingAttemptId === attempt.id && <span className="sr-only">Opening quiz result</span>}
                </li>
              ))}
            </ul>
          ) : (
            <div className="grid min-h-40 place-items-center px-5 py-8 text-center">
              <div><ClipboardCheck size={25} className="mx-auto text-slate-300" /><p className="mt-3 text-sm font-medium text-slate-700">Your completed quizzes will appear here</p><p className="mt-1 text-xs text-slate-400">Generate a quiz above to get started.</p></div>
            </div>
          )}
        </section>
      )}
    </>
  );
}
