import React, { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Download, Plus, ShieldAlert, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { apiRequest, formatCurrency, formatDate } from "../../lib/api";
import { downloadCsv } from "../../lib/csv";
import { StatusBadge } from "../../components/StatusBadge";
import type { AcademicYear, EnrichedMember, OfficerRole } from "../../types/api";

export function MembersDashboardPage() {
  const { me, refreshMe } = useAuth();
  const canWrite = Boolean(me?.permissions.members.write);

  const [tab, setTab] = useState<"members" | "years">("members");
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<string>(
    me?.current_academic_year?.id || ""
  );
  const [roles, setRoles] = useState<OfficerRole[]>([]);
  const [members, setMembers] = useState<EnrichedMember[]>([]);
  const [includeDeleted, setIncludeDeleted] = useState(false);
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [roleDrafts, setRoleDrafts] = useState<Record<string, string>>({});

  // Academic year creation & due date edits
  const [showYearForm, setShowYearForm] = useState(false);
  const [yrLabel, setYrLabel] = useState("");
  const [yrStart, setYrStart] = useState("");
  const [yrEnd, setYrEnd] = useState("");
  const [yrDue, setYrDue] = useState("");
  const [yrCurrent, setYrCurrent] = useState(false);
  const [dueDateDrafts, setDueDateDrafts] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadYearsAndRoles = useCallback(async () => {
    const [yrRes, roleRes] = await Promise.all([
      apiRequest<{ items: AcademicYear[] }>("/api/v1/academic-years"),
      apiRequest<{ items: OfficerRole[] }>("/api/v1/officer-roles"),
    ]);
    setYears(yrRes.items);
    setRoles(roleRes.items);
    const drafts: Record<string, string> = {};
    yrRes.items.forEach((y) => {
      drafts[y.id] = y.dues_due_date;
    });
    setDueDateDrafts(drafts);
    if (!selectedYearId && yrRes.items.length > 0) {
      const cur = yrRes.items.find((y) => y.is_current) || yrRes.items[0];
      setSelectedYearId(cur.id);
    }
  }, [selectedYearId]);

  const loadMembers = useCallback(
    async (showSpinner = false) => {
      if (showSpinner) setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      if (selectedYearId) params.set("academic_year_id", selectedYearId);
      if (includeDeleted) params.set("include_deleted", "true");
      try {
        const res = await apiRequest<{ items: EnrichedMember[] }>(
          `/api/v1/members?${params.toString()}`
        );
        setMembers(res.items);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load members.");
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [selectedYearId, includeDeleted]
  );

  useEffect(() => {
    loadYearsAndRoles().catch(() => {});
  }, [loadYearsAndRoles]);

  useEffect(() => {
    loadMembers(true);
  }, [loadMembers]);

  const handleAssignRole = async (userId: string) => {
    const roleId = roleDrafts[userId];
    if (!roleId || !selectedYearId) return;
    setError(null);
    setMessage(null);
    try {
      await apiRequest("/api/v1/officer-assignments", {
        method: "POST",
        body: { user_id: userId, role_id: Number(roleId), academic_year_id: selectedYearId },
      });
      setRoleDrafts((prev) => ({ ...prev, [userId]: "" }));
      await loadMembers();
      await refreshMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to assign role.");
    }
  };

  const handleRevokeRole = async (assignmentId: string) => {
    setError(null);
    try {
      await apiRequest(`/api/v1/officer-assignments/${assignmentId}`, { method: "DELETE" });
      await loadMembers();
      await refreshMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke role.");
    }
  };

  const handleCreateYear = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await apiRequest("/api/v1/academic-years", {
        method: "POST",
        body: {
          label: yrLabel.trim(),
          start_date: yrStart,
          end_date: yrEnd,
          dues_due_date: yrDue,
          is_current: yrCurrent,
        },
      });
      setYrLabel("");
      setYrStart("");
      setYrEnd("");
      setYrDue("");
      setYrCurrent(false);
      setShowYearForm(false);
      await loadYearsAndRoles();
      await refreshMe();
      setMessage("Academic year created.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create academic year.");
    }
  };

  const handleSaveDueDate = async (yearId: string) => {
    const dues_due_date = dueDateDrafts[yearId];
    if (!dues_due_date) return;
    setError(null);
    setMessage(null);
    try {
      await apiRequest(`/api/v1/academic-years/${yearId}`, {
        method: "PATCH",
        body: { dues_due_date },
      });
      await loadYearsAndRoles();
      await refreshMe();
      setMessage("Dues due date updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update due date.");
    }
  };

  const handleSetCurrentYear = async (yearId: string) => {
    setError(null);
    setMessage(null);
    try {
      await apiRequest(`/api/v1/academic-years/${yearId}`, {
        method: "PATCH",
        body: { is_current: true },
      });
      setSelectedYearId(yearId);
      await loadYearsAndRoles();
      await refreshMe();
      setMessage("Active academic year updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update active year.");
    }
  };

  const filteredMembers = members.filter((m) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    const roleMatch = (m.officer_assignments || []).some((a) =>
      a.officer_roles?.name.toLowerCase().includes(q)
    );
    return (
      `${m.first_name} ${m.last_name}`.toLowerCase().includes(q) ||
      m.email.toLowerCase().includes(q) ||
      roleMatch
    );
  });

  const handleExportMembersCsv = () => {
    const selectedYearLabel =
      years.find((y) => y.id === selectedYearId)?.label || "all-years";
    const headers = [
      "First Name",
      "Last Name",
      "Email",
      "T-Shirt Size",
      "USAT Number",
      "Officer Roles",
      "Dues Tier",
      "Dues Status",
      "Dues Amount",
      "Volunteer Events Attended",
      "Nationals Eligible",
      "Alumni",
      "Graduation Year",
      "Alumni Contact Email",
      "Account Status",
    ];
    const rows = filteredMembers.map((m) => [
      m.first_name,
      m.last_name,
      m.email,
      m.tshirt_size,
      m.usat_number || "",
      (m.officer_assignments || [])
        .map((a) => a.officer_roles?.name)
        .filter(Boolean)
        .join("; "),
      m.dues ? m.dues.tier : "",
      m.dues ? m.dues.status : m.is_alumni ? "exempt_alumni" : "unpaid",
      m.dues ? formatCurrency(m.dues.amount_cents) : "",
      m.volunteer_attended_count ?? 0,
      m.nationals_eligible ? "Yes" : "No",
      m.is_alumni ? "Yes" : "No",
      m.graduation_year ?? "",
      m.is_alumni && !m.hide_alumni_email ? m.alumni_email || "" : "",
      m.deleted_at ? "Deactivated" : "Active",
    ]);
    downloadCsv(`purdue-triathlon-members-${selectedYearLabel}.csv`, headers, rows);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-purdue-black">Members, Roles & Academic Years</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Click any member to view full profile details and manage officer role assignments.
        </p>
      </div>

      {!canWrite && (
        <div className="flex items-center gap-2.5 rounded-lg border border-purdue-gold bg-purdue-gold-soft px-4 py-3 text-sm text-purdue-gold-dark">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>
            <strong>Read-Only Access:</strong> Only the President and Vice President can assign
            officer roles or edit academic year settings.
          </span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-neutral-200">
        <button
          type="button"
          onClick={() => setTab("members")}
          className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            tab === "members"
              ? "border-purdue-black text-purdue-black"
              : "border-transparent text-neutral-500 hover:text-purdue-black"
          }`}
        >
          Members & Officer Roles
        </button>
        <button
          type="button"
          onClick={() => setTab("years")}
          className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            tab === "years"
              ? "border-purdue-black text-purdue-black"
              : "border-transparent text-neutral-500 hover:text-purdue-black"
          }`}
        >
          Academic Years & Due Dates
        </button>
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

      {/* Members & Officer Roles Compact List */}
      {tab === "members" && (
        <div className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-2">
              <input
                className="input-field w-64 py-1.5 text-xs"
                placeholder="Search by name, email, or role…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                className="input-field w-auto py-1.5 text-xs"
                value={selectedYearId}
                onChange={(e) => {
                  setSelectedYearId(e.target.value);
                  setExpandedId(null);
                }}
              >
                {years.map((yr) => (
                  <option key={yr.id} value={yr.id}>
                    {yr.label} {yr.is_current ? "(Current)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-neutral-600">
                <input
                  type="checkbox"
                  checked={includeDeleted}
                  onChange={(e) => setIncludeDeleted(e.target.checked)}
                  className="h-4 w-4 accent-purdue-black"
                />
                Include deactivated accounts
              </label>

              <button
                type="button"
                disabled={loading || filteredMembers.length === 0}
                onClick={handleExportMembersCsv}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            </div>
          </div>

          <div className="card overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-sm text-neutral-500">Loading members…</div>
            ) : filteredMembers.length === 0 ? (
              <div className="p-8 text-center text-sm text-neutral-500">No members found.</div>
            ) : (
              <div>
                {/* Table Header */}
                <div className="hidden grid-cols-12 items-center gap-3 border-b border-neutral-200 bg-neutral-50 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-neutral-500 md:grid">
                  <div className="col-span-4">Member</div>
                  <div className="col-span-4">Officer Role</div>
                  <div className="col-span-2 text-right">Dues</div>
                  <div className="col-span-2 text-right">Volunteer</div>
                </div>

                <div className="divide-y divide-neutral-200">
                  {filteredMembers.map((m) => {
                    const isOpen = expandedId === m.id;
                    const assignments = m.officer_assignments || [];
                    const assignedRoleIds = new Set(assignments.map((a) => a.role_id));
                    const availableRoles = roles.filter((r) => !assignedRoleIds.has(r.id));

                    return (
                      <div key={m.id}>
                        {/* Compact Summary Row */}
                        <button
                          type="button"
                          onClick={() => setExpandedId((prev) => (prev === m.id ? null : m.id))}
                          className={`grid w-full grid-cols-1 items-center gap-2 px-4 py-2.5 text-left transition hover:bg-neutral-50 md:grid-cols-12 md:gap-3 ${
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
                              {m.first_name} {m.last_name}
                            </span>
                            {m.is_alumni && (
                              <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold text-neutral-600">
                                Alumni
                              </span>
                            )}
                            {m.deleted_at && (
                              <span className="shrink-0 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                                Deactivated
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pl-6 md:col-span-4 md:pl-0">
                            {assignments.length > 0 ? (
                              assignments.map((a) => (
                                <span
                                  key={a.id}
                                  className="whitespace-nowrap rounded-full border border-purdue-gold bg-purdue-gold-soft px-2 py-0.5 text-[11px] font-semibold text-purdue-black"
                                >
                                  {a.officer_roles?.name}
                                </span>
                              ))
                            ) : (
                              <span className="text-xs text-neutral-400">Member</span>
                            )}
                          </div>

                          <div className="flex items-center justify-between pl-6 md:col-span-2 md:justify-end md:pl-0">
                            <span className="text-xs text-neutral-400 md:hidden">Dues</span>
                            {m.dues ? (
                              <StatusBadge status={m.dues.status} />
                            ) : m.is_alumni ? (
                              <span className="text-xs font-medium text-neutral-400">Exempt</span>
                            ) : (
                              <span className="text-xs font-medium text-neutral-400">Unpaid</span>
                            )}
                          </div>

                          <div className="flex items-center justify-between pl-6 md:col-span-2 md:justify-end md:pl-0">
                            <span className="text-xs text-neutral-400 md:hidden">Volunteer</span>
                            <StatusBadge
                              status={m.nationals_eligible ? "met" : "not_met"}
                              label={m.nationals_eligible ? "Met" : "Not Met"}
                            />
                          </div>
                        </button>

                        {/* Granular Detail Drawer */}
                        {isOpen && (
                          <div className="space-y-4 border-l-4 border-l-purdue-gold border-t border-neutral-200 bg-neutral-50/80 px-5 py-4">
                            <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                                  Email
                                </p>
                                <p className="mt-0.5 truncate font-medium text-neutral-800">
                                  {m.email}
                                </p>
                              </div>
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                                  T-Shirt Size
                                </p>
                                <p className="mt-0.5 font-medium text-neutral-800">
                                  {m.tshirt_size}
                                </p>
                              </div>
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                                  USAT Number
                                </p>
                                <p className="mt-0.5 font-medium text-neutral-800">
                                  {m.usat_number || "—"}
                                </p>
                              </div>
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                                  Dues / Volunteer
                                </p>
                                <p className="mt-0.5 font-medium text-neutral-800">
                                  {m.dues
                                    ? `${m.dues.tier} (${formatCurrency(m.dues.amount_cents)})`
                                    : m.is_alumni
                                      ? "Exempt (Alumni)"
                                      : "No dues"}{" "}
                                  · {m.volunteer_attended_count ?? 0} attended
                                </p>
                              </div>
                            </div>

                            {m.is_alumni && (
                              <div className="rounded-lg border border-neutral-200 bg-white px-3.5 py-2.5 text-xs text-neutral-700">
                                <span className="font-semibold text-purdue-black">Alumni: </span>
                                {m.graduation_year ? `Class of ${m.graduation_year}` : "Graduated"}
                                {m.alumni_email && !m.hide_alumni_email
                                  ? ` · Contact: ${m.alumni_email}`
                                  : m.hide_alumni_email
                                    ? " · Alumni email hidden by member"
                                    : ""}
                              </div>
                            )}

                            {/* Officer Role Management */}
                            <div className="space-y-2 border-t border-neutral-200 pt-3">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                                Officer Roles (Selected Year)
                              </p>
                              <div className="flex flex-wrap items-center gap-2">
                                {assignments.length === 0 && (
                                  <span className="text-xs text-neutral-500">
                                    No officer roles assigned.
                                  </span>
                                )}
                                {assignments.map((assign) => (
                                  <span
                                    key={assign.id}
                                    className="inline-flex items-center gap-1.5 rounded-full border border-purdue-gold bg-white px-3 py-1 text-xs font-semibold text-purdue-black"
                                  >
                                    {assign.officer_roles?.name}
                                    {canWrite && (
                                      <button
                                        type="button"
                                        onClick={() => handleRevokeRole(assign.id)}
                                        className="rounded-full p-0.5 text-neutral-500 hover:bg-red-50 hover:text-red-600"
                                        title="Revoke role"
                                      >
                                        <X className="h-3 w-3" />
                                      </button>
                                    )}
                                  </span>
                                ))}

                                {canWrite && !m.deleted_at && availableRoles.length > 0 && (
                                  <div className="flex items-center gap-1.5">
                                    <select
                                      className="input-field w-48 py-1 text-xs"
                                      value={roleDrafts[m.id] || ""}
                                      onChange={(e) =>
                                        setRoleDrafts((prev) => ({
                                          ...prev,
                                          [m.id]: e.target.value,
                                        }))
                                      }
                                    >
                                      <option value="">Assign officer role…</option>
                                      {availableRoles.map((r) => (
                                        <option key={r.id} value={r.id}>
                                          {r.name}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      disabled={!roleDrafts[m.id]}
                                      onClick={() => handleAssignRole(m.id)}
                                      className="btn-primary px-3 py-1 text-xs"
                                    >
                                      Assign
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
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

      {/* Academic Years Tab */}
      {tab === "years" && (
        <div className="space-y-4">
          {canWrite && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowYearForm((v) => !v)}
                className="btn-primary"
              >
                <Plus className="h-4 w-4" />
                Add Academic Year
              </button>
            </div>
          )}

          {showYearForm && canWrite && (
            <form onSubmit={handleCreateYear} className="card border-purdue-gold space-y-4 p-6">
              <h2 className="text-base font-bold text-purdue-black">New Academic Year</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <div>
                  <label className="label-text">Label</label>
                  <input
                    required
                    className="input-field"
                    placeholder="2027-2028"
                    value={yrLabel}
                    onChange={(e) => setYrLabel(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label-text">Start Date</label>
                  <input
                    type="date"
                    required
                    className="input-field"
                    value={yrStart}
                    onChange={(e) => setYrStart(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label-text">End Date</label>
                  <input
                    type="date"
                    required
                    className="input-field"
                    value={yrEnd}
                    onChange={(e) => setYrEnd(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label-text">Dues Due Date</label>
                  <input
                    type="date"
                    required
                    className="input-field"
                    value={yrDue}
                    onChange={(e) => setYrDue(e.target.value)}
                  />
                </div>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-neutral-700">
                <input
                  type="checkbox"
                  checked={yrCurrent}
                  onChange={(e) => setYrCurrent(e.target.checked)}
                  className="h-4 w-4 accent-purdue-black"
                />
                Set as the current active academic year
              </label>
              <div className="flex gap-2">
                <button type="submit" className="btn-primary">
                  Create Academic Year
                </button>
                <button
                  type="button"
                  onClick={() => setShowYearForm(false)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="card divide-y divide-neutral-200">
            {years.map((yr) => (
              <div
                key={yr.id}
                className="flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-bold text-purdue-black">{yr.label}</span>
                    {yr.is_current && (
                      <span className="whitespace-nowrap rounded-full bg-purdue-black px-2.5 py-0.5 text-xs font-semibold text-purdue-gold">
                        Current Year
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-neutral-500">
                    Term: {formatDate(yr.start_date)} – {formatDate(yr.end_date)}
                  </p>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <div>
                    <label className="label-text">Dues Due Date</label>
                    <input
                      type="date"
                      disabled={!canWrite}
                      className="input-field w-44"
                      value={dueDateDrafts[yr.id] || yr.dues_due_date}
                      onChange={(e) =>
                        setDueDateDrafts((prev) => ({ ...prev, [yr.id]: e.target.value }))
                      }
                    />
                  </div>
                  {canWrite && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSaveDueDate(yr.id)}
                        className="btn-primary"
                      >
                        Save Due Date
                      </button>
                      {!yr.is_current && (
                        <button
                          type="button"
                          onClick={() => handleSetCurrentYear(yr.id)}
                          className="btn-secondary"
                        >
                          Set Current
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
