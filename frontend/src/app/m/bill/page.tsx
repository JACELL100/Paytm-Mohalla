"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Camera, CheckCircle2, ImageUp, PackagePlus, ScanText } from "lucide-react";
import { dataApi } from "@/lib/data-api";
import { errorMessage } from "@/lib/api";
import { invalidate } from "@/lib/query";
import { useLang } from "@/lib/i18n";
import { cn, inr } from "@/lib/format";
import { ProductGlyph, stripEmoji } from "@/lib/icons";
import { MHeader } from "@/components/merchant/MHeader";
import { Rise, SPRING } from "@/components/merchant/bits";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/primitives";
import { useMerchantLayout } from "@/lib/merchant-view";
import type { Bill, BillApplyResult } from "@/lib/data-types";

interface Row {
  line: number;
  name: string;
  qty: number;
  unit: string | null;
  amount_paise: number | null;
  sku_id: string | null;
  qty_units: number;
  match_score: number;
}

export default function BillPage() {
  const { lang, tx } = useLang();
  const hi = lang === "hi";
  const desktop = useMerchantLayout() === "desktop";
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [bill, setBill] = useState<Bill | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [done, setDone] = useState<BillApplyResult | null>(null);

  async function read(file: File) {
    setErr(null);
    setBill(null);
    setDone(null);
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(file);
    });
    setReading(true);
    try {
      const b = await dataApi.scanBill(file);
      setBill(b);
      setRows(b.items.map((i) => ({ line: i.line, name: i.name, qty: i.qty, unit: i.unit, amount_paise: i.amount_paise, sku_id: i.sku_id, qty_units: i.qty_units, match_score: i.match_score })));
      if (!b.items.length) setErr(tx("No bill lines found in this photo. Try a sharper photo.", "इस फ़ोटो में बिल की लाइनें नहीं मिलीं। साफ़ फ़ोटो लेकर फिर कोशिश करें।"));
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setReading(false);
    }
  }

  async function apply() {
    if (!bill) return;
    setApplying(true);
    try {
      const r = await dataApi.applyBill(bill.id, rows.map((r) => ({ line: r.line, sku_id: r.sku_id, qty_units: r.qty_units, name: r.name })));
      setDone(r);
      void invalidate("m:home");
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setApplying(false);
    }
  }

  const skus = bill?.skus ?? done?.invoice.skus ?? [];
  const skuOf = (id: string | null) => skus.find((s) => s.id === id);
  const caseSize = (id: string | null) => skuOf(id)?.case_size ?? 1;
  const matched = rows.filter((r) => r.sku_id && r.qty_units > 0).length;
  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) void read(f);
    e.target.value = "";
  };

  const idleCard = !bill && !reading && (
    <Rise>
      <Card className={cn("text-center", desktop ? "px-8 py-10" : "px-5 py-7")}>
        <span className="mx-auto grid size-14 place-items-center rounded-[20px] bg-brand-soft text-brand-ink">
          <ScanText className="size-7" strokeWidth={1.75} aria-hidden />
        </span>
        <h2 className="mt-4 text-balance text-[19px] font-semibold tracking-[-0.02em] text-ink">{tx("Take a photo of a distributor bill", "डिस्ट्रीब्यूटर के बिल की फ़ोटो लें")}</h2>
        <p className="mx-auto mt-1.5 max-w-[320px] text-[13.5px] leading-relaxed text-ink-3">
          {tx(
            "AI reads every line. You check it, then your stock and your shop's product mix update.",
            "AI बिल की हर लाइन पढ़ेगा। आप जाँच लें, फिर स्टॉक और आपकी दुकान का सामान-मिश्रण अपडेट होगा।",
          )}
        </p>
        <div className="mx-auto mt-6 grid max-w-[360px] grid-cols-2 gap-2">
          <Button size="lg" onClick={() => camRef.current?.click()}>
            <Camera className="size-4" aria-hidden /> {tx("Camera", "कैमरा")}
          </Button>
          <Button size="lg" variant="secondary" onClick={() => galRef.current?.click()}>
            <ImageUp className="size-4" aria-hidden /> {tx("Gallery", "गैलरी")}
          </Button>
        </div>
      </Card>
    </Rise>
  );

  const photo = (
    <>
      {preview && (reading || (bill && !done)) && (
        <Rise>
          <div className="relative overflow-hidden rounded-3xl bg-surface-2 hairline shadow-[var(--shadow-soft)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={preview}
              alt={tx("Bill photo", "बिल की फ़ोटो")}
              className={cn(
                "w-full transition-opacity duration-300",
                desktop ? "max-h-[70vh] object-contain object-top" : "max-h-56 object-cover object-top",
                reading && "opacity-60",
              )}
            />
            {reading && (
              <motion.div
                aria-hidden
                className="absolute inset-x-0 h-14 bg-gradient-to-b from-transparent via-brand/30 to-transparent"
                animate={{ top: ["-10%", "90%"] }}
                transition={{ duration: 1.6, repeat: Infinity, repeatType: "reverse", ease: "easeInOut" }}
              />
            )}
          </div>
        </Rise>
      )}
      {reading && (
        <p className="text-center text-[14px] text-ink-2" aria-live="polite">
          {tx("Reading the bill…", "बिल पढ़ रहे हैं…")}
        </p>
      )}
    </>
  );

  const errorNote = err && (
    <motion.p initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl bg-danger-soft px-4 py-3 text-[13px] text-danger" role="alert">
      {err}
    </motion.p>
  );

  const results = (
    <AnimatePresence mode="wait">
      {bill && !done && rows.length > 0 && (
        <motion.div key="review" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SPRING}>
          <Card className={desktop ? "p-6" : "p-5"}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">{tx("Check the lines", "जाँच लें")}</h2>
                <p className="mt-0.5 truncate text-[13px] text-ink-3">
                  {[bill.supplier, bill.bill_no].filter(Boolean).join(" · ") || tx("Match each line to a product", "हर लाइन को सामान से मिलाएँ")}
                </p>
              </div>
              {!!bill.total_paise && <p className="tabular shrink-0 text-[15px] font-semibold tracking-[-0.015em] text-ink">{inr(bill.total_paise)}</p>}
            </div>
            <ul className={cn("mt-4", desktop ? "grid gap-2.5 xl:grid-cols-2" : "space-y-2.5")}>
              {rows.map((r, idx) => {
                const sku = skuOf(r.sku_id);
                return (
                  <motion.li
                    key={r.line}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...SPRING, delay: Math.min(idx, 10) * 0.035 }}
                    className={cn("rounded-2xl p-3 transition-colors", r.sku_id ? "bg-surface-2" : "bg-warn-soft")}
                  >
                    <div className="flex items-start gap-3">
                      <ProductGlyph category={sku?.category} className={cn("size-9 rounded-xl", r.sku_id ? "bg-surface" : "bg-surface/70 text-warn")} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="min-w-0 truncate text-[13.5px] font-medium text-ink">{r.name}</p>
                          {r.sku_id && r.match_score > 0 && <span className="tabular shrink-0 text-[11.5px] text-ink-3">{r.match_score}%</span>}
                        </div>
                        <p className="tabular text-[12px] text-ink-3">
                          {r.qty} {r.unit ?? ""}
                          {r.amount_paise ? ` · ${inr(r.amount_paise)}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2.5 grid grid-cols-[1fr_96px] gap-2">
                      <select
                        value={r.sku_id ?? ""}
                        aria-label={tx("Product", "सामान चुनें")}
                        onChange={(e) => {
                          const v = e.target.value || null;
                          setRows((rs) => rs.map((x, i) => (i === idx ? { ...x, sku_id: v } : x)));
                        }}
                        className="h-10 min-w-0 rounded-xl bg-surface px-2.5 text-[13px] text-ink hairline outline-none focus-visible:shadow-[inset_0_0_0_1.5px_var(--brand)]"
                      >
                        <option value="">{tx("Skip this line", "यह लाइन छोड़ें")}</option>
                        {skus.map((s) => (
                          <option key={s.id} value={s.id}>
                            {stripEmoji(hi ? s.name_hi : s.name)}
                          </option>
                        ))}
                      </select>
                      <label className="flex h-10 items-center gap-1 rounded-xl bg-surface px-2.5 hairline focus-within:shadow-[inset_0_0_0_1.5px_var(--brand)]">
                        <input
                          inputMode="numeric"
                          value={String(r.qty_units)}
                          aria-label={tx("Units", "कितने पीस")}
                          onChange={(e) => {
                            const n = Math.max(0, Math.round(Number(e.target.value.replace(/\D/g, "")) || 0));
                            setRows((rs) => rs.map((x, i) => (i === idx ? { ...x, qty_units: n } : x)));
                          }}
                          className="tabular h-full w-full min-w-0 bg-transparent text-right text-[14px] text-ink outline-none"
                        />
                        <span className="text-[11.5px] text-ink-3">{tx("pcs", "पीस")}</span>
                      </label>
                    </div>
                    {r.sku_id && caseSize(r.sku_id) > 1 && (
                      <p className="tabular mt-1.5 text-[11.5px] text-ink-3">
                        = {(r.qty_units / caseSize(r.sku_id)).toFixed(1).replace(/\.0$/, "")} {tx("cases", "केस")}
                      </p>
                    )}
                  </motion.li>
                );
              })}
            </ul>
            <Button className="mt-5 w-full" size="xl" variant="brand" loading={applying} disabled={!matched} onClick={apply}>
              <PackagePlus className="size-5" aria-hidden /> {tx(`Add ${matched} items to stock`, `${matched} सामान स्टॉक में जोड़ें`)}
            </Button>
            <button
              onClick={() => {
                setBill(null);
                setRows([]);
              }}
              className="mt-2 h-10 w-full rounded-full text-center text-[13px] font-medium text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink-2"
            >
              {tx("Take another photo", "दूसरी फ़ोटो लें")}
            </button>
          </Card>
        </motion.div>
      )}
      {done && (
        <motion.div key="done" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={SPRING}>
          <Card className={desktop ? "p-6" : "p-5"}>
            <div className="flex items-center gap-3">
              <motion.span
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 420, damping: 24, delay: 0.05 }}
                className="grid size-10 place-items-center rounded-full bg-ok-soft text-ok"
              >
                <CheckCircle2 className="size-5" aria-hidden />
              </motion.span>
              <div>
                <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">{tx("Stock updated", "स्टॉक अपडेट हो गया")}</h2>
                <p className="text-[13px] text-ink-3">{tx(`${done.stock_added.length} products added`, `${done.stock_added.length} सामान जुड़े`)}</p>
              </div>
            </div>
            <ul className="mt-4 divide-y divide-line rounded-2xl bg-surface-2">
              {done.stock_added.map((x) => (
                <li key={x.sku_id} className="flex items-center gap-3 px-3.5 py-2.5 text-[13.5px] text-ink">
                  <ProductGlyph category={skuOf(x.sku_id)?.category} className="size-8 rounded-xl bg-surface" />
                  <span className="min-w-0 flex-1 truncate">{stripEmoji(x.name)}</span>
                  <b className="tabular font-semibold text-ok">+{x.units}</b>
                </li>
              ))}
            </ul>
            <p className="mt-5 text-[13px] font-semibold text-ink">{tx("Your shop's product mix", "आपकी दुकान का सामान-मिश्रण")}</p>
            <div className="mt-2.5 space-y-2">
              {done.category_mix.slice(0, 4).map((c, i) => (
                <div key={c.category} className="flex items-center gap-3 text-[12.5px]">
                  <span className="w-28 truncate text-ink-2">{hi ? c.label_hi : c.label_en}</span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                    <motion.span
                      className="block h-full rounded-full bg-brand"
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.round(c.share * 100)}%` }}
                      transition={{ type: "spring", stiffness: 120, damping: 22, delay: 0.1 + i * 0.06 }}
                    />
                  </span>
                  <span className="tabular w-9 text-right text-ink-3">{Math.round(c.share * 100)}%</span>
                </div>
              ))}
            </div>
            <div className="mt-6 grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setBill(null);
                  setDone(null);
                  setRows([]);
                  setPreview(null);
                }}
              >
                {tx("Another bill", "एक और बिल")}
              </Button>
              <Link
                href="/m"
                className="inline-flex h-10 items-center justify-center rounded-full bg-navy text-sm font-medium text-white transition-colors hover:bg-navy-2 active:scale-[0.98]"
              >
                {tx("Home", "होम")}
              </Link>
            </div>
          </Card>
        </motion.div>
      )}
    </AnimatePresence>
  );

  const showPhoto = !!preview && (reading || (!!bill && !done));

  return (
    <div className={desktop ? undefined : "pb-6"}>
      <MHeader back title={tx("Scan bill", "बिल स्कैन")} subtitle={tx("Stock from a distributor bill", "डिस्ट्रीब्यूटर बिल से स्टॉक")} />
      <div className={desktop ? undefined : "space-y-4 px-4"}>
        <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />
        <input ref={galRef} type="file" accept="image/*" className="hidden" onChange={onFile} />

        {desktop ? (
          // Desktop: the bill photo stays beside the line-by-line review; the start and done cards sit in a centred column.
          <div className={cn("grid items-start gap-6", showPhoto ? "lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]" : "mx-auto max-w-[720px]")}>
            {showPhoto && <div className="space-y-4 lg:sticky lg:top-24">{photo}</div>}
            <div className="min-w-0 space-y-4">
              {idleCard}
              {errorNote}
              {results}
            </div>
          </div>
        ) : (
          <>
            {idleCard}
            {photo}
            {errorNote}
            {results}
          </>
        )}
      </div>
    </div>
  );
}
