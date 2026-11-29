"use client";

import { AlertTriangle, CheckCircle2, ExternalLink, Radar, Sparkles, TrendingUp, Truck } from "lucide-react";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/format";
import type { Lang, SupplyEvidence, SupplyOverview, SupplyRisk } from "@/lib/types";

/** Marker the backend puts before the supply warning it appends to an action summary (for voice). */
const SUMMARY_MARKS = [" Supply alert:", " सप्लाई चेतावनी:"];

/** The action summary without the appended supply warning: the card shows that warning as its own banner. */
export function summaryWithoutSupply(text: string): string {
  for (const m of SUMMARY_MARKS) {
    const i = text.indexOf(m);
    if (i >= 0) return text.slice(0, i);
  }
  return text;
}

function ago(hours: number, lang: Lang) {
  if (hours < 1) return lang === "hi" ? "अभी" : "just now";
  if (hours < 24) return lang === "hi" ? `${Math.round(hours)} घंटे पहले` : `${Math.round(hours)}h ago`;
  const d = Math.round(hours / 24);
  return lang === "hi" ? `${d} दिन पहले` : `${d}d ago`;
}

function Chip({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex h-5 items-center gap-1 rounded-full px-2 text-[11px] font-semibold", className)}>{children}</span>;
}

function Evidence({ e, lang }: { e: SupplyEvidence; lang: Lang }) {
  const meta = (
    <span className="text-ink-3">
      {e.source ?? e.kind} · {ago(e.age_hours, lang)}
    </span>
  );
  return (
    <li className="flex gap-2 text-[12.5px] leading-snug">
      <span className="mt-[7px] size-1 shrink-0 rounded-full bg-current opacity-50" />
      <span className="min-w-0">
        {e.simulated && <Chip className="mr-1.5 bg-navy text-white">{lang === "hi" ? "सिम्युलेटेड" : "Simulated"}</Chip>}
        {e.url ? (
          <a href={e.url} target="_blank" rel="noopener noreferrer" className="text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink">
            {e.title}
            <ExternalLink className="ml-1 inline size-3 align-[-1px] text-ink-3" />
          </a>
        ) : (
          <span className="text-ink">{e.title}</span>
        )}{" "}
        {meta}
      </span>
    </li>
  );
}

/**
 * What the Supply Risk Engine thinks about this product right now: shown on the pool page before joining
 * and on the confirm card while ordering. Low risk renders nothing unless `showLow`.
 */
export function SupplyRiskBanner({ risk, compact, showLow, className }: { risk?: SupplyRisk | null; compact?: boolean; showLow?: boolean; className?: string }) {
  const { lang } = useLang();
  if (!risk) return null;
  if (risk.level === "low") {
    if (!showLow) return null;
    return (
      <p className={cn("flex items-center gap-2 px-1 text-[12.5px] text-ink-3", className)}>
        <CheckCircle2 className="size-3.5 shrink-0 text-ok" />
        {lang === "hi" ? "सप्लाई जाँच: खबरों और बाज़ार में कोई दिक्कत नहीं दिखी" : "Supply check: no problems in the news or markets"}
      </p>
    );
  }
  const high = risk.level === "high";
  return (
    <div
      role="status"
      className={cn("rounded-2xl p-3.5", high ? "bg-danger-soft" : "bg-warn-soft", className)}
    >
      <div className={cn("flex items-center gap-2", high ? "text-danger" : "text-warn")}>
        <AlertTriangle className="size-4 shrink-0" />
        <p className="text-[13.5px] font-semibold">{lang === "hi" ? risk.title_hi : risk.title_en}</p>
        <span className="ml-auto flex shrink-0 gap-1">
          {risk.delay_days > 0 && (
            <Chip className="bg-surface/80 text-ink">
              <Truck className="size-3" /> +{risk.delay_days} {lang === "hi" ? "दिन" : risk.delay_days === 1 ? "day" : "days"}
            </Chip>
          )}
          {risk.price_pressure && (
            <Chip className="bg-surface/80 text-ink">
              <TrendingUp className="size-3" /> {lang === "hi" ? "दाम" : "Price"}
            </Chip>
          )}
        </span>
      </div>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink">{lang === "hi" ? risk.reason_hi : risk.reason_en}</p>
      {!compact && risk.evidence.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {risk.evidence.slice(0, 2).map((e) => (
            <Evidence key={e.title} e={e} lang={lang} />
          ))}
        </ul>
      )}
      <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-ink-3">
        {risk.ai ? <Sparkles className="size-3" /> : <Radar className="size-3" />}
        {lang === "hi" ? "Mohalla सप्लाई वॉच · खबरें, कमोडिटी दाम और मौसम" : "Mohalla Supply Watch · news, commodity prices and weather"}
        {risk.ai && " · AI"}
      </p>
    </div>
  );
}

/** Home card: the products this shop sells that may be hard to get in the coming days. */
export function SupplyWatchCard() {
  const { lang } = useLang();
  const q = useQuery<SupplyOverview>("m:supply", () => api.supplyRisk(), { interval: 60000, staleMs: 30000 });
  const d = q.data;
  if (!d || !d.status.computed_at) return null;
  const risky = d.products.filter((p) => p.risk.level !== "low");
  return (
    <section className="rounded-[24px] bg-surface p-4 hairline shadow-[var(--shadow-soft)]">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">
          <Radar className="size-4" /> {lang === "hi" ? "सप्लाई पर नज़र" : "Supply watch"}
        </h2>
        {d.status.llm && (
          <span className="flex items-center gap-1 text-[11.5px] text-ink-3">
            <Sparkles className="size-3" /> AI
          </span>
        )}
      </div>
      {risky.length === 0 ? (
        <p className="mt-2 flex items-center gap-2 text-[13.5px] text-ink-2">
          <CheckCircle2 className="size-4 text-ok" />
          {lang === "hi" ? "आपके सारे सामान की सप्लाई सामान्य है।" : "Everything you sell is flowing normally."}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {risky.slice(0, 4).map(({ sku, risk }) => (
            <li key={sku.code} className="flex items-start gap-3 py-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-[18px]">{sku.emoji}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-[14px] font-semibold text-ink">{sku.name}</p>
                  <Chip className={risk.level === "high" ? "bg-danger-soft text-danger" : "bg-warn-soft text-warn"}>
                    {risk.level === "high" ? (lang === "hi" ? "ज़्यादा जोखिम" : "High") : lang === "hi" ? "धीमा" : "Slow"}
                  </Chip>
                  {risk.simulated && <Chip className="bg-navy text-white">{lang === "hi" ? "सिम्युलेटेड" : "Simulated"}</Chip>}
                </div>
                <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-ink-2">{lang === "hi" ? risk.reason_hi : risk.reason_en}</p>
              </div>
              {risk.delay_days > 0 && <span className="tabular shrink-0 text-[12.5px] font-semibold text-ink">+{risk.delay_days}{lang === "hi" ? " दिन" : "d"}</span>}
            </li>
          ))}
        </ul>
      )}
      {risky.length > 4 && (
        <p className="mt-1 text-[12px] text-ink-3">
          {lang === "hi" ? `और ${risky.length - 4} सामान पर नज़र` : `+${risky.length - 4} more being watched`}
        </p>
      )}
    </section>
  );
}
