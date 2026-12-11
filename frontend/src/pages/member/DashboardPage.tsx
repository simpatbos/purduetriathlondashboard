import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  CreditCard,
  Upload,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { apiRequest, formatCurrency, formatDate } from "../../lib/api";
import { StatusBadge } from "../../components/StatusBadge";
import type { DuesTier, ReimbursementRequest, VolunteerOpportunity } from "../../types/api";

const TIER_OPTIONS: { value: DuesTier; label: string; price: string }[] = [
  { value: "general", label: "General", price: "$15" },
  { value: "competitive", label: "Competitive", price: "$30" },
  { value: "elite", label: "Elite", price: "$150" },
];

export function DashboardPage() {
  const { me, refreshMe } = useAuth();
  const [recentReimbursements, setRecentReimbursements] = useState<ReimbursementRequest[]>([]);
  const [upcomingOpps, setUpcomingOpps] = useState<VolunteerOpportunity[]>([]);
  const [showDuesForm, setShowDuesForm] = useState(false);
  const [tier, setTier] = useState<DuesTier>("general");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ items: ReimbursementRequest[] }>("/api/v1/reimbursements?scope=mine")
      .then((res) => setRecentReimbursements(res.items.slice(0, 3)))
      .catch(() => {});

    apiRequest<{ items: VolunteerOpportunity[] }>("/api/v1/volunteer/opportunities")
      .then((res) => {
        const today = new Date().toISOString().slice(0, 10);
        setUpcomingOpps(res.items.filter((o) => o.event_date >= today).slice(0, 3));
      })
      .catch(() => {});
  }, []);

  if (!me) return null;

  const year = me.current_academic_year;
  const dues = me.current_dues;
  const vol = me.nationals_volunteer;
  const isAlumni = me.profile.is_alumni;
  const canSubmitDues = !isAlumni && (!dues || dues.status === "denied");

  const handleDuesSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proofFile) {
      setFormError("Please attach a screenshot or PDF proving your payment.");
      return;
    }

    setSubmitting(true);
    setFormError(null);
    setSuccessMsg(null);
    try {
      const formData = new FormData();
      formData.append("tier", tier);
      if (year) formData.append("academic_year_id", year.id);
      formData.append("proof", proofFile);

      await apiRequest("/api/v1/dues", { method: "POST", formData });
      await refreshMe();
      setShowDuesForm(false);
      setProofFile(null);
      setSuccessMsg("Dues payment proof submitted for Treasurer verification.");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to submit dues proof.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-purdue-gold/60 bg-purdue-gold-soft p-6 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-purdue-gold-dark">
            {year ? `${year.label} Academic Year` : "Purdue Triathlon Club"}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-purdue-black">
            Welcome back, {me.profile.first_name}
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            Track your dues verification, Nationals volunteer requirement, and reimbursement requests.
          </p>
        </div>
        {year && (
          <div className="rounded-lg border border-purdue-gold bg-white px-4 py-3 text-left sm:text-right">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
              Dues Due Date
            </p>
            <p className="mt-0.5 text-lg font-bold text-purdue-black">
              {formatDate(year.dues_due_date)}
            </p>
          </div>
        )}
      </div>

      {successMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {successMsg}
        </div>
      )}

      {/* Top Status Cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {/* Dues Card */}
        <div className="card flex flex-col justify-between p-6">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 shrink-0 text-purdue-gold-accent" />
                <h2 className="text-base font-bold text-purdue-black">Annual Dues Status</h2>
              </div>
              {dues ? (
                <StatusBadge status={dues.status} />
              ) : isAlumni ? (
                <StatusBadge status="unpaid" label="Alumni · Exempt" />
              ) : (
                <StatusBadge status="not_met" label="Not Submitted" />
              )}
            </div>

            {dues ? (
              <div className="mt-4 space-y-2 text-sm text-neutral-700">
                <div className="flex items-center justify-between">
                  <span className="text-neutral-500">Tier</span>
                  <StatusBadge status={dues.tier} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-neutral-500">Submitted</span>
                  <span className="font-medium">{formatDate(dues.updated_at)}</span>
                </div>
                {dues.treasurer_notes && (
                  <div className="mt-3 rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-700">
                    <span className="font-semibold text-purdue-black">Treasurer note: </span>
                    {dues.treasurer_notes}
                  </div>
                )}
              </div>
            ) : isAlumni ? (
              <p className="mt-3 text-sm text-neutral-600">
                As an alumni member, you are exempt from annual club dues. You can still view past
                dues history or update your alumni contact preferences anytime.
              </p>
            ) : (
              <p className="mt-3 text-sm text-neutral-600">
                Select General ($15), Competitive ($30), or Elite ($150) and upload a screenshot or
                PDF showing your payment before{" "}
                <span className="font-semibold text-purdue-black">
                  {formatDate(year?.dues_due_date)}
                </span>
                .
              </p>
            )}
          </div>

          <div
            className={`mt-5 grid gap-2 ${canSubmitDues ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}
          >
            {canSubmitDues && (
              <button
                type="button"
                onClick={() => {
                  if (dues) setTier(dues.tier);
                  setShowDuesForm((v) => !v);
                  setFormError(null);
                }}
                className="btn-primary w-full"
              >
                <Upload className="h-4 w-4" />
                {dues?.status === "denied" ? "Resubmit Proof" : "Submit Dues"}
              </button>
            )}
            <Link to="/dues" className="btn-secondary w-full">
              Dues & History
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* Nationals Volunteer Requirement Card */}
        <div className="card flex flex-col justify-between p-6">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="h-5 w-5 shrink-0 text-purdue-gold-accent" />
                <h2 className="text-base font-bold text-purdue-black">
                  Nationals Volunteer Requirement
                </h2>
              </div>
              <StatusBadge status={vol.met ? "met" : "not_met"} />
            </div>

            <div className="mt-4 flex items-start gap-3">
              {vol.met ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-purdue-gold-accent" />
              )}
              <div className="text-sm text-neutral-600">
                {vol.met ? (
                  <p>
                    You have <span className="font-semibold text-purdue-black">{vol.attended_count}</span>{" "}
                    confirmed volunteer {vol.attended_count === 1 ? "event" : "events"} this
                    academic year and are eligible for Nationals.
                  </p>
                ) : (
                  <p>
                    Every member must volunteer at least <span className="font-semibold text-purdue-black">once per academic year</span>{" "}
                    to be eligible for Nationals. RSVP to an upcoming event below.
                  </p>
                )}
              </div>
            </div>

            {vol.attended_events.length > 0 && (
              <ul className="mt-3 space-y-1.5 border-t border-neutral-100 pt-3 text-xs text-neutral-600">
                {vol.attended_events.map((ev) => (
                  <li key={ev.opportunity_id} className="flex items-center justify-between">
                    <span className="font-medium text-neutral-800">{ev.name}</span>
                    <span>{formatDate(ev.event_date)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-5">
            <Link to="/volunteer" className="btn-secondary w-full">
              Browse Volunteer Opportunities
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>

      {/* Inline Dues Submission Form */}
      {showDuesForm && canSubmitDues && (
        <div className="card border-purdue-gold p-6">
          <h3 className="text-base font-bold text-purdue-black">
            {dues?.status === "denied" ? "Resubmit Annual Dues Proof" : "Submit Annual Dues Proof"}
          </h3>
          <p className="mt-1 text-sm text-neutral-600">
            Accepted formats: PNG, JPG, WebP, or PDF (max 10 MB).
          </p>

          {formError && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {formError}
            </div>
          )}

          <form onSubmit={handleDuesSubmit} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {TIER_OPTIONS.map((opt) => (
                <label
                  key={opt.value}
                  className={`flex cursor-pointer items-center justify-between rounded-lg border p-3.5 transition ${
                    tier === opt.value
                      ? "border-purdue-black bg-purdue-gold-soft"
                      : "border-neutral-200 hover:border-neutral-300"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="tier"
                      value={opt.value}
                      checked={tier === opt.value}
                      onChange={() => setTier(opt.value)}
                      className="accent-purdue-black"
                    />
                    <span className="text-sm font-semibold text-purdue-black">{opt.label}</span>
                  </div>
                  <span className="text-sm font-bold text-purdue-gold-dark">{opt.price}</span>
                </label>
              ))}
            </div>

            <div>
              <label className="label-text" htmlFor="duesProof">
                Payment Proof Screenshot / PDF
              </label>
              <input
                id="duesProof"
                type="file"
                accept=".png,.jpg,.jpeg,.webp,.pdf,image/png,image/jpeg,image/webp,application/pdf"
                required
                onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                className="input-field file:mr-3 file:rounded-md file:border-0 file:bg-purdue-black file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
              />
            </div>

            <div className="flex items-center gap-3">
              <button type="submit" disabled={submitting} className="btn-primary">
                {submitting ? "Uploading…" : "Submit for Approval"}
              </button>
              <button
                type="button"
                onClick={() => setShowDuesForm(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bottom Summary Grids */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Recent Reimbursements */}
        <div className="card p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-purdue-black">My Recent Reimbursements</h2>
            <Link
              to="/reimbursements"
              className="text-xs font-semibold text-purdue-gold-dark hover:underline"
            >
              View all
            </Link>
          </div>
          {recentReimbursements.length === 0 ? (
            <p className="mt-4 text-sm text-neutral-500">
              No reimbursement requests submitted yet.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-neutral-100">
              {recentReimbursements.map((req) => (
                <li key={req.id} className="flex items-center justify-between py-3">
                  <div className="min-w-0 pr-3">
                    <p className="truncate text-sm font-semibold text-purdue-black">
                      {req.description}
                    </p>
                    <p className="text-xs text-neutral-500">
                      {formatCurrency(req.amount_cents)} · {formatDate(req.created_at)}
                    </p>
                  </div>
                  <StatusBadge status={req.status} />
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Upcoming Volunteer Opportunities */}
        <div className="card p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-purdue-black">Upcoming Volunteer Events</h2>
            <Link
              to="/volunteer"
              className="text-xs font-semibold text-purdue-gold-dark hover:underline"
            >
              View board
            </Link>
          </div>
          {upcomingOpps.length === 0 ? (
            <p className="mt-4 text-sm text-neutral-500">
              No upcoming volunteer opportunities posted yet.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-neutral-100">
              {upcomingOpps.map((opp) => (
                <li key={opp.id} className="flex items-center justify-between py-3">
                  <div className="min-w-0 pr-3">
                    <p className="truncate text-sm font-semibold text-purdue-black">{opp.name}</p>
                    <p className="flex items-center gap-1.5 text-xs text-neutral-500">
                      <Calendar className="h-3.5 w-3.5" />
                      {formatDate(opp.event_date)}
                      {opp.location ? ` · ${opp.location}` : ""}
                    </p>
                  </div>
                  {opp.my_status ? (
                    <StatusBadge status={opp.my_status} />
                  ) : (
                    <Link to="/volunteer" className="btn-secondary px-2.5 py-1 text-xs">
                      RSVP
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
