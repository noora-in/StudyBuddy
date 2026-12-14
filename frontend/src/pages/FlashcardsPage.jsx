import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  FileText,
  Layers3,
  LoaderCircle,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import PageHeading from "../components/PageHeading.jsx";
import { api } from "../services/api.js";
import { getApiErrorMessage } from "../services/apiErrors.js";
import {
  DEFAULT_STUDY_PREFERENCES,
  loadStudyPreferencesWithFallback,
  toFlashcardGenerationDefaults,
} from "../services/studyPreferences.js";
import { getFlashcardProgress } from "../utils/studyTools.js";

const CARD_COUNTS = [10, 15, 20];
const DEFAULT_CARD_COUNT = toFlashcardGenerationDefaults(DEFAULT_STUDY_PREFERENCES).cardCount;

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

function normalizeSet(value) {
  return value?.flashcard_set ?? value;
}

export default function FlashcardsPage() {
  const [documents, setDocuments] = useState([]);
  const [sets, setSets] = useState([]);
  const [documentsLoading, setDocumentsLoading] = useState(true);
  const [setsLoading, setSetsLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [actionError, setActionError] = useState("");
  const [preferenceError, setPreferenceError] = useState("");
  const [notice, setNotice] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [cardCount, setCardCount] = useState(DEFAULT_CARD_COUNT);
  const userAdjustedCardCount = useRef(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [activeSet, setActiveSet] = useState(null);
  const [cardIndex, setCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [loadingSetId, setLoadingSetId] = useState("");
  const [deletingSetId, setDeletingSetId] = useState("");
  const [updatingCard, setUpdatingCard] = useState(false);

  const readyDocuments = useMemo(
    () => documents.filter((document) => document.processing_status === "completed"),
    [documents],
  );
  const cards = activeSet?.cards ?? [];
  const currentCard = cards[cardIndex];
  const progress = getFlashcardProgress(cards);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [documentsResult, setsResult] = await Promise.all([
          api.get("/api/documents"),
          api.get("/api/flashcards/sets"),
        ]);
        if (active) {
          setDocuments(documentsResult.data);
          setSets(setsResult.data);
        }
      } catch (error) {
        if (active) setPageError(getApiErrorMessage(error, "Flashcard information couldn't be loaded."));
      } finally {
        if (active) {
          setDocumentsLoading(false);
          setSetsLoading(false);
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
              "Saved flashcard preferences couldn't be loaded. Using the default selection.",
            ),
          );
        }
        if (!userAdjustedCardCount.current) {
          setCardCount(toFlashcardGenerationDefaults(preferences).cardCount);
        }
      });

    return () => { active = false; };
  }, []);

  function resetStudy() {
    setActiveSet(null);
    setCardIndex(0);
    setIsFlipped(false);
    setIsSaved(false);
    setActionError("");
    setNotice("");
  }

  async function handleGenerate(event) {
    event.preventDefault();
    if (!documentId || isGenerating) return;
    setIsGenerating(true);
    setActionError("");
    setNotice("");
    setActiveSet(null);
    setIsSaved(false);
    try {
      const { data } = await api.post(
        "/api/flashcards/generate",
        { document_id: documentId, card_count: cardCount },
        { timeout: 100_000 },
      );
      setActiveSet(normalizeSet(data));
      setCardIndex(0);
      setIsFlipped(false);
    } catch (error) {
      setActionError(getApiErrorMessage(error, "Flashcards couldn't be generated."));
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleSaveSet() {
    if (!activeSet || isSaving || isSaved) return;
    setIsSaving(true);
    setActionError("");
    try {
      const { data } = await api.post("/api/flashcards/sets", activeSet);
      const savedSet = normalizeSet(data);
      setActiveSet(savedSet);
      setSets((current) => [savedSet, ...current.filter((item) => item.id !== savedSet.id)]);
      setIsSaved(true);
      setNotice("Your flashcard set has been saved.");
    } catch (error) {
      setActionError(getApiErrorMessage(error, "This set couldn't be saved. Your generated cards are still here."));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleOpenSet(setId) {
    setLoadingSetId(setId);
    setActionError("");
    setNotice("");
    try {
      const { data } = await api.get(`/api/flashcards/sets/${setId}`);
      setActiveSet(normalizeSet(data));
      setIsSaved(true);
      setCardIndex(0);
      setIsFlipped(false);
    } catch (error) {
      setActionError(getApiErrorMessage(error, "That flashcard set couldn't be opened."));
    } finally {
      setLoadingSetId("");
    }
  }

  async function handleStatusChange(status) {
    if (!activeSet?.id || !currentCard || updatingCard) return;
    const previousStatus = currentCard.status;
    if (previousStatus === status) return;
    setUpdatingCard(true);
    setActionError("");
    const updatedCards = cards.map((card, index) => index === cardIndex ? { ...card, status } : card);
    setActiveSet((current) => ({ ...current, cards: updatedCards }));
    setSets((current) => current.map((item) => item.id === activeSet.id ? { ...item, cards: updatedCards } : item));
    try {
      const { data } = await api.patch(
        `/api/flashcards/sets/${activeSet.id}/cards/${currentCard.id}`,
        { status },
      );
      const savedSet = normalizeSet(data);
      setActiveSet(savedSet);
      setSets((current) => current.map((item) => item.id === savedSet.id ? { ...item, ...savedSet } : item));
    } catch (error) {
      setActiveSet((current) => ({
        ...current,
        cards: current.cards.map((card, index) => index === cardIndex ? { ...card, status: previousStatus } : card),
      }));
      setActionError(getApiErrorMessage(error, "Progress couldn't be saved. Please try again."));
    } finally {
      setUpdatingCard(false);
    }
  }

  async function handleDeleteSet(set) {
    if (!window.confirm(`Delete "${set.title || "this flashcard set"}"? This can't be undone.`)) return;
    setDeletingSetId(set.id);
    setActionError("");
    try {
      await api.delete(`/api/flashcards/sets/${set.id}`);
      setSets((current) => current.filter((item) => item.id !== set.id));
      if (activeSet?.id === set.id) resetStudy();
      setNotice("Flashcard set deleted.");
    } catch (error) {
      setActionError(getApiErrorMessage(error, "That flashcard set couldn't be deleted."));
    } finally {
      setDeletingSetId("");
    }
  }

  function goToCard(index) {
    setCardIndex(index);
    setIsFlipped(false);
  }

  return (
    <>
      <PageHeading
        eyebrow="Review"
        title="Flashcards"
        description="Turn your course PDFs into a study set, then track the concepts you have learned."
      />

      {pageError && <p role="alert" className="mb-5 flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700"><AlertCircle size={16} />{pageError}</p>}
      {actionError && <p role="alert" className="mb-5 flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700"><AlertCircle size={16} />{actionError}</p>}
      {notice && <p role="status" className="mb-5 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><CheckCircle2 size={16} />{notice}</p>}

      {activeSet ? (
        <section className="mb-8 rounded-2xl border border-slate-100 bg-white p-5 sm:p-7">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-violet-600">{activeSet.source_file_name}</p>
              <h2 className="mt-1 text-xl font-semibold text-slate-900">{activeSet.title || "Study set"}</h2>
            </div>
            <div className="flex items-center gap-3">
              {!isSaved && <button type="button" onClick={handleSaveSet} disabled={isSaving} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">{isSaving ? <LoaderCircle size={15} className="animate-spin" /> : <Save size={15} />}{isSaving ? "Saving…" : "Save set"}</button>}
              <button type="button" onClick={resetStudy} className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">Close set</button>
            </div>
          </div>

          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-slate-600">Card {cardIndex + 1} of {cards.length}</p>
            <p className="text-sm text-slate-500">{progress.learned} of {progress.total} learned · {progress.percentage}%</p>
          </div>
          <div className="mb-6 h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-violet-500 transition-all" style={{ width: `${progress.percentage}%` }} />
          </div>

          {currentCard && (
            <div className="mx-auto max-w-3xl">
              <button
                type="button"
                aria-label={isFlipped ? "Show flashcard question" : "Reveal flashcard answer"}
                onClick={() => setIsFlipped((flipped) => !flipped)}
                className={`flex min-h-[280px] w-full flex-col items-center justify-center rounded-3xl border p-7 text-center shadow-sm transition-colors sm:min-h-[330px] sm:p-10 ${isFlipped ? "border-violet-100 bg-violet-50/60" : "border-blue-100 bg-blue-50/50 hover:bg-blue-50"}`}
              >
                <span className="mb-5 inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-500"><RotateCcw size={13} />{isFlipped ? "ANSWER" : "QUESTION · TAP TO REVEAL"}</span>
                <span className="max-w-2xl text-lg font-semibold leading-8 text-slate-900 sm:text-xl">{isFlipped ? currentCard.back : currentCard.front}</span>
                {currentCard.page_references?.length > 0 && <span className="mt-5 text-xs font-medium text-violet-700">PDF reference: {currentCard.page_references.map((page) => `Page ${page}`).join(" · ")}</span>}
              </button>

              {isSaved && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                  <button type="button" onClick={() => handleStatusChange("needs_revision")} disabled={updatingCard} aria-pressed={currentCard.status === "needs_revision"} className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-4 text-sm font-semibold ${currentCard.status === "needs_revision" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}><X size={15} /> Needs revision</button>
                  <button type="button" onClick={() => handleStatusChange("learned")} disabled={updatingCard} aria-pressed={currentCard.status === "learned"} className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-4 text-sm font-semibold ${currentCard.status === "learned" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}><Check size={15} /> Learned</button>
                </div>
              )}
              <div className="mt-6 flex justify-between gap-3">
                <button type="button" disabled={cardIndex === 0} onClick={() => goToCard(cardIndex - 1)} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 disabled:opacity-40"><ArrowLeft size={15} /> Previous</button>
                <button type="button" disabled={cardIndex === cards.length - 1} onClick={() => goToCard(cardIndex + 1)} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 disabled:opacity-40">Next <ArrowRight size={15} /></button>
              </div>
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
            <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_220px]">
              <label>
                <span className="text-sm font-semibold text-slate-800">Choose a processed PDF</span>
                <span className="relative mt-2 block">
                  <select value={documentId} onChange={(event) => setDocumentId(event.target.value)} disabled={documentsLoading || readyDocuments.length === 0 || isGenerating} className="h-12 w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 px-3 pr-10 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-50 disabled:opacity-60">
                    <option value="">{documentsLoading ? "Loading documents…" : "Select your PDF"}</option>
                    {readyDocuments.map((document) => <option key={document.id} value={document.id}>{document.file_name}</option>)}
                  </select><ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
                </span>
                <span className="mt-2 block text-xs text-slate-400">Cards are grounded in your extracted PDF text.</span>
              </label>
              <label>
                <span className="text-sm font-semibold text-slate-800">Number of cards</span>
                <span className="relative mt-2 block">
                  <select value={cardCount} onChange={(event) => {
                    userAdjustedCardCount.current = true;
                    setCardCount(Number(event.target.value));
                  }} className="h-12 w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 px-3 pr-10 text-sm text-slate-800 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-50">
                    {CARD_COUNTS.map((count) => <option key={count} value={count}>{count} flashcards</option>)}
                  </select><ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" />
                </span>
              </label>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <p className="text-xs text-slate-400">Questions and answers are created from your selected PDF.</p>
              <button type="submit" disabled={!documentId || isGenerating || documentsLoading} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500">
                {isGenerating ? <LoaderCircle size={16} className="animate-spin" /> : <Sparkles size={16} />}
                {isGenerating ? "Creating cards…" : "Generate flashcards"}
              </button>
            </div>
            {!documentsLoading && readyDocuments.length === 0 && <div className="mt-4 flex items-center gap-3 rounded-xl border border-dashed border-slate-200 p-4"><FileText size={18} className="text-slate-400" /><p className="text-sm text-slate-600">No processed PDFs yet. Upload a text-based PDF to create flashcards.</p></div>}
          </form>
        </section>
      )}

      {!activeSet && (
        <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
            <div><h2 className="text-base font-semibold text-slate-900">Saved sets</h2><p className="mt-1 text-xs text-slate-400">Continue a study set and keep your progress.</p></div>
            <Layers3 size={18} className="text-slate-400" />
          </div>
          {setsLoading ? (
            <div className="flex items-center justify-center gap-2 px-5 py-12 text-sm text-slate-500"><LoaderCircle size={17} className="animate-spin" /> Loading your sets…</div>
          ) : sets.length ? (
            <ul className="divide-y divide-slate-100">
              {sets.map((set) => {
                const setProgress = set.cards
                  ? getFlashcardProgress(set.cards)
                  : {
                      learned: set.learned_count ?? 0,
                      total: set.card_count ?? 0,
                      percentage: set.card_count
                        ? Math.round(((set.learned_count ?? 0) / set.card_count) * 100)
                        : 0,
                    };
                return (
                  <li key={set.id} className="flex flex-wrap items-center gap-3 px-5 py-4 sm:px-6">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-700"><Layers3 size={18} /></span>
                    <button type="button" onClick={() => handleOpenSet(set.id)} className="min-w-0 flex-1 text-left">
                      <span className="block truncate text-sm font-semibold text-slate-800">{set.title || "Flashcard set"}</span>
                      <span className="mt-1 block text-xs text-slate-500">{set.source_file_name} · {set.cards?.length ?? set.card_count ?? 0} cards · {formatDate(set.updated_at ?? set.created_at)}</span>
                      <span className="mt-2 block h-1.5 max-w-xs overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-violet-500" style={{ width: `${setProgress.percentage}%` }} /></span>
                    </button>
                    <span className="text-xs font-medium text-slate-500">{setProgress.learned}/{setProgress.total} learned</span>
                    <button type="button" aria-label={`Delete ${set.title || "flashcard set"}`} onClick={() => handleDeleteSet(set)} disabled={deletingSetId === set.id} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50">{deletingSetId === set.id ? <LoaderCircle size={16} className="animate-spin" /> : <Trash2 size={16} />}</button>
                    {loadingSetId === set.id && <span className="sr-only">Opening set</span>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="grid min-h-40 place-items-center px-5 py-8 text-center">
              <div><Layers3 size={25} className="mx-auto text-slate-300" /><p className="mt-3 text-sm font-medium text-slate-700">Your saved sets will appear here</p><p className="mt-1 text-xs text-slate-400">Generate a set above and save it to keep your progress.</p></div>
            </div>
          )}
        </section>
      )}
    </>
  );
}
