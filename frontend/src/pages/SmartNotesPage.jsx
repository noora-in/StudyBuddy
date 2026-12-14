import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  FileText,
  GraduationCap,
  Lightbulb,
  LoaderCircle,
  List,
  NotebookPen,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AssistantMessage from "../components/AssistantMessage.jsx";
import PageHeading from "../components/PageHeading.jsx";
import { api } from "../services/api.js";
import { getApiErrorMessage } from "../services/apiErrors.js";

const NOTE_TYPES = [
  {
    id: "complete",
    label: "Complete notes",
    description: "A full set of notes with all key sections.",
    icon: BookOpen,
  },
  {
    id: "chapter_summary",
    label: "Chapter summaries",
    description: "Summaries organized by the PDF's chapters.",
    icon: List,
  },
  {
    id: "important_topics",
    label: "Important topics",
    description: "Core concepts, terms, and explanations.",
    icon: Lightbulb,
  },
  {
    id: "exam_prep",
    label: "Exam preparation",
    description: "Key ideas and practice exam questions.",
    icon: GraduationCap,
  },
  {
    id: "quick_revision",
    label: "Quick revision",
    description: "A concise set of points to review.",
    icon: Sparkles,
  },
];

const PROCESSING_LABELS = {
  uploading: "Uploading",
  processing: "Processing",
  completed: "Ready",
  failed: "Needs attention",
};

const PROCESSING_STYLES = {
  uploading: "bg-blue-50 text-blue-700",
  processing: "bg-amber-50 text-amber-700",
  completed: "bg-emerald-50 text-emerald-700",
  failed: "bg-rose-50 text-rose-700",
};

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(date);
}

function getNoteTypeLabel(noteType) {
  return NOTE_TYPES.find((type) => type.id === noteType)?.label ?? "Smart Notes";
}

export default function SmartNotesPage() {
  const [documents, setDocuments] = useState([]);
  const [selectedDocumentId, setSelectedDocumentId] = useState("");
  const [documentsLoading, setDocumentsLoading] = useState(true);
  const [documentsError, setDocumentsError] = useState("");
  const [noteType, setNoteType] = useState("complete");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedNote, setGeneratedNote] = useState(null);
  const [generatedTitle, setGeneratedTitle] = useState("");
  const [savedNotes, setSavedNotes] = useState([]);
  const [notesLoading, setNotesLoading] = useState(true);
  const [notesError, setNotesError] = useState("");
  const [selectedNote, setSelectedNote] = useState(null);
  const [loadingNoteId, setLoadingNoteId] = useState("");
  const [renameTitle, setRenameTitle] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingNoteId, setDeletingNoteId] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadDocuments() {
      setDocumentsLoading(true);
      setDocumentsError("");
      try {
        const { data } = await api.get("/api/documents", {
          signal: controller.signal,
        });
        if (active) setDocuments(data);
      } catch (error) {
        if (active && error.name !== "CanceledError") {
          setDocumentsError(
            getApiErrorMessage(error, "Your documents couldn't be loaded."),
          );
        }
      } finally {
        if (active) setDocumentsLoading(false);
      }
    }

    async function loadSavedNotes() {
      setNotesLoading(true);
      setNotesError("");
      try {
        const { data } = await api.get("/api/smart-notes", {
          signal: controller.signal,
        });
        if (active) setSavedNotes(data);
      } catch (error) {
        if (active && error.name !== "CanceledError") {
          setNotesError(
            getApiErrorMessage(error, "Your saved notes couldn't be loaded."),
          );
        }
      } finally {
        if (active) setNotesLoading(false);
      }
    }

    loadDocuments();
    loadSavedNotes();
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const selectedDocument = documents.find(
    (document) => document.id === selectedDocumentId,
  );
  const readyDocuments = documents.filter(
    (document) => document.processing_status === "completed",
  );

  function handleDocumentChange(event) {
    setSelectedDocumentId(event.target.value);
    setGeneratedNote(null);
    setGeneratedTitle("");
    setActionError("");
    setNotice("");
  }

  async function handleGenerate(event) {
    event.preventDefault();
    if (!selectedDocumentId || isGenerating) return;

    setIsGenerating(true);
    setActionError("");
    setNotice("");
    setGeneratedNote(null);
    setGeneratedTitle("");
    try {
      const { data } = await api.post(
        "/api/smart-notes/generate",
        {
          document_id: selectedDocumentId,
          note_type: noteType,
        },
        { timeout: 100_000 },
      );
      setGeneratedNote(data);
      setGeneratedTitle(data.title);
    } catch (error) {
      setActionError(
        getApiErrorMessage(error, "Smart Notes couldn't be generated."),
      );
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleSaveGeneratedNote() {
    if (!generatedNote || isSaving) return;

    setIsSaving(true);
    setActionError("");
    setNotice("");
    try {
      const { data } = await api.post("/api/smart-notes", {
        document_id: generatedNote.document_id,
        note_type: generatedNote.note_type,
        title: generatedTitle,
        content_markdown: generatedNote.content_markdown,
      });
      setSavedNotes((current) => [
        data,
        ...current.filter((note) => note.id !== data.id),
      ]);
      setSelectedNote(data);
      setRenameTitle(data.title);
      setGeneratedNote(null);
      setNotice("Your notes have been saved.");
    } catch (error) {
      setActionError(getApiErrorMessage(error, "Your notes couldn't be saved."));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleOpenSavedNote(noteId) {
    if (selectedNote?.id === noteId) return;

    setLoadingNoteId(noteId);
    setActionError("");
    setNotice("");
    try {
      const { data } = await api.get(`/api/smart-notes/${noteId}`);
      setSelectedNote(data);
      setRenameTitle(data.title);
    } catch (error) {
      setActionError(getApiErrorMessage(error, "That note couldn't be opened."));
    } finally {
      setLoadingNoteId("");
    }
  }

  async function handleRename(event) {
    event.preventDefault();
    if (!selectedNote || isRenaming || renameTitle.trim() === selectedNote.title) {
      return;
    }

    setIsRenaming(true);
    setActionError("");
    setNotice("");
    try {
      const { data } = await api.patch(`/api/smart-notes/${selectedNote.id}`, {
        title: renameTitle,
      });
      setSelectedNote(data);
      setRenameTitle(data.title);
      setSavedNotes((current) =>
        current.map((note) => (note.id === data.id ? { ...note, ...data } : note)),
      );
      setNotice("Your note title has been updated.");
    } catch (error) {
      setActionError(getApiErrorMessage(error, "The note couldn't be renamed."));
    } finally {
      setIsRenaming(false);
    }
  }

  async function handleDeleteNote(note) {
    if (!window.confirm(`Delete "${note.title}"? This can't be undone.`)) return;

    setDeletingNoteId(note.id);
    setActionError("");
    setNotice("");
    try {
      await api.delete(`/api/smart-notes/${note.id}`);
      setSavedNotes((current) => current.filter((item) => item.id !== note.id));
      if (selectedNote?.id === note.id) {
        setSelectedNote(null);
        setRenameTitle("");
      }
      setNotice("Your note has been deleted.");
    } catch (error) {
      setActionError(getApiErrorMessage(error, "The note couldn't be deleted."));
    } finally {
      setDeletingNoteId("");
    }
  }

  return (
    <>
      <PageHeading
        eyebrow="Study tools"
        title="Smart Notes"
        description="Turn your course PDFs into clear, organized notes you can save and revisit."
      />

      <section className="mb-7 rounded-2xl border border-slate-100 bg-white p-5 sm:p-6">
        <form onSubmit={handleGenerate}>
          <div className="grid gap-6 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            <div>
              <label
                htmlFor="smart-notes-document"
                className="block text-sm font-semibold text-slate-800"
              >
                Choose a processed PDF
              </label>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                Only your own PDFs with completed text extraction can be used.
              </p>
              <div className="relative mt-3">
                <select
                  id="smart-notes-document"
                  value={selectedDocumentId}
                  onChange={handleDocumentChange}
                  disabled={documentsLoading || readyDocuments.length === 0 || isGenerating}
                  className="h-12 w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 px-3 pr-10 text-sm font-medium text-slate-800 outline-none transition hover:border-slate-300 focus:border-blue-400 focus:ring-4 focus:ring-blue-50 disabled:cursor-not-allowed disabled:text-slate-400"
                >
                  <option value="">
                    {documentsLoading ? "Loading your PDFs…" : "Select a PDF"}
                  </option>
                  {documents.map((document) => (
                    <option
                      key={document.id}
                      value={document.id}
                      disabled={document.processing_status !== "completed"}
                    >
                      {document.file_name} ·{" "}
                      {PROCESSING_LABELS[document.processing_status] ?? "Unknown"}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  size={16}
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500"
                />
              </div>

              {selectedDocument && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                      PROCESSING_STYLES[selectedDocument.processing_status] ??
                      PROCESSING_STYLES.failed
                    }`}
                  >
                    {selectedDocument.processing_status === "completed" && (
                      <CheckCircle2 size={13} />
                    )}
                    {PROCESSING_LABELS[selectedDocument.processing_status] ?? "Unknown"}
                  </span>
                  {selectedDocument.page_count != null && (
                    <span className="text-xs text-slate-400">
                      {selectedDocument.page_count}{" "}
                      {selectedDocument.page_count === 1 ? "page" : "pages"}
                    </span>
                  )}
                </div>
              )}

              {documentsError && (
                <p role="alert" className="mt-3 text-sm text-rose-600">
                  {documentsError}
                </p>
              )}
              {!documentsLoading && !documentsError && readyDocuments.length === 0 && (
                <div className="mt-4 rounded-xl border border-dashed border-slate-200 px-4 py-4">
                  <p className="text-sm font-medium text-slate-700">
                    No processed PDFs yet
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    Upload a text-based PDF to generate notes from its contents.
                  </p>
                  <Link
                    to="/documents"
                    className="mt-3 inline-flex text-xs font-semibold text-blue-600 hover:text-blue-700"
                  >
                    Go to My Documents
                  </Link>
                </div>
              )}
            </div>

            <fieldset>
              <legend className="text-sm font-semibold text-slate-800">
                What kind of notes do you need?
              </legend>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {NOTE_TYPES.map(({ id, label, description, icon: Icon }) => {
                  const selected = noteType === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setNoteType(id)}
                      disabled={isGenerating}
                      className={`flex min-h-[72px] items-start gap-3 rounded-xl border p-3 text-left transition ${
                        selected
                          ? "border-blue-200 bg-blue-50/70"
                          : "border-slate-100 bg-white hover:border-slate-200 hover:bg-slate-50"
                      } disabled:cursor-wait disabled:opacity-70`}
                    >
                      <span
                        className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ${
                          selected
                            ? "bg-white text-blue-600"
                            : "bg-slate-50 text-slate-500"
                        }`}
                      >
                        <Icon size={16} />
                      </span>
                      <span>
                        <span className="block text-xs font-semibold text-slate-800">
                          {label}
                        </span>
                        <span className="mt-1 block text-[11px] leading-4 text-slate-500">
                          {description}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <p className="text-xs text-slate-400">
              The selected PDF text is sent to Gemini to prepare your notes.
            </p>
            <button
              type="submit"
              disabled={!selectedDocumentId || isGenerating}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            >
              {isGenerating ? (
                <LoaderCircle size={16} className="animate-spin" />
              ) : (
                <Sparkles size={16} />
              )}
              {isGenerating ? "Preparing notes…" : "Generate Smart Notes"}
            </button>
          </div>
        </form>
      </section>

      {actionError && (
        <p
          role="alert"
          className="mb-5 flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          <AlertCircle size={16} /> {actionError}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="mb-5 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <CheckCircle2 size={16} /> {notice}
        </p>
      )}

      {isGenerating && (
        <div
          role="status"
          className="mb-7 flex items-center gap-3 rounded-2xl border border-blue-100 bg-blue-50/60 px-5 py-4 text-sm text-blue-800"
        >
          <LoaderCircle size={18} className="animate-spin" />
          Reviewing the PDF and organizing your notes. This can take a little while.
        </div>
      )}

      {generatedNote && (
        <section className="mb-8 overflow-hidden rounded-2xl border border-slate-100 bg-white">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-medium text-violet-600">
                {getNoteTypeLabel(generatedNote.note_type)} · {generatedNote.source_file_name}
              </p>
              <label htmlFor="generated-note-title" className="sr-only">
                Note title
              </label>
              <input
                id="generated-note-title"
                value={generatedTitle}
                onChange={(event) => setGeneratedTitle(event.target.value)}
                maxLength={200}
                className="mt-1 w-full border-0 p-0 text-lg font-semibold text-slate-900 outline-none focus:ring-0"
              />
            </div>
            <button
              type="button"
              onClick={handleSaveGeneratedNote}
              disabled={isSaving || !generatedTitle.trim()}
              className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            >
              {isSaving ? (
                <LoaderCircle size={16} className="animate-spin" />
              ) : (
                <Save size={16} />
              )}
              {isSaving ? "Saving…" : "Save notes"}
            </button>
          </div>
          <div className="max-w-none px-5 py-6 sm:px-7">
            <AssistantMessage content={generatedNote.content_markdown} />
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white">
        <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
          <h2 className="text-base font-semibold text-slate-900">Saved notes</h2>
          <p className="mt-1 text-xs text-slate-400">
            Your notes are private to your account.
          </p>
        </div>
        <div className="grid min-h-[300px] lg:grid-cols-[minmax(250px,0.35fr)_minmax(0,0.65fr)]">
          <div className="border-b border-slate-100 p-3 lg:border-b-0 lg:border-r">
            {notesError && (
              <p role="alert" className="m-2 text-sm text-rose-600">
                {notesError}
              </p>
            )}
            {notesLoading ? (
              <p role="status" className="p-3 text-sm text-slate-500">
                Loading saved notes…
              </p>
            ) : savedNotes.length === 0 ? (
              <div className="p-4 text-center">
                <NotebookPen size={22} className="mx-auto text-slate-300" />
                <p className="mt-3 text-sm font-medium text-slate-700">
                  Nothing saved yet
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-400">
                  Generate notes above, then save them here.
                </p>
              </div>
            ) : (
              <ul className="space-y-1">
                {savedNotes.map((note) => (
                  <li key={note.id}>
                    <div
                      className={`flex items-center gap-2 rounded-xl p-2 ${
                        selectedNote?.id === note.id
                          ? "bg-blue-50"
                          : "hover:bg-slate-50"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenSavedNote(note.id)}
                        disabled={loadingNoteId === note.id}
                        className="min-w-0 flex-1 text-left"
                      >
                        <span className="block truncate text-sm font-medium text-slate-800">
                          {loadingNoteId === note.id ? "Opening…" : note.title}
                        </span>
                        <span className="mt-1 block truncate text-[11px] text-slate-400">
                          {getNoteTypeLabel(note.note_type)} · {formatDate(note.created_at)}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${note.title}`}
                        disabled={deletingNoteId === note.id}
                        onClick={() => handleDeleteNote(note)}
                        className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                      >
                        {deletingNoteId === note.id ? (
                          <LoaderCircle size={15} className="animate-spin" />
                        ) : (
                          <Trash2 size={15} />
                        )}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="min-w-0 p-5 sm:p-6">
            {!selectedNote ? (
              <div className="grid min-h-[250px] place-items-center text-center">
                <div>
                  <FileText size={25} className="mx-auto text-slate-300" />
                  <p className="mt-3 text-sm font-medium text-slate-700">
                    Open a saved note to read it
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Select a note from your library.
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="mb-5 border-b border-slate-100 pb-4">
                  <form
                    onSubmit={handleRename}
                    className="flex flex-col gap-2 sm:flex-row"
                  >
                    <label htmlFor="saved-note-title" className="sr-only">
                      Rename saved note
                    </label>
                    <input
                      id="saved-note-title"
                      value={renameTitle}
                      onChange={(event) => setRenameTitle(event.target.value)}
                      maxLength={200}
                      className="min-h-10 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-800 outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-50"
                    />
                    <button
                      type="submit"
                      disabled={
                        isRenaming ||
                        !renameTitle.trim() ||
                        renameTitle.trim() === selectedNote.title
                      }
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isRenaming && <LoaderCircle size={14} className="animate-spin" />}
                      Rename
                    </button>
                  </form>
                  <p className="mt-2 text-xs text-slate-400">
                    {getNoteTypeLabel(selectedNote.note_type)} · {selectedNote.source_file_name}
                    {selectedNote.document_id ? "" : " · Original PDF has been removed"}
                  </p>
                </div>
                <AssistantMessage content={selectedNote.content_markdown} />
              </>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
