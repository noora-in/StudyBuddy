import {
  ArrowLeft,
  Camera,
  CircleUserRound,
  KeyRound,
  LogOut,
  Mail,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import PageHeading from "../components/PageHeading.jsx";
import PrimaryButton from "../components/PrimaryButton.jsx";
import ProfileAvatar from "../components/ProfileAvatar.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { api } from "../services/api.js";
import { getApiErrorMessage } from "../services/apiErrors.js";
import { getAuthErrorMessage } from "../services/authErrors.js";
import {
  clearPendingEmailChange,
  getPendingEmailChange,
  normalizeEmail,
  requestPasswordReauthentication,
  requestEmailChange,
  savePendingEmailChange,
  updatePasswordWithNonce,
} from "../services/authActions.js";
import { getDisplayName } from "../utils/user.js";
import { SETTINGS_ROUTE } from "../utils/settingsNavigation.js";

const emptyForm = {
  full_name: "",
  college_name: "",
  degree_program: "",
  department: "",
  academic_year: "",
  graduation_year: "",
  bio: "",
  phone_number: "",
};

function profileForm(profile) {
  return {
    full_name: profile?.full_name || "",
    college_name: profile?.college_name || "",
    degree_program: profile?.degree_program || "",
    department: profile?.department || "",
    academic_year: profile?.academic_year || "",
    graduation_year: profile?.graduation_year?.toString() || "",
    bio: profile?.bio || "",
    phone_number: profile?.phone_number || "",
  };
}

function isProfileChanged(form, profile) {
  const saved = profileForm(profile);
  return Object.keys(form).some((field) => form[field] !== saved[field]);
}

function readPendingEmail() {
  try {
    return getPendingEmailChange(window.localStorage);
  } catch {
    return null;
  }
}

function clearStoredPendingEmail() {
  try {
    clearPendingEmailChange(window.localStorage);
  } catch {
    // Storage cleanup is best-effort after confirmation.
  }
}

export default function SettingsPage() {
  const {
    user,
    profile,
    profileLoading,
    profileError,
    refreshProfile,
    updateEmail,
    reauthenticate,
    updatePassword,
    signOut,
  } = useAuth();
  const [form, setForm] = useState(emptyForm);
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState("");
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutNotice, setLogoutNotice] = useState("");
  const [emailDraft, setEmailDraft] = useState(user?.email || "");
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailNotice, setEmailNotice] = useState("");
  const [emailError, setEmailError] = useState("");
  const [pendingEmail, setPendingEmail] = useState(readPendingEmail);
  const [passwordForm, setPasswordForm] = useState({
    next: "",
    confirm: "",
  });
  const [passwordNonce, setPasswordNonce] = useState("");
  const [passwordNonceRequested, setPasswordNonceRequested] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState("");
  const [passwordError, setPasswordError] = useState("");

  useEffect(() => {
    if (profile) setForm(profileForm(profile));
  }, [profile]);

  useEffect(() => {
    setEmailDraft(user?.email || "");
  }, [user?.email]);

  useEffect(() => {
    if (
      !pendingEmail ||
      pendingEmail.userId !== user?.id ||
      normalizeEmail(user?.email) !== pendingEmail.email
    ) return;
    clearStoredPendingEmail();
    setPendingEmail(null);
    setEmailNotice("Your email change has been confirmed.");
  }, [pendingEmail, user?.email, user?.id]);

  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreview("");
      return undefined;
    }

    const previewUrl = URL.createObjectURL(avatarFile);
    setAvatarPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [avatarFile]);

  const hasProfileChanges = useMemo(
    () => profile && isProfileChanged(form, profile),
    [form, profile],
  );
  const hasChanges = Boolean(
    hasProfileChanges || avatarFile || removeAvatar,
  );

  function resetForm() {
    setForm(profile ? profileForm(profile) : emptyForm);
    setAvatarFile(null);
    setRemoveAvatar(false);
    setAvatarError("");
    setSaveError("");
    setNotice("");
  }

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setSaveError("");
    setNotice("");
  }

  function selectAvatar(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setAvatarError("Choose a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setAvatarError("Profile pictures must be 5 MB or smaller.");
      return;
    }

    setAvatarError("");
    setSaveError("");
    setNotice("");
    setAvatarFile(file);
    setRemoveAvatar(false);
  }

  async function handleEmailChange(event) {
    event.preventDefault();
    const newEmail = emailDraft.trim();
    if (!newEmail || normalizeEmail(newEmail) === normalizeEmail(user?.email)) {
      setEmailError(
        newEmail
          ? "Enter a different email address."
          : "Enter the email address you want to use.",
      );
      setEmailNotice("");
      return;
    }

    setEmailBusy(true);
    setEmailError("");
    setEmailNotice("");
    let pendingSaved = false;
    try {
      savePendingEmailChange(window.localStorage, newEmail, user.id);
      pendingSaved = true;
      setPendingEmail(getPendingEmailChange(window.localStorage));

      const { data, error } = await updateEmail(newEmail);
      if (error) {
        clearStoredPendingEmail();
        setPendingEmail(null);
        setEmailError(getAuthErrorMessage(error, "update-email"));
        return;
      }

      const requestedEmail = data.user?.new_email;
      if (requestedEmail && normalizeEmail(requestedEmail) !== normalizeEmail(newEmail)) {
        clearStoredPendingEmail();
        setPendingEmail(null);
        setEmailError("Supabase returned a different email request. No confirmation was recorded.");
        return;
      }
      setEmailNotice(
        `Confirmation requested for ${newEmail}. Follow the email instructions to finish the change. Supabase may require confirmation from both addresses.`,
      );
    } catch (error) {
      if (pendingSaved) {
        clearStoredPendingEmail();
        setPendingEmail(null);
      }
      setEmailError(getAuthErrorMessage(error, "update-email"));
    } finally {
      setEmailBusy(false);
    }
  }

  function updatePasswordField(event) {
    const { name, value } = event.target;
    setPasswordForm((current) => ({ ...current, [name]: value }));
    setPasswordError("");
    setPasswordNotice("");
  }

  async function handleRequestPasswordCode() {
    setPasswordBusy(true);
    setPasswordError("");
    setPasswordNotice("");
    setPasswordNonce("");
    setPasswordNonceRequested(false);
    try {
      const { error } = await requestPasswordReauthentication(reauthenticate);
      if (error) {
        setPasswordError(getAuthErrorMessage(error, "reauthenticate"));
        return;
      }
      setPasswordNonceRequested(true);
      setPasswordNotice("A security code was sent to your signed-in email address.");
    } finally {
      setPasswordBusy(false);
    }
  }

  async function handlePasswordChange(event) {
    event.preventDefault();
    if (!passwordNonceRequested || !passwordNonce.trim()) {
      setPasswordError("Request a security code and enter it before updating your password.");
      return;
    }
    if (passwordForm.next !== passwordForm.confirm) {
      setPasswordError("Your new passwords don't match.");
      return;
    }
    if (passwordForm.next.length < 8) {
      setPasswordError("Use at least 8 characters for your new password.");
      return;
    }

    setPasswordBusy(true);
    setPasswordError("");
    setPasswordNotice("");
    try {
      const result = await updatePasswordWithNonce({
        updatePassword,
        password: passwordForm.next,
        nonce: passwordNonce,
        reauthenticationCompleted: passwordNonceRequested,
      });
      if (result.error) {
        setPasswordError(getAuthErrorMessage(result.error, "update-password"));
        return;
      }

      setPasswordForm({ next: "", confirm: "" });
      setPasswordNonce("");
      setPasswordNonceRequested(false);
      setPasswordNotice("Your password has been changed.");
    } catch (error) {
      setPasswordError(getAuthErrorMessage(error, "update-password"));
    } finally {
      setPasswordBusy(false);
    }
  }

  async function handleSave(event) {
    event.preventDefault();
    if (!profile || !hasChanges) return;

    setSaving(true);
    setSaveError("");
    setNotice("");
    try {
      if (hasProfileChanges) {
        await api.patch("/api/profile", {
          ...form,
          graduation_year: form.graduation_year
            ? Number(form.graduation_year)
            : null,
        });
      }

      if (avatarFile) {
        const upload = new FormData();
        upload.append("file", avatarFile);
        await api.post("/api/profile/avatar", upload, { timeout: 30_000 });
      } else if (removeAvatar) {
        await api.delete("/api/profile/avatar");
      }

      await refreshProfile();
      setAvatarFile(null);
      setRemoveAvatar(false);
      setNotice("Your profile has been updated.");
    } catch (error) {
      await refreshProfile().catch(() => {});
      setSaveError(
        getApiErrorMessage(error, "Your profile could not be saved. Please try again."),
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    setLogoutNotice("");
    try {
      const { error } = await signOut();
      if (error) setLogoutNotice("We couldn't log you out. Please try again.");
    } catch {
      setLogoutNotice("We couldn't log you out. Please try again.");
    } finally {
      setLoggingOut(false);
    }
  }

  const avatarSource = removeAvatar
    ? null
    : avatarPreview || undefined;

  return (
    <>
      <Link
        to={SETTINGS_ROUTE}
        className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-slate-500 transition-colors hover:text-blue-700"
      >
        <ArrowLeft size={16} /> Back to Settings
      </Link>
      <PageHeading
        eyebrow="Your account"
        title="Account Information"
        description="Manage your profile, contact details, and sign-in security."
      />
      <div className="max-w-3xl space-y-4">
        <form
          onSubmit={handleSave}
          className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm sm:p-7"
        >
          <div className="mb-6 flex flex-col gap-5 border-b border-slate-100 pb-6 sm:flex-row sm:items-center">
            <ProfileAvatar
              user={user}
              profile={profile}
              src={avatarSource}
              size="lg"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">
                Account information
              </p>
              <h2 className="mt-1 text-lg font-semibold text-slate-900">
                {getDisplayName(user, profile)}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {user?.email || "No email address on file."}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50">
                  <Camera size={16} />
                  {profile?.avatar_url || avatarFile ? "Change picture" : "Upload picture"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={saving || profileLoading || !profile}
                    onChange={selectAvatar}
                    className="sr-only"
                  />
                </label>
                {(profile?.avatar_url || avatarFile) && (
                  <button
                    type="button"
                    disabled={saving || profileLoading}
                    onClick={() => {
                      setAvatarFile(null);
                      setRemoveAvatar(true);
                      setAvatarError("");
                      setSaveError("");
                      setNotice("");
                    }}
                    className="inline-flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                  >
                    <Trash2 size={15} /> Remove
                  </button>
                )}
              </div>
              <p className="mt-2 text-xs text-slate-400">
                JPEG, PNG, or WebP. Maximum file size: 5 MB.
              </p>
              {avatarError && (
                <p role="alert" className="mt-2 text-sm text-rose-600">
                  {avatarError}
                </p>
              )}
            </div>
            <span className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-500">
              <CircleUserRound size={13} /> Student account
            </span>
          </div>

          {profileLoading && (
            <p role="status" className="mb-5 text-sm text-slate-500">
              Loading your profile…
            </p>
          )}
          {profileError && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-rose-50 px-4 py-3">
              <p role="alert" className="text-sm text-rose-700">{profileError}</p>
              <button
                type="button"
                onClick={() => refreshProfile().catch(() => {})}
                className="text-sm font-semibold text-rose-700 hover:text-rose-900"
              >
                Try again
              </button>
            </div>
          )}

          <fieldset
            disabled={saving || profileLoading || !profile}
            className="grid gap-x-5 gap-y-4 sm:grid-cols-2 disabled:opacity-70"
          >
            <label className="block text-sm font-medium text-slate-700">
              Full name
              <input
                name="full_name"
                value={form.full_name}
                onChange={updateField}
                autoComplete="name"
                required
                minLength={2}
                maxLength={120}
                className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              College or university
              <input
                name="college_name"
                value={form.college_name}
                onChange={updateField}
                maxLength={160}
                autoComplete="organization"
                placeholder="Your school"
                className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Degree or program
              <input
                name="degree_program"
                value={form.degree_program}
                onChange={updateField}
                maxLength={120}
                placeholder="e.g. Bachelor of Science"
                className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Department or branch
              <input
                name="department"
                value={form.department}
                onChange={updateField}
                maxLength={120}
                placeholder="e.g. Computer Science"
                className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Academic year
              <input
                name="academic_year"
                value={form.academic_year}
                onChange={updateField}
                maxLength={40}
                placeholder="e.g. 2nd year"
                className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Graduation year
              <input
                type="number"
                name="graduation_year"
                value={form.graduation_year}
                onChange={updateField}
                min={1950}
                max={2100}
                placeholder="e.g. 2028"
                className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
              />
            </label>
            <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
              Short bio
              <textarea
                name="bio"
                value={form.bio}
                onChange={updateField}
                maxLength={500}
                rows={4}
                placeholder="A little about your studies or learning goals"
                className="mt-2 w-full resize-y rounded-xl border border-slate-200 px-3.5 py-3 text-sm leading-6 outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
              />
              <span className="mt-1 block text-right text-xs font-normal text-slate-400">
                {form.bio.length}/500
              </span>
            </label>
            <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
              Phone number <span className="font-normal text-slate-400">(optional)</span>
              <input
                type="tel"
                name="phone_number"
                value={form.phone_number}
                onChange={updateField}
                maxLength={20}
                autoComplete="tel"
                inputMode="tel"
                placeholder="e.g. +1 415 555 2671"
                className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
              />
              <span className="mt-1 block text-xs font-normal text-slate-400">
                Stored as unverified. Phone verification is not available yet.
              </span>
            </label>
          </fieldset>

          {saveError && (
            <p role="alert" className="mt-5 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {saveError}
            </p>
          )}
          {notice && (
            <p role="status" className="mt-5 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
              {notice}
            </p>
          )}

          <div className="mt-6 flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={!hasChanges || saving}
              onClick={resetForm}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RotateCcw size={15} /> Cancel
            </button>
            <PrimaryButton type="submit" disabled={!hasChanges || saving || !profile}>
              <Save size={16} /> {saving ? "Saving..." : "Save changes"}
            </PrimaryButton>
          </div>
        </form>

        <form
          onSubmit={handleEmailChange}
          className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm sm:p-7"
        >
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600">
              <Mail size={19} />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Email address</h2>
              <p className="mt-1 text-sm leading-6 text-slate-500">
                Email changes are handled by Supabase Auth and may require confirmation from your inbox.
              </p>
            </div>
          </div>
          <label className="mt-5 block text-sm font-medium text-slate-700">
            New email address
            <input
              type="email"
              name="newEmail"
              value={emailDraft}
              onChange={(event) => {
                setEmailDraft(event.target.value);
                setEmailError("");
                setEmailNotice("");
              }}
              autoComplete="email"
              required
              maxLength={254}
              disabled={emailBusy}
              className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
            />
          </label>
          {pendingEmail?.email && (
            <p className="mt-3 inline-flex items-center gap-2 text-sm text-amber-700">
              <ShieldCheck size={16} /> Waiting for confirmation for {pendingEmail.email}
            </p>
          )}
          {emailError && (
            <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {emailError}
            </p>
          )}
          {emailNotice && (
            <p role="status" className="mt-4 rounded-xl bg-blue-50 px-4 py-3 text-sm leading-6 text-blue-800">
              {emailNotice}
            </p>
          )}
          <div className="mt-5 flex justify-end">
            <PrimaryButton
              type="submit"
              disabled={
                emailBusy ||
                !emailDraft.trim() ||
                normalizeEmail(emailDraft) === normalizeEmail(user?.email)
              }
            >
              <Mail size={16} /> {emailBusy ? "Requesting..." : "Change email"}
            </PrimaryButton>
          </div>
        </form>

        <form
          onSubmit={handlePasswordChange}
          className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm sm:p-7"
        >
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-600">
              <KeyRound size={19} />
            </span>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Change password</h2>
              <p className="mt-1 text-sm leading-6 text-slate-500">
                Verify your account with a one-time code before choosing a new password.
              </p>
            </div>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
              Security code
              <input
                type="text"
                name="nonce"
                value={passwordNonce}
                onChange={(event) => {
                  setPasswordNonce(event.target.value);
                  setPasswordError("");
                  setPasswordNotice("");
                }}
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={32}
                required
                disabled={passwordBusy || !passwordNonceRequested}
                className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              New password
              <input
                type="password"
                name="next"
                value={passwordForm.next}
                onChange={updatePasswordField}
                autoComplete="new-password"
                minLength={8}
                required
                disabled={passwordBusy}
                className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
              />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Confirm new password
              <input
                type="password"
                name="confirm"
                value={passwordForm.confirm}
                onChange={updatePasswordField}
                autoComplete="new-password"
                minLength={8}
                required
                disabled={passwordBusy}
                className="mt-2 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-50"
              />
            </label>
          </div>
          {passwordError && (
            <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {passwordError}
            </p>
          )}
          {passwordNotice && (
            <p role="status" className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
              {passwordNotice}
            </p>
          )}
          <div className="mt-5 flex justify-end">
            <div className="flex flex-col-reverse gap-3 sm:flex-row">
              <PrimaryButton
                type="button"
                variant="secondary"
                disabled={passwordBusy}
                onClick={handleRequestPasswordCode}
              >
                <Mail size={16} />
                {passwordBusy
                  ? "Sending..."
                  : passwordNonceRequested
                    ? "Resend code"
                    : "Send security code"}
              </PrimaryButton>
              <PrimaryButton type="submit" disabled={passwordBusy || !passwordNonceRequested}>
                <KeyRound size={16} /> {passwordBusy ? "Updating..." : "Update password"}
              </PrimaryButton>
            </div>
          </div>
        </form>

        <div className="pt-3">
          <PrimaryButton
            type="button"
            variant="secondary"
            disabled={loggingOut}
            onClick={handleLogout}
          >
            <LogOut size={16} /> {loggingOut ? "Logging out..." : "Log out"}
          </PrimaryButton>
          {logoutNotice && (
            <p role="alert" className="mt-3 text-sm text-rose-600">{logoutNotice}</p>
          )}
        </div>
      </div>
    </>
  );
}
