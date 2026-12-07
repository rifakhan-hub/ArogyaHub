import { TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/format";

interface Point {
  key: string;
  label: string;
  value: number;
}

export function ColumnChart({ label, data, unit }: { label: string; data: Point[]; unit: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const ticks = [data[0], data[Math.floor(data.length / 2)], data[data.length - 1]];
  return (
    <figure className="flex flex-col gap-1.5">
      <figcaption className="text-caption text-subtle flex justify-between">
        <span>{label}</span>
        <span aria-hidden>Most in a day: {formatNumber(max)}</span>
      </figcaption>
      <ul aria-label={label} className="border-chart-grid flex h-40 items-end gap-0.5 border-b">
        {data.map((d) => (
          <li key={d.key} className="group relative flex h-full flex-1 items-end justify-center">
            <span
              aria-hidden
              className="bg-primary group-hover:bg-primary-hover w-full max-w-6 rounded-t-[4px] transition-colors"
              style={{ height: d.value ? `max(2px, ${(d.value / max) * 100}%)` : 0 }}
            />
            <span className="sr-only">
              {d.label}: {d.value} {unit}
            </span>
            <span
              aria-hidden
              className="bg-text text-bg text-caption pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-md px-2 py-1 whitespace-nowrap group-hover:block"
            >
              {d.label}: {formatNumber(d.value)} {unit}
            </span>
          </li>
        ))}
      </ul>
      <div aria-hidden className="text-caption text-subtle flex justify-between">
        {ticks.map((t, i) => (
          <span key={`${t?.key}-${i}`}>{t?.label}</span>
        ))}
      </div>
    </figure>
  );
}

export function BarList({ label, items }: { label: string; items: Point[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul aria-label={label} className="flex flex-col gap-2.5">
      {items.map((item) => (
        <li key={item.key} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3">
          <span className="text-small truncate">{item.label}</span>
          <span aria-hidden className="bg-surface-muted h-3 overflow-hidden rounded-[4px]">
            <span
              className="bg-primary block h-full rounded-r-[4px]"
              style={{ width: `${(item.value / max) * 100}%` }}
            />
          </span>
          <span className="text-small font-semibold tabular-nums">{formatNumber(item.value)}</span>
        </li>
      ))}
    </ul>
  );
}

export function Meter({ label, value, max }: { label: string; value: number; max: number }) {
  const ratio = max ? Math.min(1, value / max) : 0;
  const high = ratio >= 0.8;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-small flex items-center justify-between gap-3">
        <span>{label}</span>
        <span className="font-semibold tabular-nums">
          {formatNumber(value)} / {formatNumber(max)}
        </span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        className="bg-surface-muted h-2.5 overflow-hidden rounded-full"
      >
        <div
          className={cn("h-full rounded-full", high ? "bg-warning" : "bg-primary")}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
      {high && (
        <p className="text-caption text-warning flex items-center gap-1">
          <TriangleAlert className="size-3.5" aria-hidden /> Near the limit
        </p>
      )}
    </div>
  );
}
