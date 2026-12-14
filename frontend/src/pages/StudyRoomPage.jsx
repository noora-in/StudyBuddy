import { useEffect, useRef, useState } from "react";
import {
  BookMarked,
  Bot,
  BookOpen,
  ChevronDown,
  LoaderCircle,
  MessageSquareText,
  RotateCcw,
  Send,
} from "lucide-react";
import { Link } from "react-router-dom";
import AssistantMessage from "../components/AssistantMessage.jsx";
import PageHeading from "../components/PageHeading.jsx";
import { api } from "../services/api.js";

function getRequestError(error) {
  if (error.response?.data?.detail) return error.response.data.detail;
  if (error.code === "ECONNABORTED") {
    return "The AI service took too long to respond. Try again in a moment.";
  }
  if (error.response?.status === 401) {
    return "Your session has expired. Log in again to continue.";
  }
  return "We couldn't reach the Study Room. Check your connection and try again.";
}

export default function StudyRoomPage() {
  const [documents, setDocuments] = useState([]);
  const [selectedDocumentId, setSelectedDocumentId] = useState("");
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [pendingQuestion, setPendingQuestion] = useState("");
  const [loadingDocuments, setLoadingDocuments] = useState(true);
  const [documentError, setDocumentError] = useState("");
  const [requestError, setRequestError] = useState("");
  const messagesEndRef = useRef(null);

  useEffect(() => {
    let active = true;

    async function loadDocuments() {
      setLoadingDocuments(true);
      setDocumentError("");
      try {
        const { data } = await api.get("/api/documents");
        if (!active) return;
        const readyDocuments = data.filter(
          (document) => document.processing_status === "completed",
        );
        setDocuments(readyDocuments);
        setSelectedDocumentId((currentId) =>
          readyDocuments.some((document) => document.id === currentId) ? currentId : "",
        );
      } catch (error) {
        if (active) setDocumentError(getRequestError(error));
      } finally {
        if (active) setLoadingDocuments(false);
      }
    }

    loadDocuments();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, pendingQuestion]);

  function handleDocumentChange(event) {
    setSelectedDocumentId(event.target.value);
    setMessages([]);
    setRequestError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmedQuestion = question.trim();
    if (!trimmedQuestion || pendingQuestion) return;

    setRequestError("");
    setPendingQuestion(trimmedQuestion);
    try {
      const { data } = await api.post(
        "/api/study-room/ask",
        {
          document_id: selectedDocumentId || null,
          question: trimmedQuestion,
          history: messages.slice(-8).map(({ role, content }) => ({ role, content })),
        },
        { timeout: 35_000 },
      );
      setMessages((currentMessages) => [
        ...currentMessages,
        { role: "user", content: trimmedQuestion },
        {
          role: "assistant",
          content: data.answer,
        },
      ]);
      setQuestion("");
    } catch (error) {
      setRequestError(getRequestError(error));
    } finally {
      setPendingQuestion("");
    }
  }

  function clearChat() {
    if (pendingQuestion) return;
    setMessages([]);
    setRequestError("");
  }

  const hasDocuments = documents.length > 0;
  const canChat = !pendingQuestion;

  return (
    <>
      <PageHeading
        eyebrow="Questions about your study materials"
        title="AI Study Room"
        description="Ask a study question or select a PDF for document-grounded answers."
      />

      <section className="flex min-h-[620px] flex-col overflow-hidden rounded-2xl border border-slate-100 bg-white">
        <div className="flex flex-col gap-4 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-600">
              <BookMarked size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <label htmlFor="study-document" className="block text-xs font-medium text-slate-500">
                Study source
              </label>
              <div className="relative mt-1.5">
                <select
                  id="study-document"
                  aria-label="Select a PDF or use general study chat"
                  value={selectedDocumentId}
                  onChange={handleDocumentChange}
                  disabled={loadingDocuments || Boolean(pendingQuestion)}
                  className="h-11 w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 py-2 pl-3 pr-10 text-sm font-medium text-slate-800 outline-none transition hover:border-slate-300 focus:border-blue-400 focus:ring-4 focus:ring-blue-50 disabled:cursor-wait disabled:text-slate-400 sm:max-w-xl"
                >
                  <option value="">General study chat · no PDF</option>
                  {documents.map((document) => (
                    <option key={document.id} value={document.id}>
                      {document.file_name}{document.page_count ? ` · ${document.page_count} pages` : ""}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  size={16}
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500"
                />
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={clearChat}
            disabled={!messages.length || Boolean(pendingQuestion)}
            className="inline-flex min-h-9 items-center justify-center gap-2 self-start rounded-lg px-3 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-40 sm:self-auto"
          >
            <RotateCcw size={14} /> Clear chat
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto bg-[#fbfcfe] px-4 py-6 sm:px-6">
          {loadingDocuments && (
            <p role="status" className="m-auto inline-flex items-center gap-2 text-sm text-slate-500">
              <LoaderCircle size={16} className="animate-spin" /> Loading your documents…
            </p>
          )}

          {documentError && (
            <p role="status" className="mx-auto max-w-lg rounded-xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Your PDFs couldn't be loaded. General study chat is still available; try refreshing to select a document.
            </p>
          )}

          {!loadingDocuments && !hasDocuments && !documentError && messages.length === 0 && (
            <div className="mx-auto max-w-md text-center">
              <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-blue-50 text-blue-600">
                <BookOpen size={23} />
              </span>
              <h2 className="mt-4 text-base font-semibold text-slate-900">Study with or without a PDF</h2>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Ask a general study question now, or upload a text-based PDF to get answers grounded in your material.
              </p>
              <Link to="/documents" className="mt-4 inline-flex text-sm font-semibold text-blue-600 hover:text-blue-700">
                Go to My Documents
              </Link>
            </div>
          )}

          {!loadingDocuments && hasDocuments && messages.length === 0 && !pendingQuestion && (
            <div className="m-auto max-w-md text-center">
              <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-violet-50 text-violet-600">
                <MessageSquareText size={23} />
              </span>
              <h2 className="mt-4 text-base font-semibold text-slate-900">
                {selectedDocumentId ? "What would you like to understand?" : "Ready when you are"}
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                {selectedDocumentId
                  ? "Ask about the selected PDF for a grounded answer with page references when available."
                  : "Ask a general study question, or choose one of your PDFs above for document-grounded answers."}
              </p>
            </div>
          )}

          {messages.map((message, index) => (
            <article
              key={`${message.role}-${index}`}
              className={`flex max-w-[90%] gap-3 sm:max-w-[82%] ${
                message.role === "user" ? "ml-auto flex-row-reverse" : "mr-auto"
              }`}
            >
              <span
                className={`grid size-8 shrink-0 place-items-center rounded-full ${
                  message.role === "user"
                    ? "bg-blue-600 text-white"
                    : "bg-violet-100 text-violet-700"
                }`}
              >
                {message.role === "user" ? <span className="text-xs font-semibold">You</span> : <Bot size={16} />}
              </span>
              <div
                className={`min-w-0 rounded-2xl px-4 py-3 text-sm leading-6 ${
                  message.role === "user"
                    ? "rounded-tr-md bg-blue-600 text-white"
                    : "rounded-tl-md border border-slate-100 bg-white text-slate-700"
                }`}
              >
                {message.role === "assistant" ? (
                  <AssistantMessage content={message.content} />
                ) : (
                  <p className="whitespace-pre-wrap break-words">{message.content}</p>
                )}
              </div>
            </article>
          ))}

          {pendingQuestion && (
            <>
              <article className="ml-auto flex max-w-[90%] flex-row-reverse gap-3 sm:max-w-[82%]">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-blue-600 text-white">
                  <span className="text-xs font-semibold">You</span>
                </span>
                <p className="rounded-2xl rounded-tr-md bg-blue-600 px-4 py-3 text-sm leading-6 text-white">
                  {pendingQuestion}
                </p>
              </article>
              <p role="status" className="mr-auto inline-flex items-center gap-2 pl-11 text-sm text-slate-500">
                <LoaderCircle size={15} className="animate-spin" />
                {selectedDocumentId ? "Searching your selected PDF…" : "Putting together an answer…"}
              </p>
            </>
          )}

          {requestError && (
            <p role="alert" className="ml-11 max-w-lg rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {requestError}
            </p>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="border-t border-slate-100 p-4 sm:px-5">
          <form onSubmit={handleSubmit} className="flex items-end gap-3 rounded-xl border border-slate-200 bg-white p-2 pl-4 focus-within:border-blue-300">
            <textarea
              aria-label="Ask a study question or ask about the selected PDF"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              maxLength={1000}
              rows={1}
              disabled={!canChat}
              placeholder={
                selectedDocumentId
                  ? "Ask a question about this PDF…"
                  : "Ask a study question…"
              }
              className="max-h-32 min-h-10 min-w-0 flex-1 resize-y bg-transparent py-2 text-sm text-slate-700 outline-none placeholder:text-slate-400 disabled:cursor-not-allowed"
            />
            <button
              type="submit"
              disabled={!canChat || !question.trim()}
              aria-label="Send question"
              className="grid size-10 shrink-0 place-items-center rounded-lg bg-blue-600 text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
            >
              {pendingQuestion ? <LoaderCircle size={17} className="animate-spin" /> : <Send size={17} />}
            </button>
          </form>
          <p className="mt-2 text-center text-[11px] leading-5 text-slate-400">
            Your question and chat history are sent to Gemini. When you select a PDF, relevant excerpts are also sent. Free-tier content may be used by Google to improve its products; avoid sensitive material.
          </p>
        </div>
      </section>
    </>
  );
}
