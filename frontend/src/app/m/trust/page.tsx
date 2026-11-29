"use client";

import { motion } from "motion/react";
import { ExternalLink, ShieldCheck } from "lucide-react";
import { useMemo } from "react";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { useLang } from "@/lib/i18n";
import { cn, fmtDay, shortHash } from "@/lib/format";
import { MHeader } from "@/components/merchant/MHeader";
import { Rise, SectionHeader, SPRING } from "@/components/merchant/bits";
import { Card, NumberTicker, Skeleton } from "@/components/ui/primitives";
import { useMerchantLayout } from "@/lib/merchant-view";
import type { TrustResponse } from "@/lib/types";

function Gauge({ score, label }: { score: number; label: string }) {
  const W = 280;
  const R = 114;
  const cx = W / 2;
  const cy = 132;
  const frac = Math.max(0, Math.min(1, (score - 300) / 600));
  const arc = (f: number) => {
    const a = Math.PI * (1 - f);
    return [cx + R * Math.cos(a), cy - R * Math.sin(a)] as const;
  };
  const [ex, ey] = arc(1);
  const [sx, sy] = arc(0);
  const path = `M${sx},${sy} A${R},${R} 0 0 1 ${ex},${ey}`;
  const [kx, ky] = arc(frac);
  return (
    <div className="relative mx-auto w-full max-w-[300px]">
      <svg viewBox={`0 0 ${W} 150`} className="w-full" role="img" aria-label={`${score} ${label}`}>
        <defs>
          <linearGradient id="gauge" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--navy-2)" />
            <stop offset="100%" stopColor="var(--brand)" />
          </linearGradient>
        </defs>
        <path d={path} fill="none" stroke="var(--surface-2)" strokeWidth={12} strokeLinecap="round" />
        <motion.path
          d={path}
          fill="none"
          stroke="url(#gauge)"
          strokeWidth={12}
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: frac }}
          transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
        />
        <motion.circle
          cx={kx}
          cy={ky}
          r={9}
          fill="var(--surface)"
          stroke="var(--brand)"
          strokeWidth={3}
          initial={{ opacity: 0, scale: 0 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ ...SPRING, delay: 1.2 }}
          style={{ transformOrigin: `${kx}px ${ky}px` }}
        />
        <text x={sx} y={cy + 18} fontSize="11" fill="var(--ink-3)" textAnchor="middle">
          300
        </text>
        <text x={ex} y={cy + 18} fontSize="11" fill="var(--ink-3)" textAnchor="middle">
          900
        </text>
      </svg>
      <div className="absolute inset-x-0 top-[50px] text-center">
        <p className="text-[56px] font-semibold leading-none tracking-[-0.05em] text-ink">
          <NumberTicker value={score} from={300} duration={1.4} />
        </p>
        <p className="mt-1.5 text-[12.5px] font-medium text-ink-3">{label}</p>
      </div>
    </div>
  );
}

function Spark({ data, label }: { data: { date: string; score: number }[]; label: string }) {
  const W = 320;
  const H = 80;
  const pts = data.slice(-14);
  const min = Math.min(...pts.map((p) => p.score)) - 10;
  const max = Math.max(...pts.map((p) => p.score)) + 10;
  const x = (i: number) => (i / Math.max(1, pts.length - 1)) * W;
  const y = (v: number) => H - ((v - min) / (max - min)) * H;
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join(" ");
  const area = `${line} L${W},${H} L0,${H} Z`;
  const last = pts[pts.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H + 4}`} className="w-full overflow-visible" role="img" aria-label={label}>
      <defs>
        <linearGradient id="spark-a" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--brand)" stopOpacity="0.18" />
          <stop offset="100%" stopColor="var(--brand)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <motion.path d={area} fill="url(#spark-a)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7, duration: 0.6 }} />
      <motion.path
        d={line}
        fill="none"
        stroke="var(--brand-ink)"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
      />
      {last && (
        <motion.circle
          cx={x(pts.length - 1)}
          cy={y(last.score)}
          r={4}
          fill="var(--brand-ink)"
          stroke="var(--surface)"
          strokeWidth={2}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1 }}
        />
      )}
    </svg>
  );
}

export default function TrustPage() {
  const { t, tx } = useLang();
  const desktop = useMerchantLayout() === "desktop";
  const q = useQuery<TrustResponse>("m:trust", api.trustMe, { interval: 8000 });
  const d = q.data;
  const comps = useMemo(
    () =>
      d
        ? [
            { k: t("honoured"), v: d.components.honoured_rate, label: `${Math.round(d.components.honoured_rate * 100)}%`, w: 50 },
            { k: t("pools_joined"), v: Math.min(1, d.components.pools_joined / 10), label: String(d.components.pools_joined), w: 20 },
            { k: t("stability"), v: d.components.sales_stability, label: `${Math.round(d.components.sales_stability * 100)}%`, w: 20 },
            { k: t("tenure_paytm"), v: Math.min(1, d.components.tenure_months / 24), label: `${d.components.tenure_months} ${t("months")}`, w: 10 },
          ]
        : [],
    [d, t],
  );
  const band = (b: TrustResponse["band"]) =>
    b === "Excellent" ? tx("Excellent", "उत्कृष्ट") : b === "Good" ? tx("Good", "अच्छा") : tx("Building", "बन रहा है");
  const pad = desktop ? "p-6" : "p-5";

  const history = d && (
    <Card className={pad}>
      <SectionHeader
        className="px-0"
        title={t("history")}
        sub={tx("Your score over recent weeks", "हाल के हफ़्तों में आपका score")}
        action={
          d.history.length > 1 && (
            <span className="tabular inline-flex h-7 items-center rounded-full bg-ok-soft px-2.5 text-[13px] font-semibold text-ok">
              +{d.score - d.history[Math.max(0, d.history.length - 14)].score}
            </span>
          )
        }
      />
      <div className="mt-4">
        <Spark data={d.history} label={tx("Score history", "Score का इतिहास")} />
      </div>
    </Card>
  );

  return (
    <div>
      <MHeader title={t("trust_score")} subtitle={tx("Trade Trust Score, verified on-chain", "Trade Trust Score, on-chain पर जाँचा हुआ")} />
      <div className={desktop ? "grid items-start gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" : "space-y-4 px-4"}>
        {!d ? (
          <>
            <Skeleton className="h-72 rounded-3xl" />
            <Skeleton className="h-56 rounded-3xl" />
          </>
        ) : (
          <>
            {/* desktop: score + history on the left, breakdown + attestations on the right */}
            <Col desktop={desktop} className="lg:sticky lg:top-24">
              <Rise>
                <Card className={cn(pad, "pt-7")}>
                  <Gauge score={d.score} label={tx("out of 900", "900 में से")} />
                  <div className="-mt-1 flex justify-center">
                    <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-ok-soft px-3 text-[13px] font-semibold text-ok">
                      <ShieldCheck className="size-3.5" aria-hidden />
                      {band(d.band)}
                    </span>
                  </div>
                  <p className="text-balance mx-auto mt-4 max-w-[320px] text-center text-[13.5px] leading-relaxed text-ink-2">{t("trust_explain")}</p>
                </Card>
              </Rise>
              {desktop && <Rise i={1}>{history}</Rise>}
            </Col>

            <Col desktop={desktop}>
              <Rise i={1}>
                <Card className={pad}>
                  <SectionHeader className="px-0" title={t("components")} sub={tx("Four signals, each with its own weight", "चार संकेत, हर एक का अपना वज़न")} />
                  <ul className="mt-4 space-y-5">
                    {comps.map((c, i) => (
                      <li key={c.k}>
                        <div className="flex items-baseline justify-between gap-3 text-[14px]">
                          <span className="min-w-0 text-ink">
                            {c.k}
                            <span className="tabular ml-2 text-[12px] text-ink-3">
                              {c.w}% {tx("weight", "वज़न")}
                            </span>
                          </span>
                          <span className="tabular font-semibold text-ink">{c.label}</span>
                        </div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
                          <motion.div
                            className="h-full w-full rounded-full bg-brand"
                            initial={{ x: "-100%" }}
                            animate={{ x: `${(c.v - 1) * 100}%` }}
                            transition={{ delay: 0.2 + i * 0.07, type: "spring", stiffness: 110, damping: 22 }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                </Card>
              </Rise>

              {!desktop && <Rise i={2}>{history}</Rise>}

              <Rise i={desktop ? 2 : 3}>
                <Card className={pad}>
                  <SectionHeader className="px-0" title={t("attestations")} sub={tx("Public proof anyone can check", "सार्वजनिक सबूत, कोई भी जाँच सकता है")} />
                  {d.attestations.length === 0 && (
                    <p className="mt-2 rounded-2xl bg-surface-2 px-4 py-4 text-[13.5px] leading-relaxed text-ink-3">
                      {tx(
                        "Nothing yet. After your first pool delivery an on-chain attestation appears here and your score grows.",
                        "अभी कोई सबूत नहीं। आपकी पहली pool delivery के बाद यहाँ on-chain attestation दिखेगा और score बढ़ेगा।",
                      )}
                    </p>
                  )}
                  <ul className="mt-1">
                    {d.attestations.map((a, i) => {
                      const label = /deliver/i.test(a.kind)
                        ? tx("On-time delivery", "समय पर delivery")
                        : /commit/i.test(a.kind)
                          ? tx("Commitment honoured", "वादा निभाया")
                          : a.kind;
                      const body = (
                        <>
                          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-ok-soft text-ok">
                            <ShieldCheck className="size-4" strokeWidth={1.9} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[14px] font-medium text-ink">{label}</span>
                            <span className="block truncate font-mono text-[11.5px] text-ink-3">
                              {fmtDay(a.created_at)} · {a.url ? shortHash(a.url.split("/").pop(), 10) : `pool ${a.pool_id.slice(0, 8)}`}
                            </span>
                          </span>
                          {a.url ? (
                            <span className="flex items-center gap-1 text-[12.5px] font-medium text-ink-2 transition group-hover:text-ink">
                              EASScan
                              <ExternalLink className="size-3.5 text-ink-3" />
                            </span>
                          ) : (
                            <span className="text-[12px] text-ink-3">{tx("Recorded", "दर्ज")}</span>
                          )}
                        </>
                      );
                      return (
                        <motion.li
                          key={`${a.pool_id}-${a.kind}-${i}`}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ ...SPRING, delay: 0.1 + Math.min(i, 8) * 0.04 }}
                          className="border-b border-line last:border-0"
                        >
                          {a.url ? (
                            <a href={a.url} target="_blank" rel="noreferrer" className="group -mx-2 flex items-center gap-3 rounded-2xl px-2 py-3 transition-colors hover:bg-surface-2">
                              {body}
                            </a>
                          ) : (
                            <div className="flex items-center gap-3 py-3">{body}</div>
                          )}
                        </motion.li>
                      );
                    })}
                  </ul>
                </Card>
              </Rise>
            </Col>
          </>
        )}
      </div>
    </div>
  );
}

/** Desktop: a stacked column of cards. Phone: no wrapper (cards stay direct children of the page's space-y list). */
function Col({ desktop, className, children }: { desktop: boolean; className?: string; children: React.ReactNode }) {
  if (!desktop) return <>{children}</>;
  return <div className={cn("space-y-6", className)}>{children}</div>;
}
