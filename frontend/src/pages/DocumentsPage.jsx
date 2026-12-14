import axios from "axios";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  FolderOpen,
  LoaderCircle,
  LockKeyhole,
  Trash2,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import PageHeading from "../components/PageHeading.jsx";
import PrimaryButton from "../components/PrimaryButton.jsx";
import { api } from "../services/api.js";
import { getApiErrorMessage } from "../services/apiErrors.js";

const MAX_PDF_SIZE_BYTES = 10 * 1024 * 1024;

function formatFileSize(size) {
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
}

function ProcessingStatus({ document }) {
  const styles = {
    uploading: "bg-blue-50 text-blue-700",
    processing: "bg-amber-50 text-amber-700",
    completed: "bg-emerald-50 text-emerald-700",
    failed: "bg-rose-50 text-rose-700",
  };
  const labels = {
    uploading: "Uploading",
    processing: "Processing",
    completed: "Ready",
    failed: "Needs attention",
  };

  return (
    <div>
      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${styles[document.processing_status] || styles.failed}`}>
        {document.processing_status === "completed" ? <CheckCircle2 size={13} /> : null}
        {labels[document.processing_status] || "Unknown status"}
      </span>
      {document.processing_error && (
        <p className="mt-1 max-w-xs text-xs text-rose-600">{document.processing_error}</p>
      )}
    </div>
  );
}

export default function DocumentsPage() {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [notice, setNotice] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [deletingId, setDeletingId] = useState("");
  const [openingId, setOpeningId] = useState("");
  const [preview, setPreview] = useState(null);
  const fileInputRef = useRef(null);

  const loadDocuments = useCallback(async (signal) => {
    setListError("");
    try {
      const { data } = await api.get("/api/documents", { signal });
      setDocuments(data);
      return data;
    } catch (error) {
      if (!axios.isCancel(error)) {
        setListError(getApiErrorMessage(error, "Your documents couldn't be loaded."));
      }
      return null;
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadDocuments(controller.signal);
    return () => controller.abort();
  }, [loadDocuments]);

  function validateFile(file) {
    if (!file.name.toLowerCase().endsWith(".pdf") || file.type !== "application/pdf") {
      return "Choose a PDF file. Other file types aren't supported.";
    }
    if (file.size > MAX_PDF_SIZE_BYTES) {
      return "This file is over 10 MB. Choose a smaller PDF.";
    }
    if (file.size === 0) {
      return "This file is empty. Choose a PDF with content.";
    }
    return "";
  }

  async function handleFileChange(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setUploadError("");
    setNotice("");
    const validationError = validateFile(file);
    if (validationError) {
      setUploadError(validationError);
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const { data } = await api.post("/api/documents/upload", formData, {
        timeout: 120_000,
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            setUploadProgress(Math.round((progressEvent.loaded / progressEvent.total) * 100));
          }
        },
      });
      setNotice(`${file.name} has been uploaded successfully.`);
      if (data.processing_status === "failed") {
        setUploadError(data.processing_error || "We couldn't extract text from this PDF.");
      }
      const refreshedDocuments = await loadDocuments();
      if (!refreshedDocuments?.some((document) => document.id === data.id)) {
        setDocuments((current) => [
          data,
          ...current.filter((document) => document.id !== data.id),
        ]);
      }
      await handleViewPdf(data.id);
    } catch (error) {
      if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
        setUploadError(
          "The upload took longer than expected. The server may still have saved it; refresh your documents before trying again.",
        );
      } else {
        setUploadError(getApiErrorMessage(error, "The PDF couldn't be uploaded. Please try again."));
      }
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  }

  async function handleDelete(document) {
    if (!window.confirm(`Delete "${document.file_name}"? This will remove the PDF from your library.`)) {
      return;
    }
    setDeletingId(document.id);
    setListError("");
    setNotice("");
    try {
      await api.delete(`/api/documents/${document.id}`);
      setDocuments((current) => current.filter((item) => item.id !== document.id));
      if (preview?.documentId === document.id) setPreview(null);
      setNotice(`${document.file_name} was deleted.`);
    } catch (error) {
      setListError(getApiErrorMessage(error, "The PDF couldn't be deleted. Please try again."));
    } finally {
      setDeletingId("");
    }
  }

  async function handleViewPdf(documentId) {
    if (preview?.documentId === documentId) {
      setPreview(null);
      return;
    }

    setOpeningId(documentId);
    setListError("");
    try {
      const { data } = await api.get(`/api/documents/${documentId}/signed-url`);
      setPreview({ documentId, signedUrl: data.signed_url });
    } catch (error) {
      setListError(getApiErrorMessage(error, "The PDF couldn't be opened. Please try again."));
    } finally {
      setOpeningId("");
    }
  }

  return (
    <>
      <PageHeading
        eyebrow="Study materials"
        title="My documents"
        description="Keep your notes and class materials together here."
        action={
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              className="sr-only"
              aria-label="Choose a PDF to upload"
              onChange={handleFileChange}
            />
            <PrimaryButton
              type="button"
              disabled={uploading || loading}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploading ? <LoaderCircle size={16} className="animate-spin" /> : <Upload size={16} />}
              {uploading ? "Uploading..." : "Upload documents"}
            </PrimaryButton>
          </>
        }
      />

      <div className="mb-5 flex items-start gap-2 rounded-xl border border-blue-100 bg-blue-50/60 px-4 py-3 text-sm text-blue-800">
        <LockKeyhole size={16} className="mt-0.5 shrink-0" />
        <p>PDF files only, up to 10 MB each. Your files are stored privately.</p>
      </div>

      {uploading && (
        <div className="mb-5 rounded-xl border border-slate-100 bg-white p-4">
          <div className="mb-2 flex justify-between text-xs text-slate-500">
            <span>{uploadProgress >= 100 ? "Saving and reading your PDF" : "Uploading your PDF"}</span>
            <span>{uploadProgress}%</span>
          </div>
          <progress aria-label="Upload progress" max="100" value={uploadProgress} className="h-2 w-full accent-blue-600" />
        </div>
      )}

      {uploadError && (
        <p role="alert" className="mb-4 flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle size={16} /> {uploadError}
        </p>
      )}
      {listError && (
        <p role="alert" className="mb-4 flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle size={16} /> {listError}
        </p>
      )}
      {notice && (
        <p role="status" className="mb-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 size={16} /> {notice}
        </p>
      )}

      {loading ? (
        <section className="grid min-h-[260px] place-items-center rounded-2xl border border-slate-100 bg-white">
          <p role="status" className="text-sm text-slate-500">Loading your documents…</p>
        </section>
      ) : documents.length === 0 ? (
        <section className="grid min-h-[360px] place-items-center rounded-2xl border border-dashed border-slate-200 bg-white px-5 py-14 text-center">
          <div className="max-w-sm">
            <span className="mx-auto grid size-[68px] place-items-center rounded-2xl bg-blue-50 text-blue-600">
              <FolderOpen size={29} strokeWidth={1.7} />
            </span>
            <h2 className="mt-5 text-lg font-semibold text-slate-900">No documents yet</h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              Upload a PDF to keep your study materials in one place.
            </p>
            <p className="mt-5 text-xs text-slate-400">PDF only · Up to 10 MB per file</p>
          </div>
        </section>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <h2 className="text-sm font-semibold text-slate-900">Your PDFs</h2>
            <span className="text-xs text-slate-400">{documents.length} {documents.length === 1 ? "file" : "files"}</span>
          </div>
          <ul className="divide-y divide-slate-100">
            {documents.map((document) => (
              <li key={document.id} className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:flex-wrap sm:items-center">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600">
                  <FileText size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800">{document.file_name}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    {formatFileSize(document.file_size)}
                    {document.page_count == null ? "" : ` · ${document.page_count} ${document.page_count === 1 ? "page" : "pages"}`}
                    {` · Added ${formatDate(document.created_at)}`}
                  </p>
                </div>
                <ProcessingStatus document={document} />
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={openingId === document.id}
                    onClick={() => handleViewPdf(document.id)}
                    className="rounded-lg px-3 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-50 disabled:opacity-50"
                  >
                    {openingId === document.id
                      ? "Loading preview..."
                      : preview?.documentId === document.id
                        ? "Hide preview"
                        : "View PDF"}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${document.file_name}`}
                    disabled={deletingId === document.id}
                    onClick={() => handleDelete(document)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                  >
                    {deletingId === document.id ? <LoaderCircle size={16} className="animate-spin" /> : <Trash2 size={16} />}
                  </button>
                </div>
                {preview?.documentId === document.id && (
                  <div className="basis-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                    <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2">
                      <p className="text-xs font-medium text-slate-600">PDF preview</p>
                      <button
                        type="button"
                        onClick={() => setPreview(null)}
                        className="text-xs font-medium text-slate-500 hover:text-slate-800"
                      >
                        Close
                      </button>
                    </div>
                    <iframe
                      title={`PDF preview: ${document.file_name}`}
                      src={preview.signedUrl}
                      className="h-[70vh] min-h-96 w-full bg-white"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
