import React, { useCallback, useEffect, useState } from "react";
import { Eye, Plus, Trash2 } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { apiRequest, formatCurrency, formatDate } from "../../lib/api";
import { StatusBadge } from "../../components/StatusBadge";
import { FilePreviewModal } from "../../components/FilePreviewModal";
import type { ReimbursementRequest } from "../../types/api";

export function ReimbursementsPage() {
  const { me } = useAuth();
  const [items, setItems] = useState<ReimbursementRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [ccFile, setCcFile] = useState<File | null>(null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ title: string; url: string } | null>(null);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: ReimbursementRequest[] }>(
        "/api/v1/reimbursements?scope=mine"
      );
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load reimbursements.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ccFile || !receiptFile) {
      setError("Both credit card statement and receipt files are required.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append("amount", amount);
      formData.append("description", description.trim());
      if (me?.current_academic_year) {
        formData.append("academic_year_id", me.current_academic_year.id);
      }
      formData.append("cc_statement", ccFile);
      formData.append("receipt", receiptFile);

      await apiRequest("/api/v1/reimbursements", { method: "POST", formData });
      setAmount("");
      setDescription("");
      setCcFile(null);
      setReceiptFile(null);
      setShowForm(false);
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit reimbursement request.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async (id: string) => {
    if (!window.confirm("Withdraw this pending reimbursement request?")) return;
    setError(null);
    try {
      await apiRequest(`/api/v1/reimbursements/${id}`, { method: "DELETE" });
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to withdraw request.");
    }
  };

  const openDocument = async (id: string, kind: "cc" | "receipt") => {
    setError(null);
    try {
      const res = await apiRequest<{ item: ReimbursementRequest }>(
        `/api/v1/reimbursements/${id}`
      );
      const url = kind === "cc" ? res.item.cc_statement_url : res.item.receipt_url;
      if (url) {
        setPreview({
          title: kind === "cc" ? "Credit Card Statement" : "Receipt",
          url,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load attachment.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-purdue-black">My Reimbursements</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Submit expense reimbursement requests to the Treasurer. Only you and club treasury
            officers can view your requests.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowForm((v) => !v);
            setError(null);
          }}
          className="btn-primary shrink-0"
        >
          <Plus className="h-4 w-4" />
          New Request
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {showForm && (
        <div className="card border-purdue-gold p-6">
          <h2 className="text-base font-bold text-purdue-black">Submit Reimbursement Request</h2>
          <p className="mt-1 text-xs text-neutral-500">
            Requests are locked after submission, though you may withdraw them while still pending
            treasury approval. Accepted file formats: PNG, JPG, WebP, PDF (max 10 MB each).
          </p>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="label-text" htmlFor="reimbAmount">
                  Amount Owed (USD)
                </label>
                <input
                  id="reimbAmount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  className="input-field"
                  placeholder="45.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="label-text" htmlFor="reimbDesc">
                  Expense Description / Purpose
                </label>
                <input
                  id="reimbDesc"
                  required
                  maxLength={500}
                  className="input-field"
                  placeholder="e.g., BoilerMan race registration fee"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="label-text" htmlFor="ccFile">
                  Credit Card Statement Screenshot / PDF
                </label>
                <input
                  id="ccFile"
                  type="file"
                  required
                  accept=".png,.jpg,.jpeg,.webp,.pdf"
                  onChange={(e) => setCcFile(e.target.files?.[0] || null)}
                  className="input-field file:mr-3 file:rounded-md file:border-0 file:bg-purdue-black file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
                />
              </div>
              <div>
                <label className="label-text" htmlFor="receiptFile">
                  Itemized Receipt Image / PDF
                </label>
                <input
                  id="receiptFile"
                  type="file"
                  required
                  accept=".png,.jpg,.jpeg,.webp,.pdf"
                  onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                  className="input-field file:mr-3 file:rounded-md file:border-0 file:bg-purdue-black file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
                />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button type="submit" disabled={submitting} className="btn-primary">
                {submitting ? "Submitting…" : "Submit Request"}
              </button>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* List */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-neutral-500">Loading requests…</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-neutral-700">No reimbursement requests yet.</p>
            <p className="mt-1 text-xs text-neutral-500">
              Click "New Request" above to submit an expense for reimbursement.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-neutral-200">
            {items.map((req) => (
              <div
                key={req.id}
                className="flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-base font-bold text-purdue-black">
                      {formatCurrency(req.amount_cents)}
                    </span>
                    <StatusBadge status={req.status} />
                    {req.academic_years && (
                      <span className="text-xs text-neutral-400">{req.academic_years.label}</span>
                    )}
                  </div>
                  <p className="text-sm font-medium text-neutral-800">{req.description}</p>
                  <p className="text-xs text-neutral-500">
                    Submitted {formatDate(req.created_at)}
                  </p>
                  {req.treasurer_notes && (
                    <p className="mt-2 rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-700">
                      <span className="font-semibold text-purdue-black">Treasurer note: </span>
                      {req.treasurer_notes}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openDocument(req.id, "cc")}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    CC Statement
                  </button>
                  <button
                    type="button"
                    onClick={() => openDocument(req.id, "receipt")}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Receipt
                  </button>
                  {req.status === "pending_treasury_approval" && (
                    <button
                      type="button"
                      onClick={() => handleWithdraw(req.id)}
                      className="btn-danger px-3 py-1.5 text-xs"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Withdraw
                    </button>
                  )}
                </div>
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
