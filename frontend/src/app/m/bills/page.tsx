"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Camera, FileText, Receipt, Sparkles, Upload } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { invalidate, useQuery } from "@/lib/query";
import { useLang } from "@/lib/i18n";
import { inr, pct } from "@/lib/format";
import { MHeader } from "@/components/merchant/MHeader";
import { toast } from "@/components/ui/Toaster";
import type { ScannedInvoice } from "@/lib/types";

export default function BillsPage() {
  const { lang } = useLang();
  const inputRef = useRef<HTMLInputElement>(null);
  const history = useQuery<ScannedInvoice[]>("m:invoices", api.invoices, { staleMs: 10000 });
  const [busy, setBusy] = useState(false);
  const [latest, setLatest] = useState<ScannedInvoice | null>(null);

  const runScan = async (file?: File | null, sample = false) => {
    setBusy(true);
    try {
      const res = await api.scanInvoice(file, sample);
      setLatest(res);
      toast(
        lang === "hi"
          ? `${res.units_added} यूनिट स्टॉक अपडेट हुए!`
          : `Updated ${res.units_added} units from bill`,
        {
          body:
            res.potential_savings_paise > 0
              ? `Save ${inr(res.potential_savings_paise)} by switching to Mohalla pools`
              : undefined,
          tone: "success",
        },
      );
      void invalidate("m:invoices");
      void invalidate("m:home");
    } catch (e) {
      toast(lang === "hi" ? "बिल स्कैन नहीं हो पाया" : "Could not scan bill", {
        body: errorMessage(e),
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const shown = latest ?? history.data?.[0] ?? null;

  return (
    <div className="pb-6">
      <MHeader
        back
        title={lang === "hi" ? "बिल स्कैन (AI Vision)" : "Snap-a-Bill AI"}
        subtitle={lang === "hi" ? "डिस्ट्रीब्यूटर बिल से स्टॉक और बचत निकालें" : "Groq Vision parses bills & finds pool savings"}
      />

      <div className="space-y-4 px-4">
        {/* Upload / Camera Capture Zone */}
        <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#002970] via-[#041D4D] to-[#040B1A] p-5 text-white shadow-[var(--shadow-lift)]">
          <div aria-hidden className="pointer-events-none absolute -right-12 -top-12 size-44 rounded-full bg-[#00BAF2]/25 blur-2xl" />
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void runScan(f, false);
              e.target.value = "";
            }}
          />

          <div className="relative flex items-start gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#00BAF2]/20 text-[#52DCFF] ring-1 ring-[#00BAF2]/35">
              <Receipt className="size-6" />
            </span>
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[#7CE0FF]">
                <Sparkles className="size-3" /> Groq Vision · Inventory Sync
              </span>
              <h2 className="mt-1.5 text-[18px] font-bold leading-snug">
                {lang === "hi" ? "कागज़ी बिल की फोटो खींचें" : "Snap any paper distributor bill"}
              </h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[#9DB8E6]">
                {lang === "hi"
                  ? "Paytm को पता चलेगा कि आपकी दुकान में कौन सा माल है और किस पूल से 4–6% बचत होगी।"
                  : "Extracts items, rates & case counts automatically, updates stock, and compares against open Mohalla pools."}
              </p>
            </div>
          </div>

          <div className="relative mt-5 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-2xl bg-[#00BAF2] px-4 text-[13.5px] font-bold text-[#040B1A] shadow-[0_10px_24px_-8px_rgba(0,186,242,0.85)] transition hover:brightness-105 disabled:opacity-50"
            >
              {busy ? (
                <span>{lang === "hi" ? "स्कैन हो रहा…" : "Scanning…"}</span>
              ) : (
                <>
                  <Camera className="size-4" />
                  <span>{lang === "hi" ? "बिल अपलोड करें" : "Snap / Upload"}</span>
                </>
              )}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runScan(null, true)}
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-white/20 bg-white/10 px-3 text-[13px] font-semibold text-white transition hover:bg-white/15 disabled:opacity-50"
            >
              <Upload className="size-4 text-[#52DCFF]" />
              <span>{lang === "hi" ? "सैंपल बिल आज़माएँ" : "Try sample bill"}</span>
            </button>
          </div>
        </div>

        {/* Parsed Result */}
        <AnimatePresence mode="wait">
          {shown && (
            <motion.section
              key={shown.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="rounded-[26px] bg-surface p-4 hairline shadow-[var(--shadow-soft)]"
            >
              <div className="flex items-start justify-between gap-2 border-b border-line pb-3">
                <div>
                  <p className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-ink-3">
                    {shown.supplier_name} · {shown.bill_date}
                  </p>
                  <p className="mt-0.5 text-[18px] font-bold text-ink">
                    {lang === "hi" ? "बिल राशि:" : "Bill total:"} {inr(shown.total_paise)}
                  </p>
                </div>
                <span className="rounded-full bg-ok-soft px-3 py-1 text-[12px] font-bold text-ok">
                  {lang === "hi" ? "पूल से बचत:" : "Save"} {inr(shown.potential_savings_paise)}
                </span>
              </div>

              <div className="mt-3 space-y-2.5">
                {shown.items.map((item, idx) => (
                  <div
                    key={`${item.raw_name}-${idx}`}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 p-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface text-[20px] hairline">
                        {item.emoji}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-semibold text-ink">
                          {lang === "hi" ? item.sku_name_hi : item.sku_name}
                        </p>
                        <p className="text-[12px] text-ink-3">
                          {item.cases} cs ({item.units_added} units) · Bill {inr(item.bill_rate_paise)}/cs
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      {item.potential_savings_paise > 0 && (
                        <p className="text-[12px] font-bold text-ok">−{inr(item.potential_savings_paise)}</p>
                      )}
                      {item.recommended_pool_id ? (
                        <Link
                          href={`/m/pools/${item.recommended_pool_id}`}
                          className="mt-1 inline-flex items-center gap-1 rounded-full bg-navy px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          -{pct(item.pool_disc_bps)} <ArrowRight className="size-3" />
                        </Link>
                      ) : (
                        <span className="text-[11px] text-ink-3">Synced</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {/* History */}
        {(history.data?.length ?? 0) > 1 && (
          <section className="rounded-[24px] bg-surface p-4 hairline">
            <h3 className="mb-2.5 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">
              <FileText className="size-3.5" /> {lang === "hi" ? "पिछले स्कैन किए गए बिल" : "Recent scanned bills"}
            </h3>
            <div className="space-y-2">
              {history.data!.slice(1, 5).map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => setLatest(inv)}
                  className="flex w-full items-center justify-between rounded-xl bg-surface-2 px-3 py-2 text-left text-[13px] transition hover:bg-surface-3"
                >
                  <span className="truncate font-medium text-ink">{inv.supplier_name}</span>
                  <span className="shrink-0 font-semibold text-ok">Save {inr(inv.potential_savings_paise)}</span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
