import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Trash2 } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { apiRequest } from "../../lib/api";
import type { TShirtSize } from "../../types/api";

const TSHIRT_SIZES: TShirtSize[] = ["XS", "S", "M", "L", "XL", "XXL"];

export function ProfilePage() {
  const { me, refreshMe, signOut } = useAuth();
  const navigate = useNavigate();

  const profile = me?.profile;
  const [firstName, setFirstName] = useState(profile?.first_name || "");
  const [lastName, setLastName] = useState(profile?.last_name || "");
  const [tshirtSize, setTshirtSize] = useState<TShirtSize>(profile?.tshirt_size || "M");
  const [usatNumber, setUsatNumber] = useState(profile?.usat_number || "");
  const [isAlumni, setIsAlumni] = useState(profile?.is_alumni || false);
  const [alumniEmail, setAlumniEmail] = useState(profile?.alumni_email || "");
  const [hideAlumniEmail, setHideAlumniEmail] = useState(profile?.hide_alumni_email || false);
  const [graduationYear, setGraduationYear] = useState(
    profile?.graduation_year ? String(profile.graduation_year) : ""
  );

  const [pastYearInput, setPastYearInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [addingYear, setAddingYear] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!me || !profile) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);

    try {
      await apiRequest("/api/v1/me", {
        method: "PATCH",
        body: {
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          tshirt_size: tshirtSize,
          usat_number: usatNumber.trim() || null,
          is_alumni: isAlumni,
          alumni_email: alumniEmail.trim() || null,
          hide_alumni_email: hideAlumniEmail,
          graduation_year: graduationYear ? Number(graduationYear) : null,
        },
      });
      await refreshMe();
      setMessage("Profile saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddPastYear = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingYear(true);
    setError(null);
    setMessage(null);
    try {
      await apiRequest("/api/v1/me/membership-history", {
        method: "POST",
        body: { academic_year_label: pastYearInput.trim() },
      });
      setPastYearInput("");
      await refreshMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add past year.");
    } finally {
      setAddingYear(false);
    }
  };

  const handleRemovePastYear = async (entryId: string) => {
    setError(null);
    try {
      await apiRequest(`/api/v1/me/membership-history/${entryId}`, { method: "DELETE" });
      await refreshMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove entry.");
    }
  };

  const handleDeleteAccount = async () => {
    const confirmed = window.confirm(
      "Deactivate your account? You will no longer be able to sign in, and you will be hidden from active member lists. Historical club/financial records remain archived for club auditing."
    );
    if (!confirmed) return;

    setDeletingAccount(true);
    setError(null);
    try {
      await apiRequest("/api/v1/me", { method: "DELETE" });
      await signOut();
      navigate("/login");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to deactivate account.");
      setDeletingAccount(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-purdue-black">Profile & Club History</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Update your contact information, post-graduation alumni settings, and membership history.
        </p>
      </div>

      {message && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Personal & Alumni Form */}
      <form onSubmit={handleSaveProfile} className="card space-y-6 p-6">
        <div>
          <h2 className="text-base font-bold text-purdue-black">Member Information</h2>
          <p className="text-xs text-neutral-500">Account email: {profile.email}</p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="label-text" htmlFor="profFirst">
              First Name
            </label>
            <input
              id="profFirst"
              required
              className="input-field"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />
          </div>
          <div>
            <label className="label-text" htmlFor="profLast">
              Last Name
            </label>
            <input
              id="profLast"
              required
              className="input-field"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
          </div>
          <div>
            <label className="label-text" htmlFor="profTshirt">
              T-Shirt Size
            </label>
            <select
              id="profTshirt"
              className="input-field"
              value={tshirtSize}
              onChange={(e) => setTshirtSize(e.target.value as TShirtSize)}
            >
              {TSHIRT_SIZES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-text" htmlFor="profUsat">
              USAT Number (Optional)
            </label>
            <input
              id="profUsat"
              className="input-field"
              value={usatNumber}
              onChange={(e) => setUsatNumber(e.target.value)}
              placeholder="e.g. 123456"
            />
          </div>
        </div>

        {/* Alumni Section */}
        <div className="space-y-4 border-t border-neutral-200 pt-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-bold text-purdue-black">Post-Graduation & Alumni</h2>
              <p className="text-xs text-neutral-500">
                Mark yourself as alumni and manage your post-grad contact email visibility.
              </p>
            </div>
            <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap text-sm font-semibold text-purdue-black">
              <input
                type="checkbox"
                checked={isAlumni}
                onChange={(e) => setIsAlumni(e.target.checked)}
                className="h-4 w-4 accent-purdue-black"
              />
              I am an Alumni
            </label>
          </div>

          {isAlumni && (
            <div className="grid grid-cols-1 gap-4 rounded-lg border border-neutral-200 bg-neutral-50 p-4 sm:grid-cols-2">
              <div>
                <label className="label-text" htmlFor="alumniEmail">
                  Alumni Contact Email
                </label>
                <input
                  id="alumniEmail"
                  type="email"
                  className="input-field"
                  value={alumniEmail}
                  onChange={(e) => setAlumniEmail(e.target.value)}
                  placeholder="personal@example.com"
                />
              </div>
              <div>
                <label className="label-text" htmlFor="gradYear">
                  Graduation Year
                </label>
                <input
                  id="gradYear"
                  type="number"
                  min={1950}
                  max={2100}
                  className="input-field"
                  value={graduationYear}
                  onChange={(e) => setGraduationYear(e.target.value)}
                  placeholder="2026"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-neutral-700">
                  <input
                    type="checkbox"
                    checked={hideAlumniEmail}
                    onChange={(e) => setHideAlumniEmail(e.target.checked)}
                    className="h-4 w-4 accent-purdue-black"
                  />
                  Hide my alumni email from club contact lists
                </label>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </form>

      {/* Histories */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Membership History */}
        <div className="card p-6">
          <h2 className="text-base font-bold text-purdue-black">Membership History</h2>
          <p className="mt-1 text-xs text-neutral-500">
            Current/future years are added automatically once dues are approved. You can add past
            years below.
          </p>

          <form onSubmit={handleAddPastYear} className="mt-4 flex gap-2">
            <input
              className="input-field"
              placeholder="e.g. 2024-2025"
              value={pastYearInput}
              onChange={(e) => setPastYearInput(e.target.value)}
              required
            />
            <button type="submit" disabled={addingYear} className="btn-secondary shrink-0">
              <Plus className="h-4 w-4" />
              Add Year
            </button>
          </form>

          {me.membership_history.length === 0 ? (
            <p className="mt-4 text-sm text-neutral-500">No membership years recorded yet.</p>
          ) : (
            <ul className="mt-4 divide-y divide-neutral-100">
              {me.membership_history.map((entry) => (
                <li key={entry.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-purdue-black">
                      {entry.academic_year_label}
                    </span>
                    <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600">
                      {entry.source === "dues_approved" ? "Verified Dues" : "Self-Reported"}
                    </span>
                  </div>
                  {entry.source === "self_reported" && (
                    <button
                      type="button"
                      onClick={() => handleRemovePastYear(entry.id)}
                      className="rounded p-1 text-neutral-400 hover:bg-red-50 hover:text-red-600"
                      title="Remove self-reported year"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Officer History */}
        <div className="card p-6">
          <h2 className="text-base font-bold text-purdue-black">Officer History</h2>
          <p className="mt-1 text-xs text-neutral-500">
            Board positions held across academic years (managed by President / VP).
          </p>

          {me.officer_history.length === 0 ? (
            <p className="mt-4 text-sm text-neutral-500">No officer positions recorded.</p>
          ) : (
            <ul className="mt-4 divide-y divide-neutral-100">
              {me.officer_history.map((assign) => (
                <li key={assign.id} className="flex items-center justify-between py-2.5 text-sm">
                  <span className="font-semibold text-purdue-black">
                    {assign.officer_roles?.name || "Officer"}
                  </span>
                  <span className="rounded-full border border-purdue-gold bg-purdue-gold-soft px-2.5 py-0.5 text-xs font-semibold text-purdue-gold-dark">
                    {assign.academic_years?.label || "—"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Danger Zone */}
      <div className="card border-red-200 p-6">
        <h2 className="text-base font-bold text-red-700">Delete Account</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Deactivates your login and removes you from active member lists while preserving past club
          financial and attendance records for auditing.
        </p>
        <button
          type="button"
          disabled={deletingAccount}
          onClick={handleDeleteAccount}
          className="btn-danger mt-4"
        >
          {deletingAccount ? "Deactivating…" : "Deactivate My Account"}
        </button>
      </div>
    </div>
  );
}
