"use client";

import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import {
  Archive,
  CalendarRange,
  CheckCircle2,
  Clock,
  MapPinned,
  Minus,
  Pencil,
  Plus,
  Rocket,
  Search,
  Sparkles,
  Store,
  Tag,
  Trash2,
  Users,
} from "lucide-react";
import { RoleGate } from "@/components/RoleGate";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Sheet";
import { Badge, Skeleton } from "@/components/ui/primitives";
import { Toaster, toast } from "@/components/ui/Toaster";
import { errorMessage } from "@/lib/api";
import { liveApi } from "@/lib/live";
import { useDemoNow } from "@/lib/clock";
import { cn, fmtDemoTime, inr, mmss, pct } from "@/lib/format";
import { invalidate, useQuery } from "@/lib/query";
import type { CatalogueSku, DistributorProfile, Scheme, SchemeReach } from "@/lib/live-types";
import type { Pool, Slab } from "@/lib/types";
import { DashSkeleton, Header } from "./DistributorDashboard";

const ease = [0.16, 1, 0.3, 1] as const;
const dayIso = (ms: number) => new Date(ms + 5.5 * 3600000).toISOString().slice(0, 10);
const fmtDate = (d: string) => new Date(`${d}T00:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

function statusOf(s: Scheme, today: string): { label: string; tone: "ok" | "neutral" | "brand" } {
  if (s.active) return { label: "Active", tone: "ok" };
  if (s.valid_from > today) return { label: "Scheduled", tone: "brand" };
  return { label: "Archived", tone: "neutral" };
}

function Schemes() {
  const now = useDemoNow();
  const [mounted] = useState(() => Date.now());
  const today = dayIso(now || mounted);
  const schemes = useQuery<Scheme[]>("d:schemes", liveApi.schemes, { interval: 4000 });
  const profile = useQuery<DistributorProfile>("d:profile", liveApi.dProfile, { staleMs: 30000 });
  const [editing, setEditing] = useState<Scheme | "new" | null>(null);
  const [starting, setStarting] = useState<Scheme | null>(null);

  const list = schemes.data ?? [];
  const active = list.filter((s) => s.active || s.valid_from > today);
  const archived = list.filter((s) => !s.active && s.valid_from <= today);
  const cover = profile.data?.coverage ?? [];
  const pincodes = profile.data?.distributor.pincodes ?? [];
  const shops = cover.reduce((a, c) => a + c.merchants, 0);

  const archive = async (s: Scheme) => {
    try {
      await liveApi.deleteScheme(s.id);
      toast(s.pools_started ? "Scheme archived" : "Scheme deleted", { tone: "success" });
      void invalidate("d:schemes");
    } catch (e) {
      toast("Couldn't remove the scheme", { body: errorMessage(e), tone: "error" });
    }
  };

  return (
    <main className="mx-auto max-w-[1240px] px-6 pb-24 pt-10">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease }} className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[30px] font-semibold tracking-[-0.03em] text-ink">Schemes &amp; pools</h1>
          <p className="mt-1 max-w-2xl text-[14.5px] text-ink-2">
            Publish a slab scheme, then start a pool: Mohalla invites the shops in your coverage, money goes into escrow as they join, and the order is yours when it fills.
          </p>
        </div>
        <Button size="lg" onClick={() => setEditing("new")}>
          <Plus className="size-4" /> New scheme
        </Button>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05, duration: 0.6, ease }}
        className="mt-7 flex flex-wrap items-center gap-x-8 gap-y-3 rounded-3xl bg-surface p-5 hairline shadow-[var(--shadow-soft)]"
      >
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-brand-soft text-brand-ink">
            <MapPinned className="size-5" />
          </span>
          <div>
            <p className="text-[12.5px] font-medium text-ink-3">Your coverage</p>
            {profile.data ? (
              <>
                <p className="text-[16px] font-semibold tracking-[-0.01em] text-ink">
                  {pincodes.length > 0
                    ? `${pincodes.length} ${pincodes.length === 1 ? "pincode" : "pincodes"} · ${cover.length} ${cover.length === 1 ? "cell" : "cells"}`
                    : `${cover.length} ${cover.length === 1 ? "neighbourhood cell" : "neighbourhood cells"}`}
                </p>
                {pincodes.length > 0 && (
                  <p className="mt-0.5 max-w-[320px] truncate text-[12.5px] text-ink-2 tabular" title={pincodes.join(", ")}>
                    {pincodes.join(" · ")}
                  </p>
                )}
              </>
            ) : (
              <Skeleton className="mt-1 h-5 w-40" />
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-ok-soft text-ok">
            <Store className="size-5" />
          </span>
          <div>
            <p className="text-[12.5px] font-medium text-ink-3">Mohalla shops inside</p>
            {profile.data ? <p className="text-[16px] font-semibold tracking-[-0.01em] text-ink tabular">{shops}</p> : <Skeleton className="mt-1 h-5 w-12" />}
          </div>
        </div>
        <p className="min-w-[240px] flex-1 text-[13px] leading-relaxed text-ink-3">
          {profile.data && shops === 0
            ? "No shops have signed up inside your coverage yet. Pools need real shops — share the sign-up link with the shops you supply."
            : "Shop names stay private to you as the supplier; shops only ever see pool totals."}
        </p>
      </motion.div>

      <section className="mt-10" aria-labelledby="schemes-h">
        <div className="mb-3 flex items-end justify-between">
          <h2 id="schemes-h" className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">
            Your schemes
          </h2>
          {schemes.data && <span className="text-[12.5px] text-ink-3">{active.length} live</span>}
        </div>
        {!schemes.data ? (
          <div className="grid gap-3 md:grid-cols-2">
            <Skeleton className="h-[220px] rounded-3xl" />
            <Skeleton className="h-[220px] rounded-3xl" />
          </div>
        ) : active.length === 0 ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col items-center rounded-3xl border border-dashed border-line-strong bg-surface/60 px-6 py-14 text-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand-ink">
              <Tag className="size-6" />
            </span>
            <p className="mt-4 text-[16px] font-semibold text-ink">No live schemes yet</p>
            <p className="mt-1 max-w-md text-[13.5px] text-ink-2">
              A scheme is an item with discount slabs — e.g. Cola 2L, 3% off at 20 cases, 6% off at 40. Create one, then start a pool from it.
            </p>
            <Button className="mt-5" onClick={() => setEditing("new")}>
              <Sparkles className="size-4" /> Create your first scheme
            </Button>
          </motion.div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {active.map((s, i) => (
              <SchemeCard key={s.id} s={s} i={i} now={now} today={today} onStart={() => setStarting(s)} onEdit={() => setEditing(s)} onArchive={() => archive(s)} />
            ))}
          </div>
        )}
      </section>

      {archived.length > 0 && (
        <section className="mt-10" aria-labelledby="archived-h">
          <h2 id="archived-h" className="mb-3 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">
            Past schemes
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {archived.map((s, i) => (
              <SchemeCard key={s.id} s={s} i={i} now={now} today={today} onStart={() => setStarting(s)} onEdit={() => setEditing(s)} onArchive={() => archive(s)} />
            ))}
          </div>
        </section>
      )}

      <SchemeEditor scheme={editing} today={today} onClose={() => setEditing(null)} />
      <StartPoolModal scheme={starting} onClose={() => setStarting(null)} />
    </main>
  );
}

function SchemeCard({
  s,
  i,
  now,
  today,
  onStart,
  onEdit,
  onArchive,
}: {
  s: Scheme;
  i: number;
  now: number;
  today: string;
  onStart: () => void;
  onEdit: () => void;
  onArchive: () => void;
}) {
  const st = statusOf(s, today);
  const op = s.open_pool;
  const left = op && now ? new Date(op.deadline).getTime() - now : 0;
  const frac = op ? Math.min(1, op.committed_cases / Math.max(1, op.target_cases)) : 0;
  const top = s.slabs.reduce((a, x) => Math.max(a, x.disc_bps), 0);
  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: i * 0.05, duration: 0.6, ease }}
      className={cn("flex flex-col rounded-3xl bg-surface p-5 hairline shadow-[var(--shadow-soft)]", st.label === "Archived" && "opacity-75")}
    >
      <div className="flex items-start gap-4">
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-surface-2 text-[28px]" aria-hidden>
          {s.sku.emoji}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-[17px] font-semibold tracking-[-0.02em] text-ink">{s.sku.name}</h3>
            <Badge tone={st.tone} dot={st.label === "Active"}>
              {st.label}
            </Badge>
          </div>
          <p className="lang-hi mt-0.5 truncate text-[13px] text-ink-3">{s.sku.name_hi}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-2">
            <span className="tabular">
              {inr(s.case_price_paise)} / case of {s.sku.case_size}
            </span>
            <span className="text-ink-3">·</span>
            <span className="inline-flex items-center gap-1">
              <CalendarRange className="size-3.5 text-ink-3" /> {fmtDate(s.valid_from)} – {fmtDate(s.valid_to)}
            </span>
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-ok-soft px-2.5 py-1 text-[12.5px] font-semibold text-ok">up to −{pct(top)}</span>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {s.slabs.map((x) => (
          <span key={x.min_cases} className="inline-flex h-7 items-center gap-1.5 rounded-full bg-surface-2 px-2.5 text-[12.5px] text-ink-2">
            <b className="font-semibold text-ink tabular">{x.min_cases}</b> cases → <b className="font-semibold text-ok">−{pct(x.disc_bps)}</b>
          </span>
        ))}
      </div>

      {op ? (
        <div className="mt-4 rounded-2xl bg-brand-soft/60 p-3.5">
          <div className="flex items-center justify-between text-[13px]">
            <span className="inline-flex items-center gap-1.5 font-medium text-ink">
              <span className="relative flex size-2">
                <span className="absolute inset-0 animate-ping rounded-full bg-brand opacity-60" />
                <span className="relative size-2 rounded-full bg-brand" />
              </span>
              Pool open
            </span>
            <span className="inline-flex items-center gap-1 text-ink-2 tabular">
              <Clock className="size-3.5" /> {now ? (left > 3600000 ? `${Math.floor(left / 3600000)}h ${Math.floor((left % 3600000) / 60000)}m` : mmss(left)) : "--:--"}
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface">
            <motion.div className="h-full rounded-full bg-brand" initial={false} animate={{ width: `${frac * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 22 }} />
          </div>
          <p className="mt-1.5 text-[12.5px] text-ink-2 tabular">
            {op.committed_cases} / {op.target_cases} cases committed
          </p>
        </div>
      ) : (
        <p className="mt-4 text-[12.5px] text-ink-3">
          {s.pools_started ? `${s.pools_started} ${s.pools_started === 1 ? "pool" : "pools"} started so far` : "No pool started yet"}
        </p>
      )}

      <div className="mt-auto flex items-center gap-2 pt-4">
        <Button size="sm" variant="primary" onClick={onStart} disabled={!s.active || !!op}>
          <Rocket className="size-3.5" /> Start a pool
        </Button>
        <Button size="sm" variant="outline" onClick={onEdit}>
          <Pencil className="size-3.5" /> Edit
        </Button>
        {st.label !== "Archived" && (
          <Button size="sm" variant="ghost" onClick={onArchive} disabled={!!op} className="ml-auto" aria-label={s.pools_started ? "Archive scheme" : "Delete scheme"}>
            {s.pools_started ? <Archive className="size-3.5" /> : <Trash2 className="size-3.5" />} {s.pools_started ? "Archive" : "Delete"}
          </Button>
        )}
      </div>
    </motion.article>
  );
}

/* ------------------------------------------------------------------ editor */

interface SlabRow {
  min: string;
  pct: string;
}

function SchemeEditor({ scheme, today, onClose }: { scheme: Scheme | "new" | null; today: string; onClose: () => void }) {
  return (
    <Modal open={!!scheme} onClose={onClose} label="Scheme editor" className="max-w-2xl">
      {scheme && <EditorBody key={scheme === "new" ? "new" : scheme.id} scheme={scheme === "new" ? null : scheme} today={today} onClose={onClose} />}
    </Modal>
  );
}

function EditorBody({ scheme, today, onClose }: { scheme: Scheme | null; today: string; onClose: () => void }) {
  const cat = useQuery<CatalogueSku[]>("d:catalogue", liveApi.catalogue, { staleMs: 300000 });
  const [skuId, setSkuId] = useState<string | null>(scheme?.sku.id ?? null);
  const [q, setQ] = useState("");
  const [price, setPrice] = useState(scheme ? String(scheme.case_price_paise / 100) : "");
  const [rows, setRows] = useState<SlabRow[]>(
    scheme ? scheme.slabs.map((x) => ({ min: String(x.min_cases), pct: String(x.disc_bps / 100) })) : [{ min: "10", pct: "3" }, { min: "20", pct: "6" }],
  );
  const [from, setFrom] = useState(scheme?.valid_from ?? today);
  const [to, setTo] = useState(scheme?.valid_to ?? dayIso(Date.parse(`${today}T12:00:00+05:30`) + 30 * 86400000));
  const [saving, setSaving] = useState(false);

  const sku = cat.data?.find((s) => s.id === skuId) ?? (scheme?.sku.id === skuId ? scheme?.sku : undefined);
  const filtered = useMemo(() => {
    const k = q.trim().toLowerCase();
    return (cat.data ?? []).filter((s) => !k || s.name.toLowerCase().includes(k) || s.name_hi.includes(k) || s.category.includes(k));
  }, [cat.data, q]);

  const slabs: Slab[] = rows.map((r) => ({ min_cases: Math.floor(Number(r.min)), disc_bps: Math.round(Number(r.pct) * 100) }));
  const slabErr = slabs.some((x) => !(x.min_cases >= 1) || !(x.disc_bps >= 1 && x.disc_bps <= 3000))
    ? "Each slab needs at least 1 case and a discount between 0.01% and 30%."
    : slabs.some((x, i) => i > 0 && x.min_cases <= slabs[i - 1].min_cases)
      ? "Each slab needs more cases than the one before."
      : null;
  const priceP = Math.round(Number(price) * 100);
  const can = !!skuId && priceP > 0 && !slabErr && rows.length >= 1 && from && to && to >= from;

  const pick = (s: CatalogueSku) => {
    setSkuId(s.id);
    if (!scheme || !price) setPrice(String(s.base_case_price_paise / 100));
  };

  const save = async () => {
    if (!can) return;
    setSaving(true);
    const body = { sku_id: skuId!, case_price_paise: priceP, slabs, valid_from: from, valid_to: to };
    try {
      if (scheme) await liveApi.updateScheme(scheme.id, body);
      else await liveApi.createScheme(body);
      toast(scheme ? "Scheme updated" : "Scheme published", { body: `${sku?.name ?? "Item"} · ${slabs.length} ${slabs.length === 1 ? "slab" : "slabs"}`, tone: "success" });
      void invalidate("d:schemes");
      onClose();
    } catch (e) {
      setSaving(false);
      toast("Couldn't save the scheme", { body: errorMessage(e), tone: "error" });
    }
  };

  return (
    <div>
      <h2 className="pr-10 text-[21px] font-semibold tracking-[-0.02em] text-ink">{scheme ? "Edit scheme" : "New scheme"}</h2>
      <p className="mt-1 text-[13.5px] text-ink-2">Pick an item, set your case price and the discount slabs shops unlock together.</p>

      <p className="mt-5 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">Item</p>
      {sku ? (
        <div className="mt-2 flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
          <span className="grid size-11 place-items-center rounded-xl bg-surface text-[24px]">{sku.emoji}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold text-ink">{sku.name}</p>
            <p className="text-[12.5px] text-ink-3">
              Case of {sku.case_size} · catalogue {inr(sku.base_case_price_paise)}
            </p>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setSkuId(null)}>
            Change
          </Button>
        </div>
      ) : (
        <>
          <label className="mt-2 flex h-11 items-center gap-3 rounded-2xl bg-surface-2 px-4 focus-within:shadow-[0_0_0_4px_var(--brand-soft)]">
            <Search className="size-4 text-ink-3" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the catalogue" className="h-full w-full bg-transparent text-[14.5px] text-ink outline-none placeholder:text-ink-3" aria-label="Search the catalogue" />
          </label>
          <div className="no-scrollbar mt-2 grid max-h-[220px] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
            {cat.loading && Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-14" />)}
            {filtered.map((s) => (
              <button key={s.id} onClick={() => pick(s)} className="flex items-center gap-2.5 rounded-2xl bg-surface p-2.5 text-left hairline transition hover:shadow-[var(--shadow-soft)]">
                <span className="text-[22px]">{s.emoji}</span>
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px] font-medium text-ink">{s.name}</span>
                  <span className="block truncate text-[11.5px] text-ink-3 tabular">{inr(s.base_case_price_paise)} · ×{s.case_size}</span>
                </span>
              </button>
            ))}
            {cat.data && filtered.length === 0 && <p className="col-span-full py-4 text-center text-[13px] text-ink-3">Nothing matches “{q}”.</p>}
          </div>
        </>
      )}

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">Your case price</span>
          <span className="mt-2 flex h-11 items-center gap-2 rounded-2xl bg-surface-2 px-4 focus-within:shadow-[0_0_0_4px_var(--brand-soft)]">
            <span className="text-ink-3">₹</span>
            <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ""))} className="h-full w-full bg-transparent text-[15px] text-ink outline-none tabular" aria-label="Case price in rupees" />
          </span>
        </label>
        <DateField label="Valid from" value={from} onChange={setFrom} />
        <DateField label="Valid to" value={to} onChange={setTo} min={from} />
      </div>

      <div className="mt-5 flex items-center justify-between">
        <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">Discount slabs</span>
        <Button size="sm" variant="ghost" disabled={rows.length >= 4} onClick={() => setRows((r) => [...r, { min: String((Number(r.at(-1)?.min) || 0) + 10), pct: String((Number(r.at(-1)?.pct) || 0) + 2) }])}>
          <Plus className="size-3.5" /> Add slab
        </Button>
      </div>
      <div className="mt-2 space-y-2">
        <AnimatePresence initial={false}>
          {rows.map((r, i) => (
            <motion.div key={i} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="flex items-center gap-2">
              <span className="w-6 text-center text-[12px] font-semibold text-ink-3 tabular">{i + 1}</span>
              <label className="flex h-11 flex-1 items-center gap-2 rounded-2xl bg-surface-2 px-3 focus-within:shadow-[0_0_0_4px_var(--brand-soft)]">
                <input inputMode="numeric" value={r.min} onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, min: e.target.value.replace(/\D/g, "") } : x)))} className="w-full bg-transparent text-[15px] text-ink outline-none tabular" aria-label={`Slab ${i + 1} cases`} />
                <span className="text-[12.5px] text-ink-3">cases</span>
              </label>
              <label className="flex h-11 flex-1 items-center gap-2 rounded-2xl bg-surface-2 px-3 focus-within:shadow-[0_0_0_4px_var(--brand-soft)]">
                <span className="text-[12.5px] text-ink-3">−</span>
                <input inputMode="decimal" value={r.pct} onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, pct: e.target.value.replace(/[^\d.]/g, "") } : x)))} className="w-full bg-transparent text-[15px] text-ink outline-none tabular" aria-label={`Slab ${i + 1} discount percent`} />
                <span className="text-[12.5px] text-ink-3">%</span>
              </label>
              <span className="hidden w-24 text-right text-[12.5px] text-ink-2 tabular sm:block">
                {priceP > 0 && Number(r.pct) > 0 ? inr(Math.round(priceP * (1 - Number(r.pct) / 100))) : "—"}
              </span>
              <button onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} disabled={rows.length <= 1} aria-label={`Remove slab ${i + 1}`} className="grid size-9 place-items-center rounded-full text-ink-3 transition hover:bg-surface-2 hover:text-danger disabled:opacity-30">
                <Minus className="size-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      {slabErr && <p className="mt-2 text-[12.5px] text-danger">{slabErr}</p>}

      <div className="mt-6 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={save} loading={saving} disabled={!can}>
          {scheme ? "Save changes" : "Publish scheme"}
        </Button>
      </div>
    </div>
  );
}

function DateField({ label, value, onChange, min }: { label: string; value: string; onChange: (v: string) => void; min?: string }) {
  return (
    <label className="block">
      <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">{label}</span>
      <input
        type="date"
        value={value}
        min={min}
        onChange={(e) => onChange(e.target.value)}
        className="mt-2 h-11 w-full rounded-2xl bg-surface-2 px-4 text-[14.5px] text-ink outline-none focus:shadow-[0_0_0_4px_var(--brand-soft)] [color-scheme:light] dark:[color-scheme:dark]"
      />
    </label>
  );
}

/* ------------------------------------------------------------------ start a pool */

const PRESETS = [1, 2, 6, 24];

function StartPoolModal({ scheme, onClose }: { scheme: Scheme | null; onClose: () => void }) {
  return (
    <Modal open={!!scheme} onClose={onClose} label="Start a pool" className="max-w-xl">
      {scheme && <StartBody key={scheme.id} scheme={scheme} onClose={onClose} />}
    </Modal>
  );
}

function StartBody({ scheme, onClose }: { scheme: Scheme; onClose: () => void }) {
  const reach = useQuery<SchemeReach>(`d:reach:${scheme.id}`, () => liveApi.reach(scheme.id), { staleMs: 0 });
  const [target, setTarget] = useState<number>(scheme.slabs[0]?.min_cases ?? 0);
  const [hours, setHours] = useState<number>(2);
  const [custom, setCustom] = useState("");
  const [days, setDays] = useState(2);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ pool: Pool; invited: number } | null>(null);
  const r = reach.data;
  const h = custom ? Number(custom) : hours;
  const hoursOk = h >= 0.25 && h <= 72;

  const start = async () => {
    setSaving(true);
    try {
      const res = await liveApi.startPool(scheme.id, { target_cases: target, deadline_hours: h, delivery_days: days });
      setDone(res);
      toast("Pool started", { body: `${res.invited} ${res.invited === 1 ? "shop" : "shops"} invited · closes ${fmtDemoTime(res.pool.deadline)}`, tone: "join" });
      void invalidate("d:schemes");
    } catch (e) {
      setSaving(false);
      toast("Couldn't start the pool", { body: errorMessage(e), tone: "error" });
    }
  };

  if (done) {
    const p = done.pool;
    return (
      <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 380, damping: 30 }} className="text-center">
        <motion.span initial={{ scale: 0.4, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 420, damping: 18 }} className="mx-auto grid size-16 place-items-center rounded-3xl bg-ok-soft text-ok">
          <CheckCircle2 className="size-8" />
        </motion.span>
        <h2 className="mt-4 text-[22px] font-semibold tracking-[-0.02em] text-ink">Your pool is live</h2>
        <p className="mt-1 text-[14px] text-ink-2">
          {p.sku.emoji} {p.sku.name} · {p.target_cases} cases at −{pct(p.disc_bps)} · {inr(p.case_price_paise)}/case
        </p>
        <div className="mx-auto mt-5 grid max-w-sm grid-cols-2 gap-2 text-left">
          <div className="rounded-2xl bg-surface-2 p-3">
            <p className="text-[12px] text-ink-3">Shops invited</p>
            <p className="text-[20px] font-semibold text-ink tabular">{done.invited}</p>
          </div>
          <div className="rounded-2xl bg-surface-2 p-3">
            <p className="text-[12px] text-ink-3">Closes</p>
            <p className="text-[14px] font-semibold text-ink">{fmtDemoTime(p.deadline)}</p>
          </div>
        </div>
        <p className="mx-auto mt-4 max-w-sm text-[12.5px] text-ink-3">
          Each invited shop gets a Soundbox message. If the pool doesn&apos;t fill by the deadline, everyone is refunded automatically.
        </p>
        <Button className="mt-6" onClick={onClose}>
          Done
        </Button>
      </motion.div>
    );
  }

  return (
    <div>
      <h2 className="pr-10 text-[21px] font-semibold tracking-[-0.02em] text-ink">
        Start a pool · {scheme.sku.emoji} {scheme.sku.name}
      </h2>
      <p className="mt-1 text-[13.5px] text-ink-2">Mohalla invites real shops in your coverage. Their money is held in escrow until you deliver.</p>

      <div className={cn("mt-5 flex items-start gap-3 rounded-2xl p-4", r && !r.can_start ? "bg-warn-soft" : "bg-brand-soft/70")}>
        <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", r && !r.can_start ? "bg-surface text-warn" : "bg-surface text-brand-ink")}>
          <Users className="size-5" />
        </span>
        <div className="min-w-0">
          {!r ? (
            <>
              <Skeleton className="h-5 w-44" />
              <Skeleton className="mt-1.5 h-4 w-64" />
            </>
          ) : (
            <>
              <p className="text-[16px] font-semibold text-ink">
                Will invite {r.will_invite} {r.will_invite === 1 ? "shop" : "shops"}
              </p>
              <p className="mt-0.5 text-[13px] text-ink-2">
                {r.merchants === 0
                  ? "No Mohalla shops in your coverage yet."
                  : r.stocking > 0
                    ? `${r.stocking} of ${r.merchants} shops in your coverage stock ${scheme.sku.category.replace(/_/g, " ")}.`
                    : `None of the ${r.merchants} shops have shared what they stock yet, so all of them are invited.`}{" "}
                A pool needs at least {r.min_pool_shops} shops.
              </p>
              {r.reason && <p className="mt-1.5 text-[13px] font-medium text-warn">{r.reason}</p>}
            </>
          )}
        </div>
      </div>

      <p className="mt-5 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">Target</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {scheme.slabs.map((x) => {
          const on = target === x.min_cases;
          return (
            <button
              key={x.min_cases}
              onClick={() => setTarget(x.min_cases)}
              aria-pressed={on}
              className={cn("flex items-center justify-between rounded-2xl bg-surface p-3.5 text-left hairline transition-shadow", on && "shadow-[0_0_0_2px_var(--brand)]")}
            >
              <span>
                <span className="block text-[15px] font-semibold text-ink tabular">{x.min_cases} cases</span>
                <span className="block text-[12.5px] text-ink-3 tabular">{inr(Math.round(scheme.case_price_paise * (1 - x.disc_bps / 10000)))} / case</span>
              </span>
              <span className="rounded-full bg-ok-soft px-2 py-0.5 text-[12.5px] font-semibold text-ok">−{pct(x.disc_bps)}</span>
            </button>
          );
        })}
      </div>

      <p className="mt-5 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">Shops can join for</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {PRESETS.map((p) => {
          const on = !custom && hours === p;
          return (
            <button
              key={p}
              onClick={() => {
                setHours(p);
                setCustom("");
              }}
              aria-pressed={on}
              className={cn("h-10 rounded-full px-4 text-[14px] font-medium transition", on ? "bg-navy text-white dark:bg-brand dark:text-[#00142e]" : "bg-surface-2 text-ink-2 hover:bg-surface-3")}
            >
              {p < 24 ? `${p} h` : "1 day"}
            </button>
          );
        })}
        <label className={cn("flex h-10 items-center gap-1.5 rounded-full bg-surface-2 px-3.5", custom && "shadow-[0_0_0_2px_var(--brand)]")}>
          <input inputMode="decimal" value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^\d.]/g, ""))} placeholder="Custom" className="w-16 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-3 tabular" aria-label="Custom deadline in hours" />
          <span className="text-[13px] text-ink-3">hours</span>
        </label>
      </div>
      {!hoursOk && <p className="mt-1.5 text-[12.5px] text-danger">Between 15 minutes (0.25 h) and 72 hours.</p>}

      <div className="mt-5 flex items-center justify-between rounded-2xl bg-surface-2 p-3.5">
        <div>
          <p className="text-[14px] font-medium text-ink">Deliver within</p>
          <p className="text-[12.5px] text-ink-3">after joining closes</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setDays((d) => Math.max(1, d - 1))} aria-label="Fewer days" className="grid size-9 place-items-center rounded-full bg-surface text-ink hairline disabled:opacity-40" disabled={days <= 1}>
            <Minus className="size-4" />
          </button>
          <span className="w-16 text-center text-[15px] font-semibold text-ink tabular">
            {days} {days === 1 ? "day" : "days"}
          </span>
          <button onClick={() => setDays((d) => Math.min(14, d + 1))} aria-label="More days" className="grid size-9 place-items-center rounded-full bg-surface text-ink hairline disabled:opacity-40" disabled={days >= 14}>
            <Plus className="size-4" />
          </button>
        </div>
      </div>

      <div className="mt-6 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="brand" onClick={start} loading={saving} disabled={!r?.can_start || !hoursOk || !target}>
          <Rocket className="size-4" /> Start pool
        </Button>
      </div>
    </div>
  );
}

export function SchemesPage() {
  return (
    <div className="min-h-dvh bg-bg">
      <RoleGate role="distributor" fallback={<DashSkeleton />}>
        <Header />
        <Schemes />
      </RoleGate>
      <Toaster />
    </div>
  );
}
