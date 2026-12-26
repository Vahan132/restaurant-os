const TONES: Record<string, string> = {
  delivered: "bg-green-100 text-green-800",
  opened: "bg-blue-100 text-blue-800",
  clicked: "bg-blue-100 text-blue-800",
  bounced: "bg-red-100 text-red-800",
  complained: "bg-red-100 text-red-800",
  failed: "bg-red-100 text-red-800",
  canceled: "bg-gray-100 text-gray-600",
  delivery_delayed: "bg-yellow-100 text-yellow-800",
};

/** Resend delivery status of a sent message (last_event). */
export function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={[
        "inline-flex shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium capitalize",
        TONES[status] ?? "bg-gray-100 text-gray-600",
      ].join(" ")}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}
