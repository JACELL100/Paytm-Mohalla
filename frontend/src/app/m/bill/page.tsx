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
import { MHeader } from "@/components/merchant/MHeader";
import { Button } from "@/components/ui/Button";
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
  const { lang } = useLang();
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
      if (!b.items.length) setErr(hi ? "इस फ़ोटो में बिल की लाइनें नहीं मिलीं। साफ़ फ़ोटो लेकर फिर कोशिश करें।" : "No bill lines found in this photo. Try a sharper photo.");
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

  const skus = bill?.skus ?? [];
  const caseSize = (id: string | null) => skus.find((s) => s.id === id)?.case_size ?? 1;
  const matched = rows.filter((r) => r.sku_id && r.qty_units > 0).length;
  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) void read(f);
    e.target.value = "";
  };

  const idleCard = !bill && !reading && (
    <section className="rounded-[26px] bg-surface p-5 text-center hairline shadow-[var(--shadow-soft)]">
      <span className="mx-auto grid size-14 place-items-center rounded-[20px] bg-brand-soft text-brand-ink">
        <ScanText className="size-7" />
      </span>
      <h2 className={cn("mt-3 text-[17px] font-semibold text-ink", hi && "lang-hi")}>{hi ? "डिस्ट्रीब्यूटर के बिल की फ़ोटो लें" : "Take a photo of a distributor bill"}</h2>
      <p className={cn("mx-auto mt-1 max-w-[290px] text-[13px] leading-relaxed text-ink-3", hi && "lang-hi")}>
        {hi
          ? "AI बिल की हर लाइन पढ़ेगा। आप जाँच लें, फिर स्टॉक और आपकी दुकान का सामान-मिश्रण अपडेट होगा।"
          : "AI reads every line. You check it, then your stock and your shop's product mix update."}
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button size="lg" onClick={() => camRef.current?.click()}>
          <Camera className="size-4" /> {hi ? "कैमरा" : "Camera"}
        </Button>
        <Button size="lg" variant="secondary" onClick={() => galRef.current?.click()}>
          <ImageUp className="size-4" /> {hi ? "गैलरी" : "Gallery"}
        </Button>
      </div>
    </section>
  );

  const photo = (
    <>
      {preview && (reading || (bill && !done)) && (
        <div className="relative overflow-hidden rounded-[22px] hairline">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt={hi ? "बिल की फ़ोटो" : "Bill photo"} className={cn(desktop ? "max-h-[70vh] w-full bg-surface-2 object-contain object-top" : "max-h-56 w-full object-cover object-top", reading && "opacity-60")} />
          {reading && (
            <motion.div
              aria-hidden
              className="absolute inset-x-0 h-12 bg-gradient-to-b from-transparent via-brand/40 to-transparent"
              animate={{ top: ["-10%", "90%"] }}
              transition={{ duration: 1.4, repeat: Infinity, repeatType: "reverse", ease: "easeInOut" }}
            />
          )}
        </div>
      )}
      {reading && (
        <p className={cn("text-center text-[14px] text-ink-2", hi && "lang-hi")} aria-live="polite">
          {hi ? "बिल पढ़ रहे हैं…" : "Reading the bill…"}
        </p>
      )}
    </>
  );

  const errorNote = err && (
    <p className="rounded-2xl bg-danger-soft p-3 text-[13px] text-danger" role="alert">
      {err}
    </p>
  );

  const results = (
    <AnimatePresence mode="wait">
      {bill && !done && rows.length > 0 && (
        <motion.section key="review" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={cn("rounded-[26px] bg-surface hairline shadow-[var(--shadow-soft)]", desktop ? "p-6" : "p-4")}>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className={cn("shrink-0 text-[15px] font-semibold text-ink", hi && "lang-hi")}>{hi ? "जाँच लें" : "Check the lines"}</h2>
            <p className="min-w-0 truncate text-[12px] text-ink-3">
              {[bill.supplier, bill.bill_no].filter(Boolean).join(" · ")}
              {bill.total_paise ? ` · ${inr(bill.total_paise)}` : ""}
            </p>
          </div>
          <ul className={cn("mt-3", desktop ? "grid gap-2.5 xl:grid-cols-2" : "space-y-2.5")}>
            {rows.map((r, idx) => (
              <li key={r.line} className={cn("rounded-2xl p-3", r.sku_id ? "bg-surface-2" : "bg-warn-soft")}>
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 text-[13.5px] font-medium text-ink">
                    {r.name}
                    <span className="ml-1 text-[12px] font-normal text-ink-3">
                      {r.qty} {r.unit ?? ""}
                      {r.amount_paise ? ` · ${inr(r.amount_paise)}` : ""}
                    </span>
                  </p>
                  {r.sku_id && r.match_score > 0 && <span className="shrink-0 text-[11px] text-ink-3">{r.match_score}%</span>}
                </div>
                <div className="mt-2 grid grid-cols-[1fr_92px] gap-2">
                  <select
                    value={r.sku_id ?? ""}
                    aria-label={hi ? "सामान चुनें" : "Product"}
                    onChange={(e) => {
                      const v = e.target.value || null;
                      setRows((rs) => rs.map((x, i) => (i === idx ? { ...x, sku_id: v } : x)));
                    }}
                    className="h-10 min-w-0 rounded-xl bg-surface px-2 text-[13px] text-ink hairline"
                  >
                    <option value="">{hi ? "— छोड़ें —" : "— skip —"}</option>
                    {skus.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.emoji} {hi ? s.name_hi : s.name}
                      </option>
                    ))}
                  </select>
                  <label className="flex h-10 items-center gap-1 rounded-xl bg-surface px-2 hairline">
                    <input
                      inputMode="numeric"
                      value={String(r.qty_units)}
                      aria-label={hi ? "कितने पीस" : "Units"}
                      onChange={(e) => {
                        const n = Math.max(0, Math.round(Number(e.target.value.replace(/\D/g, "")) || 0));
                        setRows((rs) => rs.map((x, i) => (i === idx ? { ...x, qty_units: n } : x)));
                      }}
                      className="h-full w-full min-w-0 bg-transparent text-right text-[14px] tabular text-ink outline-none"
                    />
                    <span className="text-[11px] text-ink-3">{hi ? "पीस" : "pcs"}</span>
                  </label>
                </div>
                {r.sku_id && caseSize(r.sku_id) > 1 && (
                  <p className="mt-1 text-[11px] text-ink-3">
                    = {(r.qty_units / caseSize(r.sku_id)).toFixed(1).replace(/\.0$/, "")} {hi ? "केस" : "cases"}
                  </p>
                )}
              </li>
            ))}
          </ul>
          <Button className="mt-4 w-full" size="xl" variant="brand" loading={applying} disabled={!matched} onClick={apply}>
            <PackagePlus className="size-5" /> {hi ? `${matched} सामान स्टॉक में जोड़ें` : `Add ${matched} items to stock`}
          </Button>
          <button onClick={() => { setBill(null); setRows([]); }} className="mt-2 w-full text-center text-[13px] text-ink-3">
            {hi ? "दूसरी फ़ोटो लें" : "Take another photo"}
          </button>
        </motion.section>
      )}
      {done && (
        <motion.section key="done" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-[26px] bg-ok-soft p-4">
          <p className={cn("flex items-center gap-2 text-[15px] font-semibold text-ok", hi && "lang-hi")}>
            <CheckCircle2 className="size-5" /> {hi ? "स्टॉक अपडेट हो गया" : "Stock updated"}
          </p>
          <ul className="mt-3 space-y-1.5 text-[13.5px] text-ink">
            {done.stock_added.map((x) => (
              <li key={x.sku_id} className="flex justify-between">
                <span>{x.emoji} {x.name}</span>
                <b className="tabular">+{x.units}</b>
              </li>
            ))}
          </ul>
          <p className={cn("mt-3 text-[12.5px] font-semibold text-ink-2", hi && "lang-hi")}>{hi ? "आपकी दुकान का सामान-मिश्रण" : "Your shop's product mix"}</p>
          <div className="mt-1.5 space-y-1">
            {done.category_mix.slice(0, 4).map((c) => (
              <div key={c.category} className="flex items-center gap-2 text-[12.5px]">
                <span className={cn("w-28 truncate text-ink-2", hi && "lang-hi")}>{hi ? c.label_hi : c.label_en}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface">
                  <span className="block h-full rounded-full bg-brand" style={{ width: `${Math.round(c.share * 100)}%` }} />
                </span>
                <span className="w-9 text-right tabular text-ink-3">{Math.round(c.share * 100)}%</span>
              </div>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => { setBill(null); setDone(null); setRows([]); setPreview(null); }}>
              {hi ? "एक और बिल" : "Another bill"}
            </Button>
            <Link href="/m" className="inline-flex h-10 items-center justify-center rounded-full bg-navy text-sm font-medium text-white">
              {hi ? "होम" : "Home"}
            </Link>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );

  const showPhoto = !!preview && (reading || (!!bill && !done));

  return (
    <div className={desktop ? undefined : "pb-6"}>
      <MHeader back title={hi ? "बिल स्कैन" : "Scan bill"} subtitle={hi ? "Scan bill" : "बिल स्कैन"} />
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
