import React, { useCallback, useEffect, useState } from "react";
import { Calendar, CheckCircle2, CreditCard, Eye, Trash2, Upload } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { apiRequest, formatCurrency, formatDate } from "../../lib/api";
import { StatusBadge } from "../../components/StatusBadge";
import { FilePreviewModal } from "../../components/FilePreviewModal";
import type { DuesSubmission, DuesTier } from "../../types/api";

const TIER_CARDS: { value: DuesTier; label: string; price: string; summary: string }[] = [
  {
    value: "general",
    label: "General",
    price: "$15",
    summary: "Access to club practices, group workouts, and club events.",
  },
  {
    value: "competitive",
    label: "Competitive",
    price: "$30",
    summary: "For racing athletes participating in collegiate races and team travel.",
  },
  {
    value: "elite",
    label: "Elite",
    price: "$150",
    summary: "Full competitive package including premium race & travel support.",
  },
];

export function DuesPage() {
  const { me, refreshMe } = useAuth();
  const [history, setHistory] = useState<DuesSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [tier, setTier] = useState<DuesTier>("general");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ title: string; url: string } | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: DuesSubmission[] }>("/api/v1/dues?scope=mine");
      setHistory(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dues history.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (me?.current_dues?.tier) {
      setTier(me.current_dues.tier);
    }
  }, [me?.current_dues?.tier]);

  if (!me) return null;

  const year = me.current_academic_year;
  const currentDues = me.current_dues;
  const isAlumni = me.profile.is_alumni;
  const canSubmit = !isAlumni && (!currentDues || currentDues.status === "denied");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proofFile) {
      setError("Please attach a screenshot or PDF showing your dues payment.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append("tier", tier);
      if (year) formData.append("academic_year_id", year.id);
      formData.append("proof", proofFile);

      await apiRequest("/api/v1/dues", { method: "POST", formData });
      setProofFile(null);
      await Promise.all([refreshMe(), loadHistory()]);
      setMessage("Payment proof submitted! The Treasurer will verify your dues shortly.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit dues proof.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async (id: string) => {
    if (!window.confirm("Withdraw your pending dues submission?")) return;
    setError(null);
    setMessage(null);
    try {
      await apiRequest(`/api/v1/dues/${id}`, { method: "DELETE" });
      await Promise.all([refreshMe(), loadHistory()]);
      setMessage("Pending dues submission withdrawn.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to withdraw dues submission.");
    }
  };

  const openProof = async (id: string, label: string) => {
    setError(null);
    try {
      const res = await apiRequest<{ item: DuesSubmission }>(`/api/v1/dues/${id}`);
      if (res.item.proof_url) {
        setPreview({ title: `Dues Payment Proof (${label})`, url: res.item.proof_url });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load payment proof.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-purdue-black">Dues Status</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Track your annual club dues verification and upload payment proof for the current
            academic year.
          </p>
        </div>
        {year && (
          <div className="inline-flex items-center gap-2 rounded-lg border border-purdue-gold bg-purdue-gold-soft px-4 py-2 text-xs font-semibold text-purdue-gold-dark">
            <Calendar className="h-4 w-4" />
            <span>
              {year.label} Due Date: <strong className="text-purdue-black">{formatDate(year.dues_due_date)}</strong>
            </span>
          </div>
        )}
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

      {/* Current Year Status Card */}
      <div className="card p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <CreditCard className="h-5 w-5 text-purdue-gold-accent" />
            <h2 className="text-base font-bold text-purdue-black">
              {year ? `${year.label} Membership Dues` : "Current Membership Dues"}
            </h2>
          </div>
          <StatusBadge
            status={currentDues ? currentDues.status : "unpaid"}
            label={!currentDues && isAlumni ? "Alumni · Exempt" : undefined}
          />
        </div>

        {currentDues ? (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-4 rounded-lg border border-neutral-200 bg-neutral-50 p-4 text-sm sm:grid-cols-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                  Selected Tier
                </p>
                <div className="mt-1">
                  <StatusBadge status={currentDues.tier} />
                </div>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                  Amount
                </p>
                <p className="mt-1 font-bold text-purdue-black">
                  {formatCurrency(currentDues.amount_cents)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                  Last Updated
                </p>
                <p className="mt-1 font-medium text-neutral-800">
                  {formatDate(currentDues.updated_at)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                  Reviewed
                </p>
                <p className="mt-1 font-medium text-neutral-800">
                  {currentDues.reviewed_at ? formatDate(currentDues.reviewed_at) : "Pending"}
                </p>
              </div>
            </div>

            {currentDues.status === "complete" && (
              <div className="flex items-center gap-2 text-sm text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Your {year?.label} dues are verified and recorded in your membership history.
                </span>
              </div>
            )}

            {currentDues.treasurer_notes && (
              <div
                className={`rounded-lg border px-4 py-3 text-sm ${
                  currentDues.status === "denied"
                    ? "border-red-200 bg-red-50 text-red-800"
                    : "border-neutral-200 bg-neutral-50 text-neutral-700"
                }`}
              >
                <span className="font-semibold">Treasurer Note: </span>
                {currentDues.treasurer_notes}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openProof(currentDues.id, year?.label || "Current")}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                <Eye className="h-3.5 w-3.5" />
                View Uploaded Proof
              </button>
              {currentDues.status === "pending_approval" && (
                <button
                  type="button"
                  onClick={() => handleWithdraw(currentDues.id)}
                  className="btn-danger px-3 py-1.5 text-xs"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Withdraw Submission
                </button>
              )}
            </div>
          </div>
        ) : isAlumni ? (
          <p className="mt-3 text-sm text-neutral-600">
            As an alumni member, you are exempt from paying annual club dues. Past submissions (if
            any) remain visible below.
          </p>
        ) : (
          <p className="mt-3 text-sm text-neutral-600">
            You haven't submitted dues proof for {year?.label || "this academic year"} yet. Choose a
            tier below and upload a screenshot or PDF of your payment confirmation.
          </p>
        )}
      </div>

      {/* Submit / Resubmit Form */}
      {canSubmit && (
        <form onSubmit={handleSubmit} className="card border-purdue-gold space-y-5 p-6">
          <div>
            <h2 className="text-base font-bold text-purdue-black">
              {currentDues?.status === "denied"
                ? "Resubmit Dues Payment Proof"
                : "Submit Dues Payment Proof"}
            </h2>
            <p className="mt-1 text-xs text-neutral-500">
              Select your membership tier and upload a clear payment screenshot or PDF (PNG, JPG,
              WebP, PDF — max 10 MB).
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {TIER_CARDS.map((opt) => (
              <label
                key={opt.value}
                className={`flex cursor-pointer flex-col justify-between rounded-xl border p-4 transition ${
                  tier === opt.value
                    ? "border-purdue-black bg-purdue-gold-soft"
                    : "border-neutral-200 hover:border-neutral-300"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="duesTier"
                      value={opt.value}
                      checked={tier === opt.value}
                      onChange={() => setTier(opt.value)}
                      className="accent-purdue-black"
                    />
                    <span className="text-sm font-bold text-purdue-black">{opt.label}</span>
                  </div>
                  <span className="text-base font-bold text-purdue-gold-dark">{opt.price}</span>
                </div>
                <p className="mt-2 text-xs text-neutral-600">{opt.summary}</p>
              </label>
            ))}
          </div>

          <div>
            <label className="label-text" htmlFor="duesProofUpload">
              Payment Proof (Screenshot or PDF)
            </label>
            <input
              id="duesProofUpload"
              type="file"
              required
              accept=".png,.jpg,.jpeg,.webp,.pdf,image/png,image/jpeg,image/webp,application/pdf"
              onChange={(e) => setProofFile(e.target.files?.[0] || null)}
              className="input-field file:mr-3 file:rounded-md file:border-0 file:bg-purdue-black file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
            />
          </div>

          <div>
            <button type="submit" disabled={submitting} className="btn-primary">
              <Upload className="h-4 w-4" />
              {submitting
                ? "Uploading…"
                : currentDues?.status === "denied"
                  ? "Resubmit for Approval"
                  : "Submit Dues Proof"}
            </button>
          </div>
        </form>
      )}

      {/* Yearly Dues History */}
      <div className="card overflow-hidden">
        <div className="border-b border-neutral-200 px-5 py-3.5">
          <h2 className="text-sm font-bold text-purdue-black">My Dues Submission History</h2>
        </div>

        {loading ? (
          <div className="p-6 text-center text-sm text-neutral-500">Loading history…</div>
        ) : history.length === 0 ? (
          <div className="p-6 text-center text-sm text-neutral-500">
            No dues submissions recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-neutral-200">
            {history.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-sm font-bold text-purdue-black">
                    {item.academic_years?.label || "Academic Year"}
                  </span>
                  <StatusBadge status={item.tier} />
                  <StatusBadge status={item.status} />
                  <span className="text-xs text-neutral-500">
                    Updated {formatDate(item.updated_at)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => openProof(item.id, item.academic_years?.label || "Dues")}
                  className="btn-secondary self-start px-3 py-1.5 text-xs sm:self-auto"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Proof
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {preview && (
        <FilePreviewModal
          title={preview.title}
          url={preview.url}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
}
