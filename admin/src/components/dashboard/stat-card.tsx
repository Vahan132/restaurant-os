export function StatCard({
  label,
  value,
  loading,
  delta,
  deltaTone = 'neutral',
}: {
  label: string;
  value: string | number;
  loading?: boolean;
  /** REPORTS-UI-2: change against the previous period, already formatted. */
  delta?: string;
  deltaTone?: 'up' | 'down' | 'neutral';
}) {
  return (
    <div className="rounded-xl border border-line bg-white p-4">
      <p className="text-xs font-semibold text-ink-muted">{label}</p>
      {loading ? (
        <div className="mt-2 h-8 w-24 animate-pulse rounded bg-canvas" />
      ) : (
        <p className="mt-1 whitespace-nowrap font-display text-2xl font-extrabold tabular-nums text-ink">
          {value}
        </p>
      )}
      {delta && !loading && (
        <p
          className={`text-xs font-semibold ${
            deltaTone === 'up'
              ? 'text-green-700'
              : deltaTone === 'down'
                ? 'text-red-700'
                : 'text-ink-muted'
          }`}
        >
          {delta}
        </p>
      )}
    </div>
  );
}
