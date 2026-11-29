"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, CalendarClock, CheckCircle2, ExternalLink, Radar, RefreshCw, Sparkles, TrendingUp, Truck, Users } from "lucide-react";
import { RoleGate } from "@/components/RoleGate";
import { Button } from "@/components/ui/Button";
import { Badge, Skeleton } from "@/components/ui/primitives";
import { Toaster, toast } from "@/components/ui/Toaster";
import { api, errorMessage } from "@/lib/api";
import { cn, fmtDemoTime } from "@/lib/format";
import { setQueryData, useQuery } from "@/lib/query";
import type { SupplyDriver, SupplyEvidence, SupplyOverview, SupplyPoolAtRisk, SupplyRisk } from "@/lib/types";
import { DashSkeleton, Header } from "./DistributorDashboard";

/*
 * Supply Risk Engine on the distributor screen: which products they supply (and which of their pools and
 * deliveries) may be hit by a supply shock, from news, commodity markets and weather. Polls every 15 s;
 * new high-risk products pop a toast so the distributor can warn shops before the delivery date slips.
 */

const POLL_MS = 15_000;
const qKey = (all: boolean) => `d:supply:${all ? "all" : "mine"}`;

/** Fill in anything an older API build leaves out, so a missing field can never crash the screen. */
function normalize(d: Partial<SupplyOverview> | null | undefined): SupplyOverview {
  return {
    status: { enabled: false, loaded: false, computed_at: null, refreshed_at: null, sources: {}, llm: false, signals: 0, ...(d?.status ?? {}) },
    drivers: d?.drivers ?? [],
    products: d?.products ?? [],
    scenarios: d?.scenarios ?? [],
    my_pools: d?.my_pools ?? [],
    categories: d?.categories ?? null,
  };
}

export function useSupply(all = false) {
  return useQuery<SupplyOverview>(qKey(all), async () => normalize(await api.supplyRisk(all)), { interval: POLL_MS, staleMs: 10_000 });
}

function agoText(iso: string | null | undefined, now: number) {
  if (!iso) return "not yet";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

function useNow(ms = 15_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

const levelTone = (l: SupplyRisk["level"]) => (l === "high" ? "danger" : l === "medium" ? "warn" : "ok");
const levelText = (l: SupplyRisk["level"]) => (l === "high" ? "High risk" : l === "medium" ? "Watch" : "Normal");

/** Small chip for an order / pool card. Renders nothing for low risk. */
export function SupplyRiskChip({ risk, className }: { risk?: SupplyRisk | null; className?: string }) {
  if (!risk || risk.level === "low") return null;
  return (
    <Badge tone={levelTone(risk.level)} className={className}>
      <AlertTriangle className="size-3" />
      Supply {risk.level === "high" ? "risk" : "watch"}
      {risk.delay_days > 0 && <span className="tabular">· +{risk.delay_days}d</span>}
      {risk.simulated && <span className="rounded-full bg-navy px-1.5 text-[10px] font-semibold uppercase text-white">Sim</span>}
    </Badge>
  );
}

/** One line under an order card: what the engine says about this product right now. */
export function SupplyRiskNote({ risk }: { risk?: SupplyRisk | null }) {
  if (!risk || risk.level === "low") return null;
  return (
    <div className={cn("flex items-start gap-2.5 border-t border-line px-5 py-3 text-[13px]", risk.level === "high" ? "bg-danger-soft/60" : "bg-warn-soft/60")}>
      <AlertTriangle className={cn("mt-0.5 size-4 shrink-0", risk.level === "high" ? "text-danger" : "text-warn")} />
      <p className="min-w-0 leading-relaxed text-ink">
        <span className="font-semibold">{risk.title_en}.</span> {risk.reason_en}{" "}
        <Link href="/d/supply" className="whitespace-nowrap font-medium text-brand-ink hover:underline">
          Supply watch →
        </Link>
      </p>
    </div>
  );
}

/** Compact live strip on the Orders page. */
export function SupplyAlertStrip() {
  const q = useSupply();
  const d = q.data;
  if (!d || !d.status.computed_at) return null;
  const risky = d.products.filter((p) => p.risk.level !== "low");
  const high = risky.filter((p) => p.risk.level === "high").length;
  const pools = d.my_pools.length;
  const calm = risky.length === 0;
  return (
    <Link
      href="/d/supply"
      className={cn(
        "group flex items-center gap-4 rounded-3xl p-4 pr-5 hairline shadow-[var(--shadow-soft)] transition hover:shadow-[var(--shadow-lift)]",
        calm ? "bg-surface" : high ? "bg-danger-soft" : "bg-warn-soft",
      )}
    >
      <span className={cn("grid size-11 shrink-0 place-items-center rounded-2xl", calm ? "bg-ok-soft text-ok" : "bg-surface/80", high ? "text-danger" : !calm && "text-warn")}>
        {calm ? <CheckCircle2 className="size-5" /> : <Radar className="size-5" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-[14.5px] font-semibold text-ink">
          Supply watch
          <LiveDot />
        </p>
        <p className="mt-0.5 truncate text-[13px] text-ink-2">
          {calm
            ? "Everything you supply is flowing normally — news, commodity prices and weather are calm."
            : `${risky.length} ${risky.length === 1 ? "product" : "products"} at risk${high ? ` (${high} high)` : ""}` +
              (pools ? ` · ${pools} of your ${pools === 1 ? "pool" : "pools"} affected` : "") +
              ` · top: ${risky[0].sku.name} — ${risky[0].risk.title_en}`}
        </p>
      </div>
      <ArrowRight className="size-4 shrink-0 text-ink-3 transition group-hover:translate-x-0.5" />
    </Link>
  );
}

function LiveDot() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-ok-soft px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-ok">
      <span className="relative flex size-1.5">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60" />
        <span className="relative inline-flex size-1.5 rounded-full bg-ok" />
      </span>
      Live
    </span>
  );
}

function EvidenceList({ items, max = 3 }: { items: SupplyEvidence[]; max?: number }) {
  const now = useNow(60_000);
  if (!items.length) return null;
  return (
    <ul className="mt-2.5 space-y-1.5">
      {items.slice(0, max).map((e) => (
        <li key={`${e.kind}:${e.title}`} className="flex gap-2 text-[12.5px] leading-snug">
          <span className="mt-[7px] size-1 shrink-0 rounded-full bg-ink-3" />
          <span className="min-w-0">
            {e.simulated && <span className="mr-1.5 rounded-full bg-navy px-1.5 py-px text-[10px] font-semibold uppercase text-white">Simulated</span>}
            {e.url ? (
              <a href={e.url} target="_blank" rel="noopener noreferrer" className="text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink">
                {e.title}
                <ExternalLink className="ml-1 inline size-3 align-[-1px] text-ink-3" />
              </a>
            ) : (
              <span className="text-ink">{e.title}</span>
            )}{" "}
            <span className="text-ink-3">
              {e.source ?? e.kind} · {agoText(e.published_at, now)}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function PoolAtRiskCard({ p, i }: { p: SupplyPoolAtRisk; i: number }) {
  const r = p.risk;
  return (
    <motion.article
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: i * 0.05, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className={cn("rounded-3xl p-5 hairline shadow-[var(--shadow-soft)]", r.level === "high" ? "bg-danger-soft" : "bg-warn-soft")}
    >
      <div className="flex items-start gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-surface/80 text-[24px]">{p.sku.emoji}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[16px] font-semibold tracking-[-0.01em] text-ink">{p.sku.name}</h3>
            <Badge tone={levelTone(r.level)}>{levelText(r.level)}</Badge>
            <Badge tone={p.status === "funded" ? "ok" : "brand"}>{p.status === "funded" ? "Funded · to deliver" : "Open pool"}</Badge>
            {r.simulated && <Badge tone="navy">Simulated</Badge>}
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink-2">
            <span className="inline-flex items-center gap-1">
              <Users className="size-3.5" /> {p.shops} {p.shops === 1 ? "shop" : "shops"} · {p.committed_cases}/{p.target_cases} cases
            </span>
            <span className="inline-flex items-center gap-1">
              <CalendarClock className="size-3.5" /> Deliver by {fmtDemoTime(p.delivery_deadline)}
            </span>
            {p.area_name && <span>{p.area_name}</span>}
          </p>
        </div>
        <div className="shrink-0 text-right">
          {r.delay_days > 0 && (
            <p className="flex items-center justify-end gap-1 text-[15px] font-semibold text-ink tabular">
              <Truck className="size-4" /> +{r.delay_days} {r.delay_days === 1 ? "day" : "days"}
            </p>
          )}
          {r.price_pressure && (
            <p className="mt-0.5 flex items-center justify-end gap-1 text-[12px] font-medium text-ink-2">
              <TrendingUp className="size-3.5" /> Price pressure
            </p>
          )}
        </div>
      </div>
      <p className="mt-3 text-[13.5px] leading-relaxed text-ink">{r.reason_en}</p>
      <EvidenceList items={r.evidence} max={2} />
      {p.status === "funded" && (
        <p className="mt-3 text-[12.5px] text-ink-2">
          Expect a delay? Use <Link href="/d" className="font-medium text-brand-ink hover:underline">Report an issue</Link> on the order — Mohalla Saathi calls each shop and asks whether to wait or refund.
        </p>
      )}
    </motion.article>
  );
}

function DriverCard({ dv }: { dv: SupplyDriver }) {
  const pctScore = Math.round(dv.score * 100);
  const tone = dv.score >= 0.6 ? "danger" : dv.score >= 0.35 ? "warn" : "ok";
  return (
    <article className="rounded-3xl bg-surface p-5 hairline shadow-[var(--shadow-soft)]">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-semibold text-ink">{dv.label}</h3>
        <span className="flex items-center gap-1.5">
          {dv.ai && <Sparkles className="size-3.5 text-ink-3" aria-label="Weighed by AI" />}
          <Badge tone={tone}>{pctScore}</Badge>
        </span>
      </div>
      <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
        <motion.div
          className={cn("h-full rounded-full", tone === "danger" ? "bg-danger" : tone === "warn" ? "bg-warn" : "bg-ok")}
          initial={false}
          animate={{ width: `${Math.max(4, pctScore)}%` }}
          transition={{ type: "spring", stiffness: 120, damping: 22 }}
        />
      </div>
      {dv.reason_en && <p className="mt-3 text-[13px] leading-relaxed text-ink-2">{dv.reason_en}</p>}
      <EvidenceList items={dv.evidence} />
    </article>
  );
}

function Page() {
  const [all, setAll] = useState(false);
  const q = useSupply(all);
  const d = q.data;
  const now = useNow();
  const [checking, setChecking] = useState(false);

  // live alerts: toast when a product turns high-risk between two polls
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!d?.status.computed_at) return;
    const high = new Set(d.products.filter((p) => p.risk.level === "high").map((p) => p.sku.code));
    if (seen.current) {
      const fresh = d.products.filter((p) => p.risk.level === "high" && !seen.current!.has(p.sku.code));
      if (fresh.length) {
        toast(`New supply alert: ${fresh.map((p) => p.sku.name).slice(0, 3).join(", ")}`, { body: fresh[0].risk.reason_en, tone: "error", duration: 8000 });
      }
    }
    seen.current = high;
  }, [d]);

  const checkNow = async () => {
    setChecking(true);
    try {
      const fresh = normalize(await api.supplyCheckNow(all));
      setQueryData(qKey(all), fresh);
      toast("Supply check done", { body: `${fresh.status.signals} signals from news, markets and weather`, tone: "success" });
    } catch (e) {
      toast("Couldn't check now", { body: errorMessage(e), tone: "error" });
    } finally {
      setChecking(false);
    }
  };

  const risky = d?.products.filter((p) => p.risk.level !== "low") ?? [];
  const calm = d ? d.products.length - risky.length : 0;
  const drivers = d?.drivers.filter((x) => x.score >= 0.2).slice(0, 6) ?? [];

  return (
    <main className="mx-auto max-w-[1240px] px-6 pb-24 pt-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-3 text-[30px] font-semibold tracking-[-0.03em] text-ink">
            Supply watch <LiveDot />
          </h1>
          <p className="mt-1 max-w-2xl text-[14.5px] text-ink-2">
            Mohalla reads the news, commodity prices, the rupee and the monsoon forecast for anything that could delay or raise the price of what you supply — so you can warn shops before a delivery slips.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-full bg-surface-2 p-1 text-[13px] font-medium" role="group" aria-label="Which products">
            {[
              { v: false, label: "What I supply" },
              { v: true, label: "All products" },
            ].map((o) => (
              <button key={String(o.v)} onClick={() => setAll(o.v)} aria-pressed={all === o.v} className={cn("rounded-full px-3.5 py-1.5 transition", all === o.v ? "bg-surface text-ink shadow-[var(--shadow-soft)]" : "text-ink-3 hover:text-ink-2")}>
                {o.label}
              </button>
            ))}
          </div>
          <Button size="sm" variant="outline" onClick={() => void checkNow()} loading={checking}>
            {!checking && <RefreshCw className="size-3.5" />} Check now
          </Button>
        </div>
      </div>

      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink-3">
        <span>Feeds checked {agoText(d?.status.refreshed_at, now)}</span>
        <span>·</span>
        <span>Scores updated {agoText(d?.status.computed_at, now)}</span>
        <span>·</span>
        <span>This page updates every {POLL_MS / 1000} s</span>
        {d?.status.llm && (
          <>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Sparkles className="size-3" /> AI weighs the headlines
            </span>
          </>
        )}
        {!all && d?.categories === null && <span>· Showing everything (no supply categories set on your profile)</span>}
      </p>

      {!d ? (
        q.error ? (
          <div className="mt-8 rounded-3xl bg-surface p-6 hairline">
            <p className="text-[16px] font-semibold text-ink">Couldn&apos;t load supply watch</p>
            <p className="mt-1 text-[14px] text-ink-2">{errorMessage(q.error)}</p>
            <Button className="mt-4" size="sm" onClick={() => void q.refresh()}>
              Try again
            </Button>
          </div>
        ) : (
          <div className="mt-8 grid gap-3 md:grid-cols-2">
            <Skeleton className="h-44 rounded-3xl" />
            <Skeleton className="h-44 rounded-3xl" />
          </div>
        )
      ) : !d.status.computed_at ? (
        <div className="mt-8 flex flex-col items-center rounded-3xl border border-dashed border-line-strong bg-surface/60 px-6 py-14 text-center">
          <Radar className="size-7 animate-pulse text-brand-ink" />
          <p className="mt-4 text-[16px] font-semibold text-ink">Gathering news, markets and weather…</p>
          <p className="mt-1 max-w-sm text-[13.5px] text-ink-2">The first check takes a minute. This page fills in by itself, or press Check now.</p>
        </div>
      ) : (
        <>
          <section className="mt-8" aria-labelledby="sw-pools">
            <h2 id="sw-pools" className="mb-3 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">
              Your pools &amp; deliveries at risk
            </h2>
            {d.my_pools.length === 0 ? (
              <p className="flex items-center gap-2 rounded-3xl bg-surface p-5 text-[14px] text-ink-2 hairline">
                <CheckCircle2 className="size-4 text-ok" /> None of your open or funded pools is affected right now.
              </p>
            ) : (
              <div className="grid gap-3 lg:grid-cols-2">
                {d.my_pools.map((p, i) => (
                  <PoolAtRiskCard key={p.pool_id} p={p} i={i} />
                ))}
              </div>
            )}
          </section>

          <section className="mt-10" aria-labelledby="sw-products">
            <div className="mb-3 flex items-end justify-between">
              <h2 id="sw-products" className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">
                Products at risk
              </h2>
              <span className="text-[12.5px] text-ink-3">{calm} flowing normally</span>
            </div>
            {risky.length === 0 ? (
              <p className="flex items-center gap-2 rounded-3xl bg-surface p-5 text-[14px] text-ink-2 hairline">
                <CheckCircle2 className="size-4 text-ok" /> Everything {all ? "in the catalogue" : "you supply"} is flowing normally.
              </p>
            ) : (
              <div className="overflow-hidden rounded-3xl bg-surface hairline shadow-[var(--shadow-soft)]">
                <ul className="divide-y divide-line">
                  {risky.map(({ sku, risk }) => (
                    <li key={sku.code} className="flex items-start gap-4 px-5 py-4">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-[20px]">{sku.emoji}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[14.5px] font-semibold text-ink">{sku.name}</p>
                          <Badge tone={levelTone(risk.level)}>{levelText(risk.level)}</Badge>
                          {risk.price_pressure && (
                            <Badge tone="neutral">
                              <TrendingUp className="size-3" /> Price
                            </Badge>
                          )}
                          {risk.simulated && <Badge tone="navy">Simulated</Badge>}
                        </div>
                        <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{risk.reason_en}</p>
                        <EvidenceList items={risk.evidence} max={2} />
                      </div>
                      {risk.delay_days > 0 && (
                        <span className="shrink-0 text-[14px] font-semibold text-ink tabular">
                          +{risk.delay_days} {risk.delay_days === 1 ? "day" : "days"}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {drivers.length > 0 && (
            <section className="mt-10" aria-labelledby="sw-drivers">
              <h2 id="sw-drivers" className="mb-3 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">
                What&apos;s driving it
              </h2>
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {drivers.map((dv) => (
                  <DriverCard key={dv.key} dv={dv} />
                ))}
              </div>
            </section>
          )}

          <p className="mt-10 flex items-center gap-1.5 text-[12px] text-ink-3">
            <Radar className="size-3.5" /> Sources: Google News (India), Yahoo Finance commodity futures &amp; USD/INR, Open-Meteo rain forecast. Warnings inform — they never block an order.
          </p>
        </>
      )}
    </main>
  );
}

export function SupplyWatchPage() {
  return (
    <div className="min-h-dvh bg-bg">
      <RoleGate role="distributor" fallback={<DashSkeleton />}>
        <Header />
        <Page />
      </RoleGate>
      <Toaster />
    </div>
  );
}
