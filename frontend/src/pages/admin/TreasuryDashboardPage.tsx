import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  Inbox,
  ShieldAlert,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { apiRequest, formatCurrency, formatDate } from "../../lib/api";
import { downloadCsv } from "../../lib/csv";
import { StatusBadge } from "../../components/StatusBadge";
import { FilePreviewModal } from "../../components/FilePreviewModal";
import type {
  AcademicYear,
  DuesStatus,
  DuesStatusRow,
  DuesStatusSummary,
  DuesSubmission,
  DuesTier,
  ReimbursementRequest,
  ReimbursementStatus,
} from "../../types/api";

const REIMB_STATUSES: { value: ReimbursementStatus; label: string }[] = [
  { value: "pending_treasury_approval", label: "Pending Treasury Approval" },
  { value: "pending_boso_approval", label: "Pending BOSO Approval" },
  { value: "complete", label: "Complete" },
  { value: "denied", label: "Denied" },
];

const REIMB_TODO_STATUSES = new Set<ReimbursementStatus>([
  "pending_treasury_approval",
  "pending_boso_approval",
]);

const DUES_STATUSES: { value: DuesStatus; label: string }[] = [
  { value: "pending_approval", label: "Pending Approval" },
  { value: "complete", label: "Complete" },
  { value: "denied", label: "Denied" },
];

const DUES_TODO_STATUSES = new Set<DuesStatus>(["pending_approval"]);

const DUES_TIERS: { value: DuesTier; label: string }[] = [
  { value: "general", label: "General ($15)" },
  { value: "competitive", label: "Competitive ($30)" },
  { value: "elite", label: "Elite ($150)" },
];

const EMPTY_DUES_SUMMARY: DuesStatusSummary = {
  total_members: 0,
  paid_count: 0,
  pending_count: 0,
  denied_count: 0,
  unpaid_count: 0,
  total_collected_cents: 0,
};

export function TreasuryDashboardPage() {
  const { me } = useAuth();
  const canWrite = Boolean(me?.permissions.treasury.write);

  const [tab, setTab] = useState<"reimbursements" | "dues" | "dues_status">("reimbursements");
  const [view, setView] = useState<"todo" | "archive">("todo");
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<string>(
    me?.current_academic_year?.id || ""
  );
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [search, setSearch] = useState<string>("");

  const [reimbursements, setReimbursements] = useState<ReimbursementRequest[]>([]);
  const [duesList, setDuesList] = useState<DuesSubmission[]>([]);
  const [duesRoster, setDuesRoster] = useState<DuesStatusRow[]>([]);
  const [duesSummary, setDuesSummary] = useState<DuesStatusSummary>(EMPTY_DUES_SUMMARY);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flashMessage, setFlashMessage] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ title: string; url: string } | null>(null);

  // Per-row edit drafts
  const [reimbDrafts, setReimbDrafts] = useState<
    Record<string, { status: ReimbursementStatus; notes: string }>
  >({});
  const [duesDrafts, setDuesDrafts] = useState<
    Record<string, { status: DuesStatus; tier: DuesTier; notes: string }>
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ items: AcademicYear[] }>("/api/v1/academic-years")
      .then((res) => {
        setYears(res.items);
        if (!selectedYearId && res.items.length > 0) {
          const cur = res.items.find((y) => y.is_current) || res.items[0];
          setSelectedYearId(cur.id);
        }
      })
      .catch(() => {});
  }, [selectedYearId]);

  const loadData = useCallback(
    async (showSpinner = false) => {
      if (showSpinner) setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      if (selectedYearId) params.set("academic_year_id", selectedYearId);
      const qs = params.toString() ? `?${params.toString()}` : "";

      try {
        if (tab === "reimbursements") {
          const res = await apiRequest<{ items: ReimbursementRequest[] }>(
            `/api/v1/reimbursements${qs}`
          );
          setReimbursements(res.items);
          const next: Record<string, { status: ReimbursementStatus; notes: string }> = {};
          res.items.forEach((r) => {
            next[r.id] = { status: r.status, notes: r.treasurer_notes || "" };
          });
          setReimbDrafts(next);
        } else if (tab === "dues") {
          const res = await apiRequest<{ items: DuesSubmission[] }>(`/api/v1/dues${qs}`);
          setDuesList(res.items);
          const next: Record<string, { status: DuesStatus; tier: DuesTier; notes: string }> = {};
          res.items.forEach((d) => {
            next[d.id] = { status: d.status, tier: d.tier, notes: d.treasurer_notes || "" };
          });
          setDuesDrafts(next);
        } else {
          const res = await apiRequest<{
            items: DuesStatusRow[];
            summary: DuesStatusSummary;
          }>(`/api/v1/dues/status${qs}`);
          setDuesRoster(res.items);
          setDuesSummary(res.summary);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load treasury data.");
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [tab, selectedYearId]
  );

  useEffect(() => {
    loadData(true);
  }, [loadData]);

  const toggleExpand = (id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
    setFlashMessage(null);
  };

  const handleSaveReimbursement = async (id: string) => {
    const draft = reimbDrafts[id];
    if (!draft) return;
    setSavingId(id);
    setError(null);
    setFlashMessage(null);
    try {
      await apiRequest(`/api/v1/reimbursements/${id}`, {
        method: "PATCH",
        body: { status: draft.status, treasurer_notes: draft.notes },
      });
      await loadData();
      const movedToArchive = view === "todo" && !REIMB_TODO_STATUSES.has(draft.status);
      const movedToTodo = view === "archive" && REIMB_TODO_STATUSES.has(draft.status);
      if (movedToArchive) {
        setExpandedId(null);
        setFlashMessage("Request updated and moved to Archive.");
      } else if (movedToTodo) {
        setExpandedId(null);
        setFlashMessage("Request reopened and moved back to To Do.");
      } else {
        setFlashMessage("Reimbursement updated.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update reimbursement.");
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveDues = async (id: string) => {
    const draft = duesDrafts[id];
    if (!draft) return;
    setSavingId(id);
    setError(null);
    setFlashMessage(null);
    try {
      await apiRequest(`/api/v1/dues/${id}`, {
        method: "PATCH",
        body: { status: draft.status, tier: draft.tier, treasurer_notes: draft.notes },
      });
      await loadData();
      const movedToArchive = view === "todo" && !DUES_TODO_STATUSES.has(draft.status);
      const movedToTodo = view === "archive" && DUES_TODO_STATUSES.has(draft.status);
      if (movedToArchive) {
        setExpandedId(null);
        setFlashMessage("Dues submission updated and moved to Archive.");
      } else if (movedToTodo) {
        setExpandedId(null);
        setFlashMessage("Dues submission reopened and moved back to To Do.");
      } else {
        setFlashMessage("Dues submission updated.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update dues submission.");
    } finally {
      setSavingId(null);
    }
  };

  const openReimbAttachment = async (id: string, kind: "cc" | "receipt") => {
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

  const openDuesProof = async (id: string) => {
    try {
      const res = await apiRequest<{ item: DuesSubmission }>(`/api/v1/dues/${id}`);
      if (res.item.proof_url) {
        setPreview({ title: "Dues Payment Proof", url: res.item.proof_url });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load dues proof.");
    }
  };

  const availableStatusOptions =
    tab === "reimbursements"
      ? REIMB_STATUSES.filter((s) =>
          view === "todo" ? REIMB_TODO_STATUSES.has(s.value) : !REIMB_TODO_STATUSES.has(s.value)
        )
      : tab === "dues"
        ? DUES_STATUSES.filter((s) =>
            view === "todo" ? DUES_TODO_STATUSES.has(s.value) : !DUES_TODO_STATUSES.has(s.value)
          )
        : [
            { value: "complete", label: "Paid (Complete)" },
            { value: "pending_approval", label: "Pending Approval" },
            { value: "denied", label: "Denied" },
            { value: "unpaid", label: "Unpaid" },
          ];

  const q = search.trim().toLowerCase();

  const filteredReimbursements = reimbursements.filter((r) => {
    const inView =
      view === "todo" ? REIMB_TODO_STATUSES.has(r.status) : !REIMB_TODO_STATUSES.has(r.status);
    if (!inView) return false;
    if (statusFilter && r.status !== statusFilter) return false;
    if (!q) return true;
    const name = r.member ? `${r.member.first_name} ${r.member.last_name}`.toLowerCase() : "";
    const email = r.member?.email.toLowerCase() || "";
    return name.includes(q) || email.includes(q) || r.description.toLowerCase().includes(q);
  });

  const filteredDues = duesList.filter((d) => {
    const inView =
      view === "todo" ? DUES_TODO_STATUSES.has(d.status) : !DUES_TODO_STATUSES.has(d.status);
    if (!inView) return false;
    if (statusFilter && d.status !== statusFilter) return false;
    if (!q) return true;
    const name = d.member ? `${d.member.first_name} ${d.member.last_name}`.toLowerCase() : "";
    const email = d.member?.email.toLowerCase() || "";
    return name.includes(q) || email.includes(q) || d.tier.toLowerCase().includes(q);
  });

  const filteredRoster = duesRoster.filter((row) => {
    if (statusFilter && row.dues_status !== statusFilter) return false;
    if (!q) return true;
    const name = `${row.first_name} ${row.last_name}`.toLowerCase();
    return name.includes(q) || row.email.toLowerCase().includes(q);
  });

  const yearLabel = years.find((y) => y.id === selectedYearId)?.label || "all-years";

  const handleExportCsv = () => {
    if (tab === "reimbursements") {
      const headers = [
        "Member",
        "Email",
        "Academic Year",
        "Description",
        "Amount",
        "Status",
        "Submitted",
        "Last Reviewed",
        "Treasurer Notes",
      ];
      const rows = filteredReimbursements.map((r) => [
        r.member ? `${r.member.first_name} ${r.member.last_name}` : "",
        r.member?.email || "",
        r.academic_years?.label || "",
        r.description,
        formatCurrency(r.amount_cents),
        r.status,
        formatDate(r.created_at),
        r.reviewed_at ? formatDate(r.reviewed_at) : "",
        r.treasurer_notes || "",
      ]);
      downloadCsv(`purdue-triathlon-reimbursements-${yearLabel}-${view}.csv`, headers, rows);
    } else if (tab === "dues") {
      const headers = [
        "Member",
        "Email",
        "Academic Year",
        "Tier",
        "Amount",
        "Status",
        "Updated",
        "Last Reviewed",
        "Treasurer Notes",
      ];
      const rows = filteredDues.map((d) => [
        d.member ? `${d.member.first_name} ${d.member.last_name}` : "",
        d.member?.email || "",
        d.academic_years?.label || "",
        d.tier,
        formatCurrency(d.amount_cents),
        d.status,
        formatDate(d.updated_at),
        d.reviewed_at ? formatDate(d.reviewed_at) : "",
        d.treasurer_notes || "",
      ]);
      downloadCsv(`purdue-triathlon-dues-verification-${yearLabel}-${view}.csv`, headers, rows);
    } else {
      const headers = [
        "First Name",
        "Last Name",
        "Email",
        "T-Shirt Size",
        "Alumni",
        "Dues Status",
        "Tier",
        "Amount",
        "Last Updated",
        "Treasurer Notes",
      ];
      const rows = filteredRoster.map((row) => [
        row.first_name,
        row.last_name,
        row.email,
        row.tshirt_size,
        row.is_alumni ? "Yes" : "No",
        row.dues_status,
        row.dues?.tier || "",
        row.dues ? formatCurrency(row.dues.amount_cents) : "",
        row.dues ? formatDate(row.dues.updated_at) : "",
        row.dues?.treasurer_notes || "",
      ]);
      downloadCsv(`purdue-triathlon-dues-status-${yearLabel}.csv`, headers, rows);
    }
  };

  const activeRowCount =
    tab === "reimbursements"
      ? filteredReimbursements.length
      : tab === "dues"
        ? filteredDues.length
        : filteredRoster.length;

  const isQueueTab = tab !== "dues_status";

  const listToolbar = (
    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
      <div className="flex flex-wrap items-center gap-2">
        {isQueueTab && (
          <div className="inline-flex rounded-lg border border-neutral-200 bg-neutral-100 p-0.5">
            <button
              type="button"
              onClick={() => {
                setView("todo");
                setStatusFilter("");
                setExpandedId(null);
                setFlashMessage(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition ${
                view === "todo"
                  ? "bg-purdue-black text-white shadow-xs"
                  : "text-neutral-600 hover:text-purdue-black"
              }`}
            >
              <Inbox className="h-3.5 w-3.5" />
              To Do
            </button>
            <button
              type="button"
              onClick={() => {
                setView("archive");
                setStatusFilter("");
                setExpandedId(null);
                setFlashMessage(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition ${
                view === "archive"
                  ? "bg-purdue-black text-white shadow-xs"
                  : "text-neutral-600 hover:text-purdue-black"
              }`}
            >
              <Archive className="h-3.5 w-3.5" />
              Archive
            </button>
          </div>
        )}

        <input
          className="input-field w-48 py-1.5 text-xs"
          placeholder={tab === "reimbursements" ? "Search member or item…" : "Search member…"}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search treasury entries"
        />

        <select
          className="input-field w-auto py-1.5 text-xs"
          value={selectedYearId}
          onChange={(e) => {
            setSelectedYearId(e.target.value);
            setExpandedId(null);
          }}
          aria-label="Filter by academic year"
        >
          {tab !== "dues_status" && <option value="">All Years</option>}
          {years.map((yr) => (
            <option key={yr.id} value={yr.id}>
              {yr.label} {yr.is_current ? "(Current)" : ""}
            </option>
          ))}
        </select>

        {availableStatusOptions.length > 1 && (
          <select
            className="input-field w-auto py-1.5 text-xs"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setExpandedId(null);
            }}
            aria-label="Filter by status"
          >
            <option value="">
              {tab === "dues_status"
                ? "All Statuses"
                : view === "todo"
                  ? "All Pending"
                  : "All Archived"}
            </option>
            {availableStatusOptions.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        )}
      </div>

      <button
        type="button"
        disabled={loading || activeRowCount === 0}
        onClick={handleExportCsv}
        className="btn-secondary self-start px-3 py-1.5 text-xs sm:self-auto"
      >
        <Download className="h-3.5 w-3.5" />
        Export CSV
      </button>
    </div>
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-purdue-black">Treasury Dashboard</h1>
        <p className="mt-1 text-sm text-neutral-600">
          {tab === "dues_status"
            ? "Full member dues status overview across all active club members."
            : view === "todo"
              ? "Items needing review or approval. Completed and denied items live in Archive."
              : "Archived completed and denied treasury records."}
        </p>
      </div>

      {!canWrite && (
        <div className="flex items-center gap-2.5 rounded-lg border border-purdue-gold bg-purdue-gold-soft px-4 py-3 text-sm text-purdue-gold-dark">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>
            <strong>Read-Only Access:</strong> You can inspect all treasury records and proofs, but
            only the Treasurer, President, or Vice President can approve or modify entries.
          </span>
        </div>
      )}

      {/* Full-Width Uncrowded Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-neutral-200">
        <button
          type="button"
          onClick={() => {
            setTab("reimbursements");
            setStatusFilter("");
            setExpandedId(null);
            setFlashMessage(null);
          }}
          className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            tab === "reimbursements"
              ? "border-purdue-black text-purdue-black"
              : "border-transparent text-neutral-500 hover:text-purdue-black"
          }`}
        >
          Reimbursement Requests
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("dues");
            setStatusFilter("");
            setExpandedId(null);
            setFlashMessage(null);
          }}
          className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            tab === "dues"
              ? "border-purdue-black text-purdue-black"
              : "border-transparent text-neutral-500 hover:text-purdue-black"
          }`}
        >
          Dues Verification
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("dues_status");
            setStatusFilter("");
            setExpandedId(null);
            setFlashMessage(null);
          }}
          className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            tab === "dues_status"
              ? "border-purdue-black text-purdue-black"
              : "border-transparent text-neutral-500 hover:text-purdue-black"
          }`}
        >
          Dues Status
        </button>
      </div>

      {flashMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {flashMessage}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Reimbursements Compact List */}
      {tab === "reimbursements" && (
        <div className="space-y-3">
          {listToolbar}
          <div className="card overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-sm text-neutral-500">
                Loading reimbursements…
              </div>
            ) : filteredReimbursements.length === 0 ? (
              <div className="p-10 text-center">
                {view === "todo" ? (
                  <div className="flex flex-col items-center gap-2">
                    <CheckCircle2 className="h-7 w-7 text-emerald-600" />
                    <p className="text-sm font-semibold text-purdue-black">All caught up</p>
                    <p className="text-xs text-neutral-500">
                      No pending reimbursement requests to review.
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-neutral-500">
                    No archived reimbursement requests match the selected filters.
                  </p>
                )}
              </div>
            ) : (
              <div>
                <div className="hidden grid-cols-12 items-center gap-3 border-b border-neutral-200 bg-neutral-50 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-neutral-500 md:grid">
                  <div className="col-span-3">Member</div>
                  <div className="col-span-3">Description</div>
                  <div className="col-span-2 text-right">Amount</div>
                  <div className="col-span-2 text-right">Date</div>
                  <div className="col-span-2 text-right">Status</div>
                </div>

                <div className="divide-y divide-neutral-200">
                  {filteredReimbursements.map((req) => {
                    const isOpen = expandedId === req.id;
                    const draft = reimbDrafts[req.id] || {
                      status: req.status,
                      notes: req.treasurer_notes || "",
                    };
                    const memberName = req.member
                      ? `${req.member.first_name} ${req.member.last_name}`
                      : "Member";

                    return (
                      <div key={req.id}>
                        <button
                          type="button"
                          onClick={() => toggleExpand(req.id)}
                          className={`grid w-full grid-cols-1 items-center gap-2 px-4 py-3 text-left transition hover:bg-neutral-50 md:grid-cols-12 md:gap-3 ${
                            isOpen ? "bg-purdue-gold-soft/60" : "bg-white"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2 md:col-span-3">
                            {isOpen ? (
                              <ChevronDown className="h-4 w-4 shrink-0 text-purdue-gold-dark" />
                            ) : (
                              <ChevronRight className="h-4 w-4 shrink-0 text-neutral-400" />
                            )}
                            <span className="truncate text-sm font-semibold text-purdue-black">
                              {memberName}
                            </span>
                            {req.member?.deleted_at && (
                              <span className="shrink-0 rounded bg-neutral-200 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-700">
                                Deactivated
                              </span>
                            )}
                          </div>

                          <div className="truncate pl-6 text-sm text-neutral-600 md:col-span-3 md:pl-0">
                            {req.description}
                          </div>

                          <div className="flex items-center justify-between pl-6 md:col-span-2 md:block md:pl-0 md:text-right">
                            <span className="text-xs text-neutral-400 md:hidden">Amount</span>
                            <span className="text-sm font-bold text-purdue-black">
                              {formatCurrency(req.amount_cents)}
                            </span>
                          </div>

                          <div className="hidden text-right text-xs text-neutral-500 md:col-span-2 md:block">
                            {formatDate(req.created_at)}
                          </div>

                          <div className="flex items-center justify-between pl-6 md:col-span-2 md:justify-end md:pl-0">
                            <span className="text-xs text-neutral-400 md:hidden">
                              {formatDate(req.created_at)}
                            </span>
                            <StatusBadge status={req.status} />
                          </div>
                        </button>

                        {isOpen && (
                          <div className="space-y-4 border-l-4 border-l-purdue-gold border-t border-neutral-200 bg-neutral-50/80 px-5 py-4">
                            <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-4">
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                                  Member Email
                                </p>
                                <p className="mt-0.5 font-medium text-neutral-800">
                                  {req.member?.email || "—"}
                                </p>
                              </div>
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                                  Academic Year
                                </p>
                                <p className="mt-0.5 font-medium text-neutral-800">
                                  {req.academic_years?.label || "—"}
                                </p>
                              </div>
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                                  Submitted
                                </p>
                                <p className="mt-0.5 font-medium text-neutral-800">
                                  {formatDate(req.created_at)}
                                </p>
                              </div>
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                                  Last Reviewed
                                </p>
                                <p className="mt-0.5 font-medium text-neutral-800">
                                  {req.reviewed_at
                                    ? formatDate(req.reviewed_at)
                                    : "Not reviewed yet"}
                                </p>
                              </div>
                            </div>

                            <div>
                              <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                                Full Expense Description
                              </p>
                              <p className="mt-0.5 text-sm text-neutral-800">{req.description}</p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openReimbAttachment(req.id, "cc")}
                                className="btn-secondary px-3 py-1.5 text-xs"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                View CC Statement
                              </button>
                              <button
                                type="button"
                                onClick={() => openReimbAttachment(req.id, "receipt")}
                                className="btn-secondary px-3 py-1.5 text-xs"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                View Receipt
                              </button>
                            </div>

                            {canWrite ? (
                              <div className="grid grid-cols-1 gap-3 rounded-lg border border-neutral-200 bg-white p-3.5 md:grid-cols-12">
                                <div className="md:col-span-4">
                                  <label className="label-text">Status</label>
                                  <select
                                    className="input-field"
                                    value={draft.status}
                                    onChange={(e) =>
                                      setReimbDrafts((prev) => ({
                                        ...prev,
                                        [req.id]: {
                                          ...draft,
                                          status: e.target.value as ReimbursementStatus,
                                        },
                                      }))
                                    }
                                  >
                                    {REIMB_STATUSES.map((s) => (
                                      <option key={s.value} value={s.value}>
                                        {s.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="md:col-span-6">
                                  <label className="label-text">Treasurer Notes</label>
                                  <input
                                    className="input-field"
                                    placeholder="Optional BOSO tracking # or denial reason"
                                    value={draft.notes}
                                    onChange={(e) =>
                                      setReimbDrafts((prev) => ({
                                        ...prev,
                                        [req.id]: { ...draft, notes: e.target.value },
                                      }))
                                    }
                                  />
                                </div>
                                <div className="flex items-end md:col-span-2">
                                  <button
                                    type="button"
                                    disabled={savingId === req.id}
                                    onClick={() => handleSaveReimbursement(req.id)}
                                    className="btn-primary w-full"
                                  >
                                    {savingId === req.id ? "Saving…" : "Save"}
                                  </button>
                                </div>
                              </div>
                            ) : (
                              req.treasurer_notes && (
                                <div className="rounded-lg border border-neutral-200 bg-white px-3.5 py-2.5 text-xs text-neutral-700">
                                  <span className="font-semibold text-purdue-black">
                                    Treasurer Notes:{" "}
                                  </span>
                                  {req.treasurer_notes}
                                </div>
                              )
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Dues Verification Compact List */}
      {tab === "dues" && (
        <div className="space-y-3">
          {listToolbar}
          <div className="card overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-sm text-neutral-500">
                Loading dues submissions…
              </div>
            ) : filteredDues.length === 0 ? (
              <div className="p-10 text-center">
                {view === "todo" ? (
                  <div className="flex flex-col items-center gap-2">
                    <CheckCircle2 className="h-7 w-7 text-emerald-600" />
                    <p className="text-sm font-semibold text-purdue-black">All caught up</p>
                    <p className="text-xs text-neutral-500">
                      No pending dues submissions waiting for verification.
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-neutral-500">
                    No archived dues submissions match the selected filters.
                  </p>
                )}
              </div>
            ) : (
              <div>
                <div className="hidden grid-cols-12 items-center gap-3 border-b border-neutral-200 bg-neutral-50 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-neutral-500 md:grid">
                  <div className="col-span-4">Member</div>
                  <div className="col-span-3">Tier</div>
                  <div className="col-span-1">Year</div>
                  <div className="col-span-2 text-right">Updated</div>
                  <div className="col-span-2 text-right">Status</div>
                </div>

                <div className="divide-y divide-neutral-200">
                  {filteredDues.map((dues) => {
                    const isOpen = expandedId === dues.id;
                    const draft = duesDrafts[dues.id] || {
                      status: dues.status,
                      tier: dues.tier,
                      notes: dues.treasurer_notes || "",
                    };
                    const memberName = dues.member
                      ? `${dues.member.first_name} ${dues.member.last_name}`
                      : "Member";

                    return (
                      <div key={dues.id}>
                        <button
                          type="button"
                          onClick={() => toggleExpand(dues.id)}
                          className={`grid w-full grid-cols-1 items-center gap-2 px-4 py-3 text-left transition hover:bg-neutral-50 md:grid-cols-12 md:gap-3 ${
                            isOpen ? "bg-purdue-gold-soft/60" : "bg-white"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2 md:col-span-4">
                            {isOpen ? (
                              <ChevronDown className="h-4 w-4 shrink-0 text-purdue-gold-dark" />
                            ) : (
                              <ChevronRight className="h-4 w-4 shrink-0 text-neutral-400" />
                            )}
                            <span className="truncate text-sm font-semibold text-purdue-black">
                              {memberName}
                            </span>
                            {dues.member?.deleted_at && (
                              <span className="shrink-0 rounded bg-neutral-200 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-700">
                                Deactivated
                              </span>
                            )}
                          </div>

                          <div className="pl-6 md:col-span-3 md:pl-0">
                            <StatusBadge status={dues.tier} />
                          </div>

                          <div className="hidden text-xs font-medium text-neutral-600 md:col-span-1 md:block">
                            {dues.academic_years?.label || "—"}
                          </div>

                          <div className="hidden text-right text-xs text-neutral-500 md:col-span-2 md:block">
                            {formatDate(dues.updated_at)}
                          </div>

                          <div className="flex items-center justify-between pl-6 md:col-span-2 md:justify-end md:pl-0">
                            <span className="text-xs text-neutral-400 md:hidden">
                              {dues.academic_years?.label} · {formatDate(dues.updated_at)}
                            </span>
                            <StatusBadge status={dues.status} />
                          </div>
                        </button>

                        {isOpen && (
                          <div className="space-y-4 border-l-4 border-l-purdue-gold border-t border-neutral-200 bg-neutral-50/80 px-5 py-4">
                            <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-4">
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                                  Member Email
                                </p>
                                <p className="mt-0.5 font-medium text-neutral-800">
                                  {dues.member?.email || "—"}
                                </p>
                              </div>
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                                  Amount
                                </p>
                                <p className="mt-0.5 font-bold text-purdue-black">
                                  {formatCurrency(dues.amount_cents)}
                                </p>
                              </div>
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                                  Submitted / Updated
                                </p>
                                <p className="mt-0.5 font-medium text-neutral-800">
                                  {formatDate(dues.updated_at)}
                                </p>
                              </div>
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                                  Last Reviewed
                                </p>
                                <p className="mt-0.5 font-medium text-neutral-800">
                                  {dues.reviewed_at
                                    ? formatDate(dues.reviewed_at)
                                    : "Not reviewed yet"}
                                </p>
                              </div>
                            </div>

                            <div>
                              <button
                                type="button"
                                onClick={() => openDuesProof(dues.id)}
                                className="btn-secondary px-3 py-1.5 text-xs"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                View Payment Proof
                              </button>
                            </div>

                            {canWrite ? (
                              <div className="grid grid-cols-1 gap-3 rounded-lg border border-neutral-200 bg-white p-3.5 md:grid-cols-12">
                                <div className="md:col-span-3">
                                  <label className="label-text">Tier</label>
                                  <select
                                    className="input-field"
                                    value={draft.tier}
                                    onChange={(e) =>
                                      setDuesDrafts((prev) => ({
                                        ...prev,
                                        [dues.id]: { ...draft, tier: e.target.value as DuesTier },
                                      }))
                                    }
                                  >
                                    {DUES_TIERS.map((t) => (
                                      <option key={t.value} value={t.value}>
                                        {t.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="md:col-span-3">
                                  <label className="label-text">Status</label>
                                  <select
                                    className="input-field"
                                    value={draft.status}
                                    onChange={(e) =>
                                      setDuesDrafts((prev) => ({
                                        ...prev,
                                        [dues.id]: {
                                          ...draft,
                                          status: e.target.value as DuesStatus,
                                        },
                                      }))
                                    }
                                  >
                                    {DUES_STATUSES.map((s) => (
                                      <option key={s.value} value={s.value}>
                                        {s.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="md:col-span-4">
                                  <label className="label-text">Treasurer Notes</label>
                                  <input
                                    className="input-field"
                                    placeholder="Optional note or denial reason"
                                    value={draft.notes}
                                    onChange={(e) =>
                                      setDuesDrafts((prev) => ({
                                        ...prev,
                                        [dues.id]: { ...draft, notes: e.target.value },
                                      }))
                                    }
                                  />
                                </div>
                                <div className="flex items-end md:col-span-2">
                                  <button
                                    type="button"
                                    disabled={savingId === dues.id}
                                    onClick={() => handleSaveDues(dues.id)}
                                    className="btn-primary w-full"
                                  >
                                    {savingId === dues.id ? "Saving…" : "Save"}
                                  </button>
                                </div>
                              </div>
                            ) : (
                              dues.treasurer_notes && (
                                <div className="rounded-lg border border-neutral-200 bg-white px-3.5 py-2.5 text-xs text-neutral-700">
                                  <span className="font-semibold text-purdue-black">
                                    Treasurer Notes:{" "}
                                  </span>
                                  {dues.treasurer_notes}
                                </div>
                              )
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Dues Status Full Roster Tab */}
      {tab === "dues_status" && (
        <div className="space-y-4">
          {/* Summary Cards (clickable filters) */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <button
              type="button"
              onClick={() =>
                setStatusFilter((prev) => (prev === "complete" ? "" : "complete"))
              }
              className={`card p-4 text-left transition ${
                statusFilter === "complete"
                  ? "border-emerald-500 bg-emerald-50/70"
                  : "hover:border-neutral-300"
              }`}
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                Paid
              </p>
              <p className="mt-1 text-2xl font-bold text-purdue-black">
                {duesSummary.paid_count}
              </p>
              <p className="mt-0.5 text-xs font-medium text-neutral-500">
                {formatCurrency(duesSummary.total_collected_cents)} collected
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                setStatusFilter((prev) =>
                  prev === "pending_approval" ? "" : "pending_approval"
                )
              }
              className={`card p-4 text-left transition ${
                statusFilter === "pending_approval"
                  ? "border-amber-500 bg-amber-50/70"
                  : "hover:border-neutral-300"
              }`}
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                Pending
              </p>
              <p className="mt-1 text-2xl font-bold text-purdue-black">
                {duesSummary.pending_count}
              </p>
              <p className="mt-0.5 text-xs text-neutral-500">Awaiting review</p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((prev) => (prev === "denied" ? "" : "denied"))}
              className={`card p-4 text-left transition ${
                statusFilter === "denied"
                  ? "border-red-400 bg-red-50/70"
                  : "hover:border-neutral-300"
              }`}
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-red-700">
                Denied
              </p>
              <p className="mt-1 text-2xl font-bold text-purdue-black">
                {duesSummary.denied_count}
              </p>
              <p className="mt-0.5 text-xs text-neutral-500">Needs resubmission</p>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter((prev) => (prev === "unpaid" ? "" : "unpaid"))}
              className={`card p-4 text-left transition ${
                statusFilter === "unpaid"
                  ? "border-purdue-black bg-purdue-gold-soft"
                  : "hover:border-neutral-300"
              }`}
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                Unpaid
              </p>
              <p className="mt-1 text-2xl font-bold text-purdue-black">
                {duesSummary.unpaid_count}
              </p>
              <p className="mt-0.5 text-xs text-neutral-500">
                of {duesSummary.total_members} active members
              </p>
            </button>
          </div>

          <div className="space-y-3">
            {listToolbar}
            {/* Compact Member Dues Roster */}
            <div className="card overflow-hidden">
              {loading ? (
                <div className="p-8 text-center text-sm text-neutral-500">
                  Loading dues status roster…
                </div>
              ) : filteredRoster.length === 0 ? (
                <div className="p-8 text-center text-sm text-neutral-500">
                  No members match the selected filter.
                </div>
              ) : (
                <div>
                  <div className="hidden grid-cols-12 items-center gap-3 border-b border-neutral-200 bg-neutral-50 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-neutral-500 md:grid">
                    <div className="col-span-5">Member</div>
                    <div className="col-span-3">Tier</div>
                    <div className="col-span-2 text-right">Amount</div>
                    <div className="col-span-2 text-right">Status</div>
                  </div>

                  <div className="divide-y divide-neutral-200">
                    {filteredRoster.map((row) => {
                      const isOpen = expandedId === row.user_id;
                      return (
                        <div key={row.user_id}>
                          <button
                            type="button"
                            onClick={() => toggleExpand(row.user_id)}
                            className={`grid w-full grid-cols-1 items-center gap-2 px-4 py-2.5 text-left transition hover:bg-neutral-50 md:grid-cols-12 md:gap-3 ${
                              isOpen ? "bg-purdue-gold-soft/60" : "bg-white"
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2 md:col-span-5">
                              {isOpen ? (
                                <ChevronDown className="h-4 w-4 shrink-0 text-purdue-gold-dark" />
                              ) : (
                                <ChevronRight className="h-4 w-4 shrink-0 text-neutral-400" />
                              )}
                              <span className="truncate text-sm font-semibold text-purdue-black">
                                {row.first_name} {row.last_name}
                              </span>
                              {row.is_alumni && (
                                <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold text-neutral-600">
                                  Alumni
                                </span>
                              )}
                            </div>

                            <div className="pl-6 md:col-span-3 md:pl-0">
                              {row.dues ? (
                                <StatusBadge status={row.dues.tier} />
                              ) : (
                                <span className="text-xs text-neutral-400">—</span>
                              )}
                            </div>

                            <div className="hidden text-right text-sm font-semibold text-purdue-black md:col-span-2 md:block">
                              {row.dues ? formatCurrency(row.dues.amount_cents) : "—"}
                            </div>

                            <div className="flex items-center justify-between pl-6 md:col-span-2 md:justify-end md:pl-0">
                              <span className="text-xs text-neutral-400 md:hidden">
                                {row.dues ? formatCurrency(row.dues.amount_cents) : "No submission"}
                              </span>
                              <StatusBadge status={row.dues_status} />
                            </div>
                          </button>

                          {isOpen && (
                            <div className="space-y-3 border-l-4 border-l-purdue-gold border-t border-neutral-200 bg-neutral-50/80 px-5 py-4 text-sm">
                              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                                <div>
                                  <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                                    Email
                                  </p>
                                  <p className="mt-0.5 truncate font-medium text-neutral-800">
                                    {row.email}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                                    T-Shirt Size
                                  </p>
                                  <p className="mt-0.5 font-medium text-neutral-800">
                                    {row.tshirt_size}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                                    Last Updated
                                  </p>
                                  <p className="mt-0.5 font-medium text-neutral-800">
                                    {row.dues
                                      ? formatDate(row.dues.updated_at)
                                      : "Never submitted"}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                                    Reviewed
                                  </p>
                                  <p className="mt-0.5 font-medium text-neutral-800">
                                    {row.dues?.reviewed_at
                                      ? formatDate(row.dues.reviewed_at)
                                      : "—"}
                                  </p>
                                </div>
                              </div>

                              {row.dues?.treasurer_notes && (
                                <div className="rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-xs text-neutral-700">
                                  <span className="font-semibold text-purdue-black">
                                    Treasurer Notes:{" "}
                                  </span>
                                  {row.dues.treasurer_notes}
                                </div>
                              )}

                              {row.dues && (
                                <div>
                                  <button
                                    type="button"
                                    onClick={() => openDuesProof(row.dues!.id)}
                                    className="btn-secondary px-3 py-1.5 text-xs"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                    View Payment Proof
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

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
