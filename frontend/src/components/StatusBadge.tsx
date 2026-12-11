const STATUS_STYLES: Record<string, { label: string; className: string }> = {
  pending_approval: {
    label: "Pending Approval",
    className: "bg-amber-50 text-amber-800 border-amber-200",
  },
  pending_treasury_approval: {
    label: "Pending Treasury",
    className: "bg-amber-50 text-amber-800 border-amber-200",
  },
  pending_boso_approval: {
    label: "Pending BOSO",
    className: "bg-sky-50 text-sky-800 border-sky-200",
  },
  complete: {
    label: "Complete",
    className: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  denied: {
    label: "Denied",
    className: "bg-red-50 text-red-700 border-red-200",
  },
  rsvp: {
    label: "RSVP'd",
    className: "bg-sky-50 text-sky-800 border-sky-200",
  },
  attended: {
    label: "Attended",
    className: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  no_show: {
    label: "No Show",
    className: "bg-neutral-100 text-neutral-600 border-neutral-200",
  },
  met: {
    label: "Requirement Met",
    className: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  not_met: {
    label: "Not Met Yet",
    className: "bg-purdue-gold-soft text-purdue-gold-dark border-purdue-gold",
  },
  unpaid: {
    label: "Unpaid",
    className: "bg-neutral-100 text-neutral-600 border-neutral-200",
  },
  general: {
    label: "General ($15)",
    className: "bg-neutral-100 text-neutral-800 border-neutral-200",
  },
  competitive: {
    label: "Competitive ($30)",
    className: "bg-purdue-gold-soft text-purdue-gold-dark border-purdue-gold",
  },
  elite: {
    label: "Elite ($150)",
    className: "bg-purdue-black text-purdue-gold border-purdue-black",
  },
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const config = STATUS_STYLES[status] || {
    label: status.replace(/_/g, " "),
    className: "bg-neutral-100 text-neutral-700 border-neutral-200",
  };
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${config.className}`}
    >
      {label || config.label}
    </span>
  );
}
