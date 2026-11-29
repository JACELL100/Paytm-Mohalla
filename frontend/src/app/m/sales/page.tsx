"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CalendarDays, CheckCircle2, Download, FileSpreadsheet, FileUp, Mic, ReceiptText, TrendingUp, Upload } from "lucide-react";
import { dataApi, saveBlob } from "@/lib/data-api";
import { errorMessage } from "@/lib/api";
import { invalidate, useQuery } from "@/lib/query";
import { useLang } from "@/lib/i18n";
import { cn, fmtDay, inr } from "@/lib/format";
import { MHeader } from "@/components/merchant/MHeader";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/Toaster";
import { BasisChip, SalesBars } from "@/components/data/bits";
import { useMerchantLayout } from "@/lib/merchant-view";
import type { SalesOverview, SalesUpload, UploadResult } from "@/lib/data-types";

type Stage = "idle" | "reading" | "uploading" | "forecasting" | "done" | "error";

const STAGES: Record<Exclude<Stage, "idle" | "done" | "error">, { hi: string; en: string; pct: number }> = {
  reading: { hi: "फ़ाइल पढ़ रहे हैं…", en: "Reading the file…", pct: 18 },
  uploading: { hi: "भुगतान गिन रहे हैं…", en: "Counting payments…", pct: 55 },
  forecasting: { hi: "आपकी बिक्री से नया अनुमान बना रहे हैं…", en: "Building your forecast from your sales…", pct: 85 },
};

export default function SalesPage() {
  const { lang } = useLang();
  const hi = lang === "hi";
  const desktop = useMerchantLayout() === "desktop";
  const q = useQuery<SalesOverview>("data:sales", () => dataApi.sales(60), { staleMs: 3000 });
  const s = q.data;
  const fileRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>("idle");
  const [result, setResult] = useState<UploadResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [entry, setEntry] = useState("");
  const [entryDay, setEntryDay] = useState<"today" | "yesterday">("today");
  const [saving, setSaving] = useState(false);

  async function upload(file: Blob, name: string, sample = false) {
    setErr(null);
    setResult(null);
    setStage("reading");
    const t1 = setTimeout(() => setStage((x) => (x === "reading" ? "uploading" : x)), 600);
    const t2 = setTimeout(() => setStage((x) => (x === "uploading" ? "forecasting" : x)), 2600);
    try {
      const r = await dataApi.uploadStatement(file, name, sample);
      setResult(r);
      setStage("done");
      void invalidate("data:sales");
      void invalidate("m:home");
      void invalidate("forecast:");
    } catch (e) {
      setErr(errorMessage(e));
      setStage("error");
    } finally {
      clearTimeout(t1);
      clearTimeout(t2);
    }
  }

  async function trySample() {
    try {
      const blob = await dataApi.sampleStatement("csv");
      await upload(blob, "paytm_statement_sample.csv", true);
    } catch (e) {
      setErr(errorMessage(e));
      setStage("error");
    }
  }

  async function download(fmt: "csv" | "xlsx") {
    try {
      saveBlob(await dataApi.sampleStatement(fmt), `paytm_statement_sample.${fmt}`);
    } catch (e) {
      toast(hi ? "डाउनलोड नहीं हुआ" : "Download failed", { body: errorMessage(e), tone: "error" });
    }
  }

  async function saveEntry() {
    const paise = Math.round(Number(entry.replace(/[^\d.]/g, "")) * 100);
    if (!paise) return;
    setSaving(true);
    try {
      const r = await dataApi.salesEntry(paise, entryDay);
      toast(hi ? "बिक्री लिख ली" : "Sales recorded", { body: hi ? r.reply_hi : r.reply_en, tone: "success" });
      setEntry("");
      void invalidate("data:sales");
      void invalidate("m:home");
    } catch (e) {
      toast(hi ? "नहीं हो सका" : "Couldn't save", { body: errorMessage(e), tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  const busy = stage === "reading" || stage === "uploading" || stage === "forecasting";

  return (
    <div className={desktop ? undefined : "pb-6"}>
      <MHeader back title={hi ? "मेरी बिक्री" : "My sales"} subtitle={hi ? "My sales" : "मेरी बिक्री"} />
      {/* desktop: chart full width, then upload + manual entry side by side, then last upload + bill scan */}
      <div className={desktop ? "space-y-6" : "space-y-5 px-4"}>
        {/* chart */}
        <section className={cn("rounded-[26px] bg-surface hairline shadow-[var(--shadow-soft)]", desktop ? "p-6" : "p-4")}>
          <div className="flex items-center justify-between gap-2">
            <h2 className={cn("text-[15px] font-semibold text-ink", hi && "lang-hi")}>{hi ? "रोज़ की बिक्री (60 दिन)" : "Daily sales (60 days)"}</h2>
            {s && <BasisChip basis={s.basis} lang={lang} />}
          </div>
          {!s ? (
            <Skeleton className={cn("mt-3", desktop ? "h-64" : "h-40")} />
          ) : s.days.length ? (
            <>
              {desktop ? <SalesBars days={s.days} lang={lang} width={1000} height={220} /> : <SalesBars days={s.days} lang={lang} />}
              <div className={cn("mt-3 grid grid-cols-3 gap-2 text-center", desktop && "mx-auto max-w-[720px] gap-3")}>
                <Stat label={hi ? "कुल" : "Total"} value={inr(s.total_paise)} />
                <Stat label={hi ? "पिछले 7 दिन / रोज़" : "Last 7 days / day"} value={inr(s.last7_avg_paise)} />
                <Stat label={hi ? "दिन दर्ज" : "Days recorded"} value={String(s.days_of_sales)} />
              </div>
            </>
          ) : (
            <div className="mt-4 rounded-2xl bg-surface-2 p-5 text-center">
              <TrendingUp className="mx-auto size-7 text-ink-3" />
              <p className={cn("mt-2 text-[14px] text-ink-2", hi && "lang-hi")}>
                {hi ? "अभी कोई बिक्री दर्ज नहीं है। Paytm स्टेटमेंट अपलोड करें या आज की बिक्री लिखें।" : "No sales yet. Upload your Paytm statement or enter today's sales."}
              </p>
            </div>
          )}
          {s && s.basis === "estimate" && (
            <p className={cn("mt-3 text-[12.5px] leading-relaxed text-ink-3", hi && "lang-hi")}>
              {hi
                ? `अभी आपके अनुमान आस-पास की ऐसी दुकानों से बने हैं। ${s.days_needed} दिन की बिक्री और जुड़ते ही वे आपकी अपनी बिक्री पर बनेंगे।`
                : `Forecasts are estimates from similar shops nearby. ${s.days_needed} more days of sales and they switch to your own sales.`}
            </p>
          )}
        </section>

        <Row desktop={desktop}>
          {/* upload */}
          <section className="overflow-hidden rounded-[26px] bg-surface p-4 hairline shadow-[var(--shadow-soft)]">
            <div className="flex items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-ink">
                <FileSpreadsheet className="size-5" />
              </span>
              <div className="min-w-0">
                <h2 className={cn("text-[15px] font-semibold text-ink", hi && "lang-hi")}>{hi ? "Paytm स्टेटमेंट अपलोड करें" : "Upload Paytm statement"}</h2>
                <p className={cn("mt-0.5 text-[12.5px] leading-relaxed text-ink-3", hi && "lang-hi")}>
                  {hi
                    ? "Paytm for Business ऐप → Payments → Download statement (CSV, Excel या PDF)। सिर्फ़ सफल भुगतान गिने जाते हैं।"
                    : "Paytm for Business app → Payments → Download statement (CSV, Excel or PDF). Only successful payments count."}
                </p>
              </div>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.xlsx,.xlsm,.pdf,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void upload(f, f.name);
                e.target.value = "";
              }}
            />
            <Button className="mt-4 w-full" size="lg" disabled={busy} onClick={() => fileRef.current?.click()}>
              <Upload className="size-4" /> {hi ? "फ़ाइल चुनें" : "Choose file"}
            </Button>
            <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
              <Button variant="secondary" size="md" disabled={busy} onClick={trySample}>
                <FileUp className="size-4" /> {hi ? "सैंपल स्टेटमेंट से आज़माएँ" : "Try a sample statement"}
              </Button>
              <Button variant="ghost" size="md" aria-label={hi ? "सैंपल डाउनलोड" : "Download sample"} onClick={() => download("csv")}>
                <Download className="size-4" />
              </Button>
            </div>

            <AnimatePresence mode="wait">
              {busy && (
                <motion.div key="busy" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-4" aria-live="polite">
                  <div className="h-2 overflow-hidden rounded-full bg-surface-2">
                    <motion.div className="h-full rounded-full bg-brand" animate={{ width: `${STAGES[stage as keyof typeof STAGES].pct}%` }} transition={{ duration: 0.6, ease: "easeOut" }} />
                  </div>
                  <p className={cn("mt-2 text-[13px] text-ink-2", hi && "lang-hi")}>{STAGES[stage as keyof typeof STAGES][lang]}</p>
                </motion.div>
              )}
              {stage === "error" && err && (
                <motion.p key="err" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-4 rounded-2xl bg-danger-soft p-3 text-[13px] text-danger" role="alert">
                  {err}
                </motion.p>
              )}
              {stage === "done" && result && <ResultCard key="done" r={result} />}
            </AnimatePresence>
          </section>

          {/* manual / voice entry */}
          <section className="rounded-[26px] bg-surface p-4 hairline shadow-[var(--shadow-soft)]">
            <h2 className={cn("text-[15px] font-semibold text-ink", hi && "lang-hi")}>{hi ? "आज की बिक्री लिखें" : "Enter a day's sales"}</h2>
            <div className="mt-3 grid grid-cols-2 gap-1 rounded-full bg-surface-2 p-1 text-[13px] font-semibold">
              {(["today", "yesterday"] as const).map((d) => (
                <button key={d} onClick={() => setEntryDay(d)} className={cn("h-8 rounded-full transition", entryDay === d ? "bg-surface text-ink shadow-[var(--shadow-soft)]" : "text-ink-3")}>
                  {d === "today" ? (hi ? "आज" : "Today") : hi ? "कल" : "Yesterday"}
                </button>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <label className="flex h-12 flex-1 items-center gap-2 rounded-2xl bg-surface-2 px-4">
                <span className="text-[15px] font-semibold text-ink-3">₹</span>
                <input
                  inputMode="decimal"
                  value={entry}
                  onChange={(e) => setEntry(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && saveEntry()}
                  placeholder="4,200"
                  aria-label={hi ? "बिक्री की रकम" : "Sales amount"}
                  className="h-full min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-ink-3"
                />
              </label>
              <Button size="lg" loading={saving} disabled={!entry} onClick={saveEntry}>
                {hi ? "लिखें" : "Save"}
              </Button>
            </div>
            <Link href="/m/talk" className={cn("mt-3 flex items-center gap-2 text-[12.5px] text-ink-3", hi && "lang-hi")}>
              <Mic className="size-4 text-brand-ink" />
              {hi ? "या साथी से बोलिए: “आज 4200 की बिक्री हुई”" : "Or tell Saathi: “aaj 4200 ki bikri hui”"}
            </Link>
          </section>
        </Row>

        <Row desktop={desktop}>
          {/* last upload */}
          {s?.last_upload && stage !== "done" && <LastUpload u={s.last_upload} />}

          <Link href="/m/bill" className="flex items-center gap-3 rounded-[22px] bg-surface p-3.5 hairline shadow-[var(--shadow-soft)] transition active:scale-[0.985]">
            <span className="grid size-11 place-items-center rounded-2xl bg-surface-2 text-ink-2">
              <ReceiptText className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className={cn("text-[14.5px] font-semibold text-ink", hi && "lang-hi")}>{hi ? "बिल स्कैन करें" : "Scan a bill"}</p>
              <p className={cn("text-[12.5px] text-ink-3", hi && "lang-hi")}>{hi ? "स्टॉक और आपकी दुकान का सामान अपने-आप अपडेट" : "Updates your stock and what your shop sells"}</p>
            </div>
          </Link>
        </Row>
      </div>
    </div>
  );
}

/** Desktop: a two-up row of cards. Phone: no wrapper (cards stay in the page's single column). */
function Row({ desktop, children }: { desktop: boolean; children: React.ReactNode }) {
  if (!desktop) return <>{children}</>;
  return <div className="grid items-start gap-6 md:grid-cols-2">{children}</div>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-surface-2 px-2 py-2.5">
      <p className="tabular text-[15px] font-semibold tracking-[-0.02em] text-ink">{value}</p>
      <p className="mt-0.5 text-[11px] leading-tight text-ink-3">{label}</p>
    </div>
  );
}

function ResultCard({ r }: { r: UploadResult }) {
  const { lang } = useLang();
  const hi = lang === "hi";
  const u = r.upload;
  const skipped = Object.values(u.summary.skipped ?? {}).reduce((a, b) => a + b, 0);
  return (
    <motion.div initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} className="mt-4 rounded-[22px] bg-ok-soft p-4" aria-live="polite">
      <p className={cn("flex items-center gap-2 text-[15px] font-semibold text-ok", hi && "lang-hi")}>
        <CheckCircle2 className="size-5" /> {hi ? "स्टेटमेंट पढ़ लिया" : "Statement read"}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 text-[13px]">
        <KV k={hi ? "सफल भुगतान" : "Successful payments"} v={u.rows_used.toLocaleString("en-IN")} />
        <KV k={hi ? "दिन" : "Days"} v={`${u.days} · ${u.period_start ? fmtDay(u.period_start) : ""}–${u.period_end ? fmtDay(u.period_end) : ""}`} />
        <KV k={hi ? "कुल बिक्री" : "Total sales"} v={inr(u.total_paise)} />
        <KV k={hi ? "रोज़ का औसत" : "Daily average"} v={inr(r.avg_daily_paise)} />
      </div>
      {skipped > 0 && (
        <p className={cn("mt-2 text-[12px] text-ink-3", hi && "lang-hi")}>
          {hi ? `${skipped} लाइनें छोड़ीं (असफल / पेंडिंग / रिफ़ंड)` : `${skipped} lines skipped (failed / pending / refunded)`}
        </p>
      )}
      <div className="mt-3 flex items-center gap-2">
        <BasisChip basis={r.basis} lang={lang} />
        <Link href="/m" className="text-[13px] font-semibold text-brand-ink">
          {hi ? "नया अनुमान देखें →" : "See your new forecast →"}
        </Link>
      </div>
      {r.forecasts[0]?.explanation_hi && (
        <p className="mt-2 text-[13px] leading-relaxed text-ink-2">{hi ? r.forecasts[0].explanation_hi : r.forecasts[0].explanation_en}</p>
      )}
    </motion.div>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-xl bg-surface/70 px-3 py-2">
      <p className="text-[11px] text-ink-3">{k}</p>
      <p className="tabular text-[14px] font-semibold text-ink">{v}</p>
    </div>
  );
}

function LastUpload({ u }: { u: SalesUpload }) {
  const { lang } = useLang();
  const hi = lang === "hi";
  return (
    <section className="flex items-center gap-3 rounded-[22px] bg-surface p-3.5 hairline shadow-[var(--shadow-soft)]">
      <span className="grid size-11 place-items-center rounded-2xl bg-surface-2 text-ink-2">
        <CalendarDays className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("text-[13px] text-ink-3", hi && "lang-hi")}>{hi ? "पिछला अपलोड" : "Last upload"}{u.source.startsWith("sample") ? (hi ? " · सैंपल" : " · sample") : ""}</p>
        <p className="truncate text-[14.5px] font-semibold text-ink">
          {u.days} {hi ? "दिन" : "days"} · {inr(u.total_paise)}
        </p>
        <p className="text-[12px] text-ink-3">
          {u.period_start && fmtDay(u.period_start)} – {u.period_end && fmtDay(u.period_end)} · {u.rows_used.toLocaleString("en-IN")} {hi ? "भुगतान" : "payments"}
        </p>
      </div>
    </section>
  );
}
