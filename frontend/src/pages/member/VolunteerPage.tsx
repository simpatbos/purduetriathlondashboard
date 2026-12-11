import { useCallback, useEffect, useState } from "react";
import { Award, Calendar, MapPin, Users } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { apiRequest, formatDate } from "../../lib/api";
import { StatusBadge } from "../../components/StatusBadge";
import type { VolunteerOpportunity } from "../../types/api";

export function VolunteerPage() {
  const { me, refreshMe } = useAuth();
  const [opps, setOpps] = useState<VolunteerOpportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadOpportunities = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const res = await apiRequest<{ items: VolunteerOpportunity[] }>(
        "/api/v1/volunteer/opportunities"
      );
      setOpps(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load volunteer opportunities.");
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOpportunities(true);
  }, [loadOpportunities]);

  const handleRsvp = async (oppId: string) => {
    setBusyId(oppId);
    setError(null);
    try {
      await apiRequest(`/api/v1/volunteer/opportunities/${oppId}/rsvp`, { method: "POST" });
      setOpps((prev) =>
        prev.map((opp) => {
          if (opp.id !== oppId) return opp;
          const nextRsvp = opp.my_status === "rsvp" ? opp.rsvp_count : opp.rsvp_count + 1;
          return {
            ...opp,
            my_status: "rsvp",
            rsvp_count: nextRsvp,
            total_signups: nextRsvp + opp.attended_count,
          };
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to RSVP.");
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelRsvp = async (oppId: string) => {
    setBusyId(oppId);
    setError(null);
    try {
      await apiRequest(`/api/v1/volunteer/opportunities/${oppId}/rsvp`, { method: "DELETE" });
      setOpps((prev) =>
        prev.map((opp) => {
          if (opp.id !== oppId) return opp;
          const nextRsvp = Math.max(0, opp.rsvp_count - 1);
          return {
            ...opp,
            my_status: null,
            rsvp_count: nextRsvp,
            total_signups: nextRsvp + opp.attended_count,
          };
        })
      );
      refreshMe().catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel RSVP.");
    } finally {
      setBusyId(null);
    }
  };

  const vol = me?.nationals_volunteer;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-purdue-black">Volunteer Sign-Up Board</h1>
          <p className="mt-1 text-sm text-neutral-600">
            RSVP for club volunteer opportunities. Once the Volunteer Coordinator confirms your
            attendance, it counts toward your annual Nationals requirement.
          </p>
        </div>
        {vol && <StatusBadge status={vol.met ? "met" : "not_met"} />}
      </div>

      {/* Requirement Progress Banner */}
      {vol && (
        <div className="card flex items-center justify-between border-purdue-gold/70 bg-purdue-gold-soft px-5 py-4">
          <div className="flex items-center gap-3">
            <Award className="h-6 w-6 text-purdue-gold-accent" />
            <div>
              <p className="text-sm font-bold text-purdue-black">
                {vol.academic_year_label || "Current Year"} Nationals Volunteer Requirement
              </p>
              <p className="text-xs text-neutral-600">
                {vol.met
                  ? `Completed (${vol.attended_count} confirmed ${vol.attended_count === 1 ? "event" : "events"}). You are eligible for Nationals.`
                  : "0 of 1 required volunteer events completed this academic year."}
              </p>
            </div>
          </div>
          <span className="text-lg font-bold text-purdue-black">
            {vol.attended_count} / {vol.required_count}
          </span>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="card p-8 text-center text-sm text-neutral-500">
          Loading volunteer opportunities…
        </div>
      ) : opps.length === 0 ? (
        <div className="card p-10 text-center">
          <p className="text-sm font-medium text-neutral-700">
            No volunteer opportunities posted for this academic year yet.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {opps.map((opp) => (
            <div key={opp.id} className="card flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-base font-bold text-purdue-black">{opp.name}</h2>
                  {opp.my_status && <StatusBadge status={opp.my_status} />}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-neutral-600">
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
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-neutral-400" />
                    {opp.total_signups ?? opp.rsvp_count + opp.attended_count} signed up
                  </span>
                </div>
                {opp.description && (
                  <p className="mt-3 text-sm text-neutral-600">{opp.description}</p>
                )}
              </div>

              <div className="mt-5 flex items-center justify-end gap-2 border-t border-neutral-100 pt-4">
                {opp.my_status === "attended" ? (
                  <span className="text-xs font-semibold text-emerald-700">
                    Attendance confirmed by coordinator
                  </span>
                ) : opp.my_status === "rsvp" ? (
                  <button
                    type="button"
                    disabled={busyId === opp.id}
                    onClick={() => handleCancelRsvp(opp.id)}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    {busyId === opp.id ? "Updating…" : "Cancel RSVP"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === opp.id}
                    onClick={() => handleRsvp(opp.id)}
                    className="btn-primary px-4 py-1.5 text-xs"
                  >
                    {busyId === opp.id ? "Saving…" : "RSVP to Volunteer"}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
