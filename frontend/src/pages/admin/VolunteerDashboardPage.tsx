import React, { useCallback, useEffect, useState } from "react";
import { Calendar, Check, Download, MapPin, Plus, ShieldAlert, Trash2, UserPlus, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { apiRequest, formatDate } from "../../lib/api";
import { downloadCsv } from "../../lib/csv";
import { StatusBadge } from "../../components/StatusBadge";
import type {
  AcademicYear,
  MemberStub,
  VolunteerEligibilityRow,
  VolunteerOpportunity,
  VolunteerRecord,
} from "../../types/api";

export function VolunteerDashboardPage() {
  const { me } = useAuth();
  const canWrite = Boolean(me?.permissions.volunteer.write);

  const [tab, setTab] = useState<"opportunities" | "eligibility">("opportunities");
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<string>(
    me?.current_academic_year?.id || ""
  );

  const [opps, setOpps] = useState<VolunteerOpportunity[]>([]);
  const [roster, setRoster] = useState<MemberStub[]>([]);
  const [eligibility, setEligibility] = useState<VolunteerEligibilityRow[]>([]);
  const [eligSummary, setEligSummary] = useState({ total_members: 0, met_count: 0, not_met_count: 0 });
  const [eligFilter, setEligFilter] = useState<"all" | "met" | "not_met">("all");

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDate, setNewDate] = useState("");
  const [newLocation, setNewLocation] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [walkInSelections, setWalkInSelections] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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

    apiRequest<{ items: MemberStub[] }>("/api/v1/members")
      .then((res) => setRoster(res.items))
      .catch(() => {});
  }, [selectedYearId]);

  const loadData = useCallback(
    async (showSpinner = false) => {
      if (!selectedYearId) return;
      if (showSpinner) setLoading(true);
      setError(null);
      try {
        if (tab === "opportunities") {
          const res = await apiRequest<{ items: VolunteerOpportunity[] }>(
            `/api/v1/volunteer/opportunities?academic_year_id=${selectedYearId}`
          );
          setOpps(res.items);
        } else {
          const res = await apiRequest<{
            items: VolunteerEligibilityRow[];
            summary: { total_members: number; met_count: number; not_met_count: number };
          }>(`/api/v1/volunteer/eligibility?academic_year_id=${selectedYearId}`);
          setEligibility(res.items);
          setEligSummary(res.summary);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load volunteer data.");
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [tab, selectedYearId]
  );

  useEffect(() => {
    loadData(true);
  }, [loadData]);

  const recalcOppCounts = (opp: VolunteerOpportunity, records: VolunteerRecord[]): VolunteerOpportunity => {
    const rsvp_count = records.filter((r) => r.status === "rsvp").length;
    const attended_count = records.filter((r) => r.status === "attended").length;
    return {
      ...opp,
      records,
      rsvp_count,
      attended_count,
      total_signups: rsvp_count + attended_count,
    };
  };

  const handleCreateOpp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiRequest<{ item: VolunteerOpportunity }>(
        "/api/v1/volunteer/opportunities",
        {
          method: "POST",
          body: {
            name: newName.trim(),
            event_date: newDate,
            location: newLocation.trim() || null,
            description: newDesc.trim() || null,
            academic_year_id: selectedYearId,
          },
        }
      );
      setNewName("");
      setNewDate("");
      setNewLocation("");
      setNewDesc("");
      setShowCreate(false);
      setOpps((prev) =>
        [...prev, { ...res.item, rsvp_count: 0, attended_count: 0, total_signups: 0, records: [] }].sort(
          (a, b) => a.event_date.localeCompare(b.event_date)
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create opportunity.");
    }
  };

  const handleDeleteOpp = async (oppId: string) => {
    if (!window.confirm("Delete this volunteer opportunity and all its attendance records?")) {
      return;
    }
    setBusyKey(`delete:${oppId}`);
    setError(null);
    try {
      await apiRequest(`/api/v1/volunteer/opportunities/${oppId}`, { method: "DELETE" });
      setOpps((prev) => prev.filter((o) => o.id !== oppId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete opportunity.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleSetAttendance = async (
    oppId: string,
    userId: string,
    status: "attended" | "no_show" | "rsvp"
  ) => {
    setBusyKey(`${oppId}:${userId}`);
    setError(null);
    try {
      const res = await apiRequest<{ record: VolunteerRecord }>(
        `/api/v1/volunteer/opportunities/${oppId}/attendance`,
        {
          method: "POST",
          body: { user_id: userId, status },
        }
      );
      const updatedRecord = res.record;
      setOpps((prev) =>
        prev.map((opp) => {
          if (opp.id !== oppId) return opp;
          const existing = opp.records || [];
          const hasUser = existing.some((r) => r.user_id === userId);
          const nextRecords = hasUser
            ? existing.map((r) => (r.user_id === userId ? updatedRecord : r))
            : [...existing, updatedRecord];
          return recalcOppCounts(opp, nextRecords);
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update attendance.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddWalkIn = async (oppId: string) => {
    const userId = walkInSelections[oppId];
    if (!userId) return;
    await handleSetAttendance(oppId, userId, "attended");
    setWalkInSelections((prev) => ({ ...prev, [oppId]: "" }));
  };

  const handleRemoveRecord = async (oppId: string, userId: string) => {
    setBusyKey(`${oppId}:${userId}`);
    setError(null);
    try {
      await apiRequest(`/api/v1/volunteer/opportunities/${oppId}/attendance/${userId}`, {
        method: "DELETE",
      });
      setOpps((prev) =>
        prev.map((opp) => {
          if (opp.id !== oppId) return opp;
          const nextRecords = (opp.records || []).filter((r) => r.user_id !== userId);
          return recalcOppCounts(opp, nextRecords);
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove record.");
    } finally {
      setBusyKey(null);
    }
  };

  const filteredEligibility = eligibility.filter((row) => {
    if (eligFilter === "met") return row.nationals_eligible;
    if (eligFilter === "not_met") return !row.nationals_eligible;
    return true;
  });

  const handleExportEligibilityCsv = () => {
    const yearLabel = years.find((y) => y.id === selectedYearId)?.label || "current";
    const headers = [
      "First Name",
      "Last Name",
      "Email",
      "Events Attended",
      "Nationals Eligible",
      "Confirmed Events",
    ];
    const rows = filteredEligibility.map((row) => [
      row.first_name,
      row.last_name,
      row.email,
      row.attended_count,
      row.nationals_eligible ? "Yes" : "No",
      row.attended_events.map((e) => `${e.name} (${e.event_date})`).join("; "),
    ]);
    downloadCsv(`purdue-triathlon-nationals-eligibility-${yearLabel}.csv`, headers, rows);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-purdue-black">Volunteer Tracking Dashboard</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Create volunteer opportunities, confirm member attendance, and track Nationals
            eligibility.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <select
            className="input-field w-auto py-1.5 text-xs"
            value={selectedYearId}
            onChange={(e) => setSelectedYearId(e.target.value)}
            aria-label="Select academic year"
          >
            {years.map((yr) => (
              <option key={yr.id} value={yr.id}>
                {yr.label} {yr.is_current ? "(Current)" : ""}
              </option>
            ))}
          </select>

          {canWrite && tab === "opportunities" && (
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="btn-primary py-1.5 text-xs"
            >
              <Plus className="h-4 w-4" />
              New Opportunity
            </button>
          )}
        </div>
      </div>

      {!canWrite && (
        <div className="flex items-center gap-2.5 rounded-lg border border-purdue-gold bg-purdue-gold-soft px-4 py-3 text-sm text-purdue-gold-dark">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>
            <strong>Read-Only Access:</strong> You can view opportunities and Nationals
            eligibility, but only the Volunteer & Fundraising Coordinator, President, or VP can
            edit records.
          </span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-neutral-200">
        <button
          type="button"
          onClick={() => setTab("opportunities")}
          className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            tab === "opportunities"
              ? "border-purdue-black text-purdue-black"
              : "border-transparent text-neutral-500 hover:text-purdue-black"
          }`}
        >
          Opportunities & Attendance
        </button>
        <button
          type="button"
          onClick={() => setTab("eligibility")}
          className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            tab === "eligibility"
              ? "border-purdue-black text-purdue-black"
              : "border-transparent text-neutral-500 hover:text-purdue-black"
          }`}
        >
          Nationals Eligibility
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Create Opportunity Form */}
      {showCreate && canWrite && tab === "opportunities" && (
        <form onSubmit={handleCreateOpp} className="card border-purdue-gold space-y-4 p-6">
          <h2 className="text-base font-bold text-purdue-black">Create Volunteer Opportunity</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="label-text">Event Name</label>
              <input
                required
                className="input-field"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., BoilerMan Aid Station"
              />
            </div>
            <div>
              <label className="label-text">Date</label>
              <input
                type="date"
                required
                className="input-field"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
              />
            </div>
            <div>
              <label className="label-text">Location (Optional)</label>
              <input
                className="input-field"
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                placeholder="West Lafayette"
              />
            </div>
          </div>
          <div>
            <label className="label-text">Description (Optional)</label>
            <input
              className="input-field"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Shift details, check-in info, etc."
            />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="btn-primary">
              Create Opportunity
            </button>
            <button type="button" onClick={() => setShowCreate(false)} className="btn-secondary">
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Opportunities Tab */}
      {tab === "opportunities" && (
        <div className="space-y-4">
          {loading ? (
            <div className="card p-8 text-center text-sm text-neutral-500">
              Loading opportunities…
            </div>
          ) : opps.length === 0 ? (
            <div className="card p-10 text-center text-sm text-neutral-500">
              No volunteer opportunities created for this academic year yet.
            </div>
          ) : (
            opps.map((opp) => {
              const records = opp.records || [];
              const existingIds = new Set(records.map((r) => r.user_id));
              const availableWalkIns = roster.filter((m) => !existingIds.has(m.id));

              return (
                <div key={opp.id} className="card p-5 space-y-4">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div>
                      <h3 className="text-base font-bold text-purdue-black">{opp.name}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-neutral-600">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-purdue-gold-accent" />
                          {formatDate(opp.event_date)}
                        </span>
                        {opp.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-purdue-gold-accent" />
                            {opp.location}
                          </span>
                        )}
                        <span>
                          {opp.rsvp_count} RSVP · {opp.attended_count} Attended
                        </span>
                      </div>
                      {opp.description && (
                        <p className="mt-1.5 text-sm text-neutral-600">{opp.description}</p>
                      )}
                    </div>

                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => handleDeleteOpp(opp.id)}
                        className="btn-danger px-3 py-1.5 text-xs"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    )}
                  </div>

                  {/* Walk-in assignment */}
                  {canWrite && (
                    <div className="flex flex-col gap-2 rounded-lg bg-neutral-50 p-3 sm:flex-row">
                      <select
                        className="input-field flex-1"
                        value={walkInSelections[opp.id] || ""}
                        onChange={(e) =>
                          setWalkInSelections((prev) => ({ ...prev, [opp.id]: e.target.value }))
                        }
                      >
                        <option value="">Add member as confirmed attendee (walk-in)…</option>
                        {availableWalkIns.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.first_name} {m.last_name} ({m.email})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!walkInSelections[opp.id]}
                        onClick={() => handleAddWalkIn(opp.id)}
                        className="btn-secondary shrink-0"
                      >
                        <UserPlus className="h-4 w-4" />
                        Assign Attended
                      </button>
                    </div>
                  )}

                  {/* Participant List */}
                  {records.length === 0 ? (
                    <p className="text-xs text-neutral-500">No RSVPs or attendees recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-neutral-100 rounded-lg border border-neutral-200">
                      {records.map((rec) => (
                        <div
                          key={rec.id}
                          className="flex flex-col justify-between gap-2 px-4 py-2.5 md:flex-row md:items-center"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="truncate text-sm font-medium text-purdue-black">
                              {rec.member
                                ? `${rec.member.first_name} ${rec.member.last_name}`
                                : rec.user_id}
                            </span>
                            <StatusBadge status={rec.status} />
                          </div>

                          {canWrite && (
                            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                              {rec.status !== "attended" && (
                                <button
                                  type="button"
                                  disabled={busyKey === `${opp.id}:${rec.user_id}`}
                                  onClick={() =>
                                    handleSetAttendance(opp.id, rec.user_id, "attended")
                                  }
                                  className="btn-primary px-2.5 py-1 text-xs"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  Confirm Attended
                                </button>
                              )}
                              {rec.status !== "no_show" && (
                                <button
                                  type="button"
                                  disabled={busyKey === `${opp.id}:${rec.user_id}`}
                                  onClick={() =>
                                    handleSetAttendance(opp.id, rec.user_id, "no_show")
                                  }
                                  className="btn-secondary px-2.5 py-1 text-xs"
                                >
                                  No-Show
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busyKey === `${opp.id}:${rec.user_id}`}
                                onClick={() => handleRemoveRecord(opp.id, rec.user_id)}
                                className="rounded p-1 text-neutral-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                                title="Remove record"
                              >
                                <X className="h-4 w-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Nationals Eligibility Tab */}
      {tab === "eligibility" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="card p-4">
              <p className="text-xs font-semibold uppercase text-neutral-500">Active Members</p>
              <p className="mt-1 text-2xl font-bold text-purdue-black">
                {eligSummary.total_members}
              </p>
            </div>
            <div className="card border-emerald-200 bg-emerald-50/40 p-4">
              <p className="text-xs font-semibold uppercase text-emerald-700">
                Nationals Eligible (≥1 Event)
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-800">{eligSummary.met_count}</p>
            </div>
            <div className="card border-purdue-gold bg-purdue-gold-soft p-4">
              <p className="text-xs font-semibold uppercase text-purdue-gold-dark">Not Met Yet</p>
              <p className="mt-1 text-2xl font-bold text-purdue-black">
                {eligSummary.not_met_count}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              {(["all", "met", "not_met"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setEligFilter(f)}
                  className={
                    eligFilter === f ? "btn-primary px-3 py-1.5 text-xs" : "btn-secondary px-3 py-1.5 text-xs"
                  }
                >
                  {f === "all" ? "All Members" : f === "met" ? "Eligible" : "Not Met"}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={loading || filteredEligibility.length === 0}
              onClick={handleExportEligibilityCsv}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          </div>

          <div className="card overflow-x-auto">
            {loading ? (
              <div className="p-8 text-center text-sm text-neutral-500">
                Loading eligibility…
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-xs uppercase text-neutral-500">
                  <tr>
                    <th className="px-4 py-3">Member</th>
                    <th className="px-4 py-3">Confirmed Events</th>
                    <th className="px-4 py-3">Nationals Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filteredEligibility.map((row) => (
                    <tr key={row.user_id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-purdue-black">
                          {row.first_name} {row.last_name}
                        </p>
                        <p className="text-xs text-neutral-500">{row.email}</p>
                      </td>
                      <td className="px-4 py-3 text-neutral-700">
                        {row.attended_events.length > 0
                          ? row.attended_events
                              .map((e) => `${e.name} (${formatDate(e.event_date)})`)
                              .join(", ")
                          : "None yet"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={row.nationals_eligible ? "met" : "not_met"} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
