# StudyBuddy

StudyBuddy is a student workspace for organizing study materials and building better study routines. Phase 2 adds Supabase authentication, private PDF storage, document metadata, and text extraction; Phase 3 adds document-grounded questions in the AI Study Room.

## Stack

- **Frontend:** React, Vite, JavaScript, Tailwind CSS v4, React Router DOM, Axios, Supabase JavaScript client
- **Backend:** Python 3.13, FastAPI, Uvicorn, Pydantic, Supabase Python SDK, PyMuPDF, Google Gen AI SDK
- **Data and files:** Supabase Auth, PostgreSQL, and a private Supabase Storage bucket

## Supabase setup

1. Create a Supabase project.
2. In **Project Settings → API Keys**, copy the project URL and a **publishable** key (or the legacy `anon` key). These are safe for the frontend when Row Level Security is enabled.
3. Copy a server-only **secret** key (or legacy `service_role` key) for the backend. Never put this value in a `VITE_` variable, frontend file, or browser.
4. In the Supabase SQL Editor, run the migration files in order:
   - `database/migrations/202612090001_phase2_profiles_documents.sql`
   - `database/migrations/202612090002_study_documents_storage.sql`
   - `database/migrations/202612100001_phase3_smart_notes.sql`
   - `database/migrations/202612100002_phase3_quizzes_flashcards.sql`
   - `database/migrations/202612100003_harden_quiz_attempt_access.sql`
   - `database/migrations/202612100004_basic_student_profile.sql`
   - `database/migrations/202612110001_profile_phone_number.sql`
   - `database/migrations/202612120001_profile_notification_preferences.sql`
   - `database/migrations/202612120002_profile_study_preferences.sql`
5. In **Authentication → URL Configuration**, set the local Site URL to `http://localhost:5173` and allow these redirect URLs (add both hostnames if you use either one):
   - `http://localhost:5173/reset-password`
   - `http://localhost:5173/auth/confirm`
   - `http://localhost:5173/auth/email-change`
   - `http://127.0.0.1:5173/reset-password`
   - `http://127.0.0.1:5173/auth/confirm`
   - `http://127.0.0.1:5173/auth/email-change`

For email changes, keep Supabase Auth email confirmation enabled. Depending on the project's secure email-change setting, Supabase may ask the user to confirm from the new address, the current address, or both.

The migrations create the profiles and documents tables, the profile trigger, Row Level Security policies, and private storage buckets for study PDFs and profile avatars. Study PDFs are limited to 10 MiB; avatars are limited to 5 MiB and JPEG, PNG, or WebP.

Create local environment files from the examples:

```powershell
Copy-Item .\frontend\.env.example .\frontend\.env.local
Copy-Item .\backend\.env.example .\backend\.env
```

Fill in the values in both files. Frontend variables:

- `VITE_SUPABASE_URL`: your Supabase project URL
- `VITE_SUPABASE_ANON_KEY`: the publishable key or legacy `anon` key
- `VITE_API_BASE_URL`: backend URL, normally `http://localhost:8000`

Backend variables:

- `SUPABASE_URL`: the same project URL
- `SUPABASE_ANON_KEY`: the publishable key or legacy `anon` key, used to verify user access tokens with Supabase Auth
- `SUPABASE_SERVICE_ROLE_KEY`: the server-only secret or legacy `service_role` key, used for database and private storage operations
- `CORS_ORIGINS`: comma-separated frontend origins; both `http://localhost:5173` and `http://127.0.0.1:5173` are allowed for local development
- `GEMINI_API_KEY`: your Gemini API key; keep it in `backend/.env` only
- `GEMINI_MODEL`: optional Gemini model name; defaults to `gemini-3.5-flash-lite`

Local `.env` files are ignored by Git. Restart Vite or the backend after changing its environment file. Do not share or commit real keys.

## Run locally

Requirements: Node.js 20+ and Python 3.13.

### Frontend

From the project root in PowerShell:

```powershell
Set-Location .\frontend
npm.cmd install
npm.cmd run dev
```

Open `http://localhost:5173`.

### Backend

In a second terminal, from the project root:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r .\backend\requirements.txt
python -m uvicorn app.main:app --app-dir .\backend --reload
```

The API is available at `http://localhost:8000`. Health check: `http://localhost:8000/health`.

If PowerShell prevents environment activation, run the environment's Python directly:

```powershell
.\.venv\Scripts\python.exe -m pip install -r .\backend\requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir .\backend --reload
```

### Backend tests

From the project root:

```powershell
Set-Location .\backend
..\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

Frontend checks:

```powershell
Set-Location .\frontend
npm run test:auth
npm run test:markdown
npm run build
```

## Phase 2 features

- Supabase sign-up, sign-in, persistent sessions, logout, password reset, and protected student routes
- Per-user profile records created by a database trigger, with editable student details and a private profile picture
- Authenticated profile endpoints return and update only the verified user's profile; avatars are stored in that user's private storage folder
- Private PDF uploads, listing, inline preview through short-lived signed URLs, and deletion
- Upload requests allow time for server-side extraction; a successful upload opens its inline PDF preview automatically
- PDF-only validation with a 10 MiB limit in the browser, API, database, and storage bucket
- Page-by-page text extraction with explicit completed/failed status; scanned PDFs are not OCR'd
- Authenticated FastAPI endpoints that verify access tokens with Supabase Auth and derive ownership from the verified user
- Dashboard document count and signed-in student's name

The basic student profile fields and private avatar bucket are added by `database/migrations/202612100004_basic_student_profile.sql`. Review the migration and apply it manually in the Supabase SQL Editor before using profile editing.

Document text is stored in the database but is not returned in document list or detail responses. Authentication, storage, and database behavior require valid local Supabase credentials to exercise end to end.

## Phase 3: AI Study Room

- Authenticated `POST /api/study-room/ask` requests use the verified Supabase user and only retrieve documents owned by that user.
- Students can use general study chat without a PDF or select a completed, text-based PDF for grounded answers, with up to four previous chat turns for follow-up context.
- The backend sends only a bounded set of relevant extracted-text excerpts to Gemini, caps questions and output, and preserves page references for newly uploaded PDFs.
- Responses adapt to question type and explicitly requested 2-, 5-, or 10-mark depth. The frontend renders headings, emphasis, lists, tables, code, and validated page citations as Markdown.
- Scanned PDFs remain unsupported. Older PDFs extracted before page labels were added may not have page citations until re-uploaded.
- The configured default is `gemini-3.5-flash-lite`. The user's API key was checked against Gemini's model list, and this stable model is listed for free-tier input/output use. `GEMINI_MODEL` can override it with another model available to the project.
- No billing was enabled by StudyBuddy. Free-tier quotas are limited and may change; a project already on a paid tier may be charged at its applicable rates.
- Google states free-tier API content may be used to improve its products. Selected PDF excerpts and chat history are sent to Gemini, so avoid sensitive documents. See [Google's Gemini API terms](https://aistudio.google.com/docs/terms).

## Phase 3: Smart Notes

- Students can generate complete notes, chapter-wise summaries, important topics, exam preparation notes, or quick revision notes from a completed, text-based PDF they own.
- Notes are grounded in extracted PDF text. The backend validates page citations against the selected context and labels notes when a long document had to be sampled.
- Generated Markdown can be reviewed and saved to the student's account. Saved notes can be opened, renamed, and deleted; database queries and Row Level Security restrict access to the owner.
- The `smart_notes` table and policies are created by `database/migrations/202612100001_phase3_smart_notes.sql`. Apply it in the Supabase SQL Editor after both Phase 2 migrations above; it reuses the Phase 2 `public.set_updated_at()` trigger function.
- Smart Notes API endpoints: `GET /api/smart-notes`, `POST /api/smart-notes/generate`, `POST /api/smart-notes`, `GET /api/smart-notes/{note_id}`, `PATCH /api/smart-notes/{note_id}`, and `DELETE /api/smart-notes/{note_id}`. All require a valid Supabase access token.
- Generation uses the backend-only `GEMINI_API_KEY` and configured `GEMINI_MODEL`. No credentials are needed in the frontend beyond its existing Supabase configuration. Selected PDF excerpts are sent to Gemini; avoid sending sensitive documents.
- Long PDFs are bounded to excerpts sampled across the document to limit provider context and cost. Scanned PDFs without selectable text remain unsupported; OCR is not used.

## Phase 3.3: Smart Quizzes and Flashcards

- Authenticated students can generate PDF-grounded multiple-choice quizzes with Easy, Medium, or Hard difficulty and 5, 10, 15, or 20 questions.
- Quiz drafts keep answer keys in a server-only table. The frontend receives questions and options but not correct answers. Submission is scored server-side and completed attempts expose explanations and validated page references for review.
- Students can review completed quiz history, open results, and delete their own attempts.
- Authenticated students can generate 10, 15, or 20 PDF-grounded flashcards, save sets, flip cards, reopen saved sets, update learned/revision status, rename sets, and delete sets.
- The `202612100002_phase3_quizzes_flashcards.sql` migration creates `quiz_attempts`, server-only `quiz_attempt_keys`, and `flashcard_sets` with indexes, RLS policies, and linked-document ownership checks. The follow-up `202612100003_harden_quiz_attempt_access.sql` removes direct quiz writes from authenticated clients; apply both manually in Supabase in order. If migration 002 has already been applied, run migration 003 to close the direct-write gap.
- Protected API areas include `POST /api/quizzes/generate`, quiz attempt submission/history/deletion routes, and `/api/flashcards` generation, set, rename, progress, and deletion routes.
