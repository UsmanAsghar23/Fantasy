"use client";

export const WEEK_WINDOW_PRESETS = [2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export function parseLastN(raw: string | null): number | null {
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 18) return null;
  return n;
}

export function weekWindowLabel(lastN: number | null): string {
  if (lastN == null) return "Full season";
  if (lastN === 1) return "Last week";
  return `Last ${lastN} weeks`;
}

function presetLabel(n: number): string {
  if (n === 1) return "Last week";
  return `Last ${n} weeks`;
}

export function WeekWindowChips({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (lastN: number | null) => void;
}) {
  const selectValue = value == null ? "" : String(value);
  const known =
    value == null || (WEEK_WINDOW_PRESETS as readonly number[]).includes(value);

  return (
    <select
      value={known ? selectValue : String(value)}
      onChange={(e) => {
        const raw = e.target.value;
        onChange(raw === "" ? null : Number(raw));
      }}
      className="h-8 rounded-lg border border-line bg-surface px-2 text-sm text-ink"
      aria-label="Chart week window"
    >
      <option value="">Full season</option>
      {WEEK_WINDOW_PRESETS.map((n) => (
        <option key={n} value={n}>
          {presetLabel(n)}
        </option>
      ))}
      {!known && value != null && (
        <option value={value}>Last {value} weeks</option>
      )}
    </select>
  );
}
