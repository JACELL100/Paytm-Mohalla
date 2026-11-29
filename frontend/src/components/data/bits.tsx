"use client";

import { useMemo, useState } from "react";
import { BadgeCheck, FlaskConical, Users } from "lucide-react";
import { cn, fmtDay, inr } from "@/lib/format";
import type { Lang } from "@/lib/types";
import type { ForecastBasis } from "@/lib/data-types";

export const BASIS_LABEL: Record<ForecastBasis, { hi: string; en: string }> = {
  your_sales: { hi: "आपकी बिक्री पर आधारित", en: "Based on your sales" },
  estimate: { hi: "अनुमान", en: "Estimate" },
};

/** "Based on your sales" (own sales) vs "Estimate" (similar shops nearby). */
export function BasisChip({ basis, lang, className }: { basis?: ForecastBasis; lang: Lang; className?: string }) {
  if (!basis) return null;
  const own = basis === "your_sales";
  const Icon = own ? BadgeCheck : Users;
  return (
    <span
      className={cn(
        "inline-flex h-6 max-w-full items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium leading-none tracking-[-0.005em]",
        own ? "bg-ok-soft text-ok" : "bg-surface-2 text-ink-2",
        lang === "hi" && "lang-hi",
        className,
      )}
    >
      <Icon className="size-3 shrink-0" aria-hidden />
      <span>{BASIS_LABEL[basis][lang]}</span>
    </span>
  );
}

export const TEST_MONEY = { hi: "टेस्ट पैसे — कोई असली भुगतान नहीं", en: "Test money — no real payment" };

/** Shown wherever test top-ups appear. */
export function TestMoneyNote({ lang, className }: { lang: Lang; className?: string }) {
  return (
    <p
      role="note"
      className={cn(
        "flex items-center gap-2 rounded-2xl bg-warn-soft px-3.5 py-2.5 text-[12.5px] font-medium text-warn",
        lang === "hi" && "lang-hi",
        className,
      )}
    >
      <FlaskConical className="size-4 shrink-0" aria-hidden />
      {TEST_MONEY[lang]}
    </p>
  );
}

/** Daily sales bars (single series): rounded tops, 2px gaps, tap/hover a bar for its value. */
export function SalesBars({
  days,
  lang,
  height = 150,
  width = 340,
}: {
  days: { day: string; amount_paise: number }[];
  lang: Lang;
  height?: number;
  /** viewBox width: pass a larger value for a wide (desktop) chart so it doesn't scale up in height. */
  width?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = width;
  const H = height;
  const { max, avg } = useMemo(() => {
    const vals = days.map((d) => d.amount_paise);
    return { max: Math.max(1, ...vals) * 1.1, avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0 };
  }, [days]);
  if (!days.length) return null;
  const step = W / days.length;
  const bw = Math.max(1.5, step - 2);
  const y = (v: number) => H - (v / max) * H;
  const cur = hover != null ? days[hover] : null;
  return (
    <div className="relative">
      <div className="mb-2 flex h-11 items-end text-[12.5px] text-ink-3" aria-live="polite">
        <p className="flex flex-col">
          <span className={cn("transition-colors", cur && "text-ink-2")}>{cur ? fmtDay(cur.day) : lang === "hi" ? "रोज़ का औसत" : "Daily average"}</span>
          <b className="tabular text-[20px] font-semibold leading-tight tracking-[-0.025em] text-ink">{inr(cur ? cur.amount_paise : avg)}</b>
        </p>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H + 16}`}
        className="w-full touch-none"
        role="img"
        aria-label={lang === "hi" ? "रोज़ की बिक्री" : "Daily sales"}
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const i = Math.floor(((e.clientX - r.left) / r.width) * days.length);
          setHover(Math.min(days.length - 1, Math.max(0, i)));
        }}
      >
        {[0.33, 0.66].map((g) => (
          <line key={g} x1={0} x2={W} y1={H * g} y2={H * g} stroke="var(--line)" />
        ))}
        <line x1={0} x2={W} y1={y(avg)} y2={y(avg)} stroke="var(--ink-3)" strokeDasharray="3 3" strokeWidth={1} />
        {days.map((d, i) => {
          const top = y(d.amount_paise);
          const h = Math.max(1, H - top);
          const r = Math.min(4, bw / 2, h);
          const x0 = i * step + (step - bw) / 2;
          return (
            <path
              key={d.day}
              d={`M${x0},${H} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + bw - r} Q${x0 + bw},${top} ${x0 + bw},${top + r} V${H} Z`}
              fill={hover === i ? "var(--brand-ink)" : "var(--brand)"}
              opacity={hover == null || hover === i ? 0.95 : 0.4}
              style={{ transition: "opacity 160ms ease, fill 160ms ease" }}
            />
          );
        })}
        <line x1={0} x2={W} y1={H} y2={H} stroke="var(--line-strong)" />
        <text x={0} y={H + 13} fontSize="10" fill="var(--ink-3)">{fmtDay(days[0].day)}</text>
        <text x={W} y={H + 13} fontSize="10" fill="var(--ink-3)" textAnchor="end">{fmtDay(days[days.length - 1].day)}</text>
      </svg>
      <table className="sr-only">
        <caption>{lang === "hi" ? "रोज़ की बिक्री" : "Daily sales"}</caption>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <td>{d.day}</td>
              <td>{inr(d.amount_paise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
