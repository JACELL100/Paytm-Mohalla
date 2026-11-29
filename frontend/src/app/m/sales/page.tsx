"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CalendarDays, CheckCircle2, ChevronRight, Download, FileSpreadsheet, FileUp, Mic, ReceiptText, TrendingUp, Upload } from "lucide-react";
import { dataApi, saveBlob } from "@/lib/data-api";
import { errorMessage } from "@/lib/api";
import { invalidate, useQuery } from "@/lib/query";
import { useLang } from "@/lib/i18n";
import { cn, fmtDay, inr } from "@/lib/format";
import { stripEmoji } from "@/lib/icons";
import { MHeader } from "@/components/merchant/MHeader";
import { Rise, SPRING } from "@/components/merchant/bits";
import { Button } from "@/components/ui/Button";
import { Card, NumberTicker, Skeleton } from "@/components/ui/primitives";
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
  const { lang, tx } = useLang();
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
      toast(tx("Download failed", "डाउनलोड नहीं हुआ"), { body: errorMessage(e), tone: "error" });
    }
  }

  async function saveEntry() {
    const paise = Math.round(Number(entry.replace(/[^\d.]/g, "")) * 100);
    if (!paise) return;
    setSaving(true);
    try {
      const r = await dataApi.salesEntry(paise, entryDay);
      toast(tx("Sales recorded", "बिक्री लिख ली"), { body: stripEmoji(hi ? r.reply_hi : r.reply_en), tone: "success" });
      setEntry("");
      void invalidate("data:sales");
      void invalidate("m:home");
    } catch (e) {
      toast(tx("Couldn't save", "नहीं हो सका"), { body: errorMessage(e), tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  const busy = stage === "reading" || stage === "uploading" || stage === "forecasting";
  const pad = desktop ? "p-6" : "p-5";

  return (
    <div className={desktop ? undefined : "pb-6"}>
      <MHeader back title={tx("My sales", "मेरी बिक्री")} subtitle={tx("Paytm payments and forecasts", "Paytm भुगतान और अनुमान")} />
      {/* desktop: chart full width, then upload + manual entry side by side, then last upload + bill scan */}
      <div className={desktop ? "space-y-6" : "space-y-4 px-4"}>
        {/* chart */}
        <Rise>
          <Card className={pad}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">{tx("Daily sales", "रोज़ की बिक्री")}</h2>
                <p className="mt-0.5 text-[13px] text-ink-3">{tx("Last 60 days", "पिछले 60 दिन")}</p>
              </div>
              {s && <BasisChip basis={s.basis} lang={lang} />}
            </div>
            {!s ? (
              <Skeleton className={cn("mt-4", desktop ? "h-64" : "h-40")} />
            ) : s.days.length ? (
              <>
                <div className="mt-2">
                  {desktop ? <SalesBars days={s.days} lang={lang} width={1000} height={220} /> : <SalesBars days={s.days} lang={lang} />}
                </div>
                <div className={cn("mt-4 grid grid-cols-3 divide-x divide-line rounded-2xl bg-surface-2", desktop && "mx-auto max-w-[760px]")}>
                  <Stat label={tx("Total", "कुल")} value={s.total_paise} money />
                  <Stat label={tx("Per day, last 7", "रोज़, पिछले 7 दिन")} value={s.last7_avg_paise} money />
                  <Stat label={tx("Days recorded", "दिन दर्ज")} value={s.days_of_sales} />
                </div>
              </>
            ) : (
              <div className="mt-4 rounded-2xl bg-surface-2 px-5 py-8 text-center">
                <span className="mx-auto grid size-11 place-items-center rounded-2xl bg-surface text-ink-3 hairline">
                  <TrendingUp className="size-5" strokeWidth={1.9} aria-hidden />
                </span>
                <p className="mx-auto mt-3 max-w-[320px] text-[14px] leading-relaxed text-ink-2">
                  {tx("No sales yet. Upload your Paytm statement or enter today's sales.", "अभी कोई बिक्री दर्ज नहीं है। Paytm स्टेटमेंट अपलोड करें या आज की बिक्री लिखें।")}
                </p>
              </div>
            )}
            {s && s.basis === "estimate" && (
              <p className="mt-4 text-[12.5px] leading-relaxed text-ink-3">
                {tx(
                  `Forecasts are estimates from similar shops nearby. ${s.days_needed} more days of sales and they switch to your own sales.`,
                  `अभी आपके अनुमान आस-पास की ऐसी दुकानों से बने हैं। ${s.days_needed} दिन की बिक्री और जुड़ते ही वे आपकी अपनी बिक्री पर बनेंगे।`,
                )}
              </p>
            )}
          </Card>
        </Rise>

        <Row desktop={desktop}>
          {/* upload */}
          <Rise i={1}>
            <Card className={cn("overflow-hidden", pad)}>
              <div className="flex items-start gap-3.5">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-ink">
                  <FileSpreadsheet className="size-5" strokeWidth={1.9} aria-hidden />
                </span>
                <div className="min-w-0">
                  <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">{tx("Upload Paytm statement", "Paytm स्टेटमेंट अपलोड करें")}</h2>
                  <p className="mt-1 text-[13px] leading-relaxed text-ink-3">
                    {tx(
                      "Paytm for Business app → Payments → Download statement (CSV, Excel or PDF). Only successful payments count.",
                      "Paytm for Business ऐप → Payments → Download statement (CSV, Excel या PDF)। सिर्फ़ सफल भुगतान गिने जाते हैं।",
                    )}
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
              <Button className="mt-5 w-full" size="lg" disabled={busy} onClick={() => fileRef.current?.click()}>
                <Upload className="size-4" aria-hidden /> {tx("Choose file", "फ़ाइल चुनें")}
              </Button>
              <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
                <Button variant="secondary" size="md" disabled={busy} onClick={trySample}>
                  <FileUp className="size-4" aria-hidden /> {tx("Try a sample statement", "सैंपल स्टेटमेंट से आज़माएँ")}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={tx("Download sample", "सैंपल डाउनलोड")}
                  title={tx("Download sample", "सैंपल डाउनलोड")}
                  onClick={() => download("csv")}
                >
                  <Download className="size-4" aria-hidden />
                </Button>
              </div>

              <AnimatePresence mode="wait">
                {busy && (
                  <motion.div key="busy" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SPRING} className="mt-5" aria-live="polite">
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                      <motion.div
                        className="h-full rounded-full bg-brand"
                        initial={{ width: "4%" }}
                        animate={{ width: `${STAGES[stage as keyof typeof STAGES].pct}%` }}
                        transition={{ type: "spring", stiffness: 90, damping: 22 }}
                      />
                    </div>
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.p
                        key={stage}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.2 }}
                        className="mt-2.5 text-[13px] text-ink-2"
                      >
                        {STAGES[stage as keyof typeof STAGES][lang]}
                      </motion.p>
                    </AnimatePresence>
                  </motion.div>
                )}
                {stage === "error" && err && (
                  <motion.p key="err" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="mt-5 rounded-2xl bg-danger-soft px-4 py-3 text-[13px] text-danger" role="alert">
                    {err}
                  </motion.p>
                )}
                {stage === "done" && result && <ResultCard key="done" r={result} />}
              </AnimatePresence>
            </Card>
          </Rise>

          {/* manual / voice entry */}
          <Rise i={2}>
            <Card className={pad}>
              <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">{tx("Enter a day's sales", "आज की बिक्री लिखें")}</h2>
              <p className="mt-0.5 text-[13px] text-ink-3">{tx("Quick entry when you don't have a statement", "स्टेटमेंट न हो तो यहाँ लिखें")}</p>
              <div className="mt-4 grid grid-cols-2 rounded-full bg-surface-2 p-1 text-[13px] font-medium" role="group" aria-label={tx("Day", "दिन")}>
                {(["today", "yesterday"] as const).map((d) => (
                  <button
                    key={d}
                    onClick={() => setEntryDay(d)}
                    aria-pressed={entryDay === d}
                    className={cn("relative z-10 h-8 rounded-full transition-colors", entryDay === d ? "text-ink" : "text-ink-3 hover:text-ink-2")}
                  >
                    {entryDay === d && (
                      <motion.span
                        layoutId="sales-day"
                        className="absolute inset-0 -z-10 rounded-full bg-surface shadow-[var(--shadow-soft)]"
                        transition={{ type: "spring", stiffness: 500, damping: 36 }}
                      />
                    )}
                    {d === "today" ? tx("Today", "आज") : tx("Yesterday", "कल")}
                  </button>
                ))}
              </div>
              <div className="mt-3 flex gap-2">
                <label className="flex h-12 flex-1 items-center gap-2 rounded-2xl bg-surface-2 px-4 transition-shadow focus-within:shadow-[inset_0_0_0_1.5px_var(--brand)]">
                  <span className="text-[16px] font-medium text-ink-3">₹</span>
                  <input
                    inputMode="decimal"
                    value={entry}
                    onChange={(e) => setEntry(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && saveEntry()}
                    placeholder="4,200"
                    aria-label={tx("Sales amount", "बिक्री की रकम")}
                    className="tabular h-full min-w-0 flex-1 bg-transparent text-[17px] font-medium tracking-[-0.01em] text-ink outline-none placeholder:text-ink-3"
                  />
                </label>
                <Button size="lg" loading={saving} disabled={!entry} onClick={saveEntry}>
                  {tx("Save", "लिखें")}
                </Button>
              </div>
              <Link href="/m/talk" className="group mt-4 flex items-center gap-2.5 rounded-2xl bg-surface-2 px-3.5 py-3 text-[13px] text-ink-2 transition-colors hover:bg-surface-3">
                <Mic className="size-4 shrink-0 text-brand-ink" aria-hidden />
                <span className="min-w-0 flex-1">{tx("Or tell Saathi: “I sold 4,200 today”", "या साथी से बोलिए: “आज 4200 की बिक्री हुई”")}</span>
                <ChevronRight className="size-4 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </Card>
          </Rise>
        </Row>

        <Row desktop={desktop}>
          {/* last upload */}
          {s?.last_upload && stage !== "done" && (
            <Rise i={3}>
              <LastUpload u={s.last_upload} />
            </Rise>
          )}

          <Rise i={4}>
            <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.985 }} transition={SPRING}>
              <Link href="/m/bill" className="group block">
                <Card className="flex items-center gap-3.5 p-4 transition-shadow group-hover:shadow-[var(--shadow-lift)]">
                  <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-surface-2 text-ink-2">
                    <ReceiptText className="size-5" strokeWidth={1.9} aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14.5px] font-semibold tracking-[-0.01em] text-ink">{tx("Scan a bill", "बिल स्कैन करें")}</p>
                    <p className="truncate text-[12.5px] text-ink-3">{tx("Updates your stock and what your shop sells", "स्टॉक और आपकी दुकान का सामान अपने-आप अपडेट")}</p>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </Card>
              </Link>
            </motion.div>
          </Rise>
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

function Stat({ label, value, money }: { label: string; value: number; money?: boolean }) {
  return (
    <div className="min-w-0 px-3 py-3.5 text-center">
      <NumberTicker value={value} format={money ? (n) => inr(n) : undefined} className="block truncate text-[17px] font-semibold tracking-[-0.025em] text-ink" />
      <p className="mt-0.5 truncate text-[11.5px] text-ink-3">{label}</p>
    </div>
  );
}

function ResultCard({ r }: { r: UploadResult }) {
  const { lang, tx } = useLang();
  const hi = lang === "hi";
  const u = r.upload;
  const skipped = Object.values(u.summary.skipped ?? {}).reduce((a, b) => a + b, 0);
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={SPRING} className="mt-5 rounded-[20px] bg-ok-soft p-4" aria-live="polite">
      <p className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.01em] text-ok">
        <CheckCircle2 className="size-5" aria-hidden /> {tx("Statement read", "स्टेटमेंट पढ़ लिया")}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 text-[13px]">
        <KV k={tx("Successful payments", "सफल भुगतान")} v={u.rows_used.toLocaleString("en-IN")} />
        <KV k={tx("Days", "दिन")} v={`${u.days} · ${u.period_start ? fmtDay(u.period_start) : ""}–${u.period_end ? fmtDay(u.period_end) : ""}`} />
        <KV k={tx("Total sales", "कुल बिक्री")} v={inr(u.total_paise)} />
        <KV k={tx("Daily average", "रोज़ का औसत")} v={inr(r.avg_daily_paise)} />
      </div>
      {skipped > 0 && (
        <p className="mt-2.5 text-[12px] text-ink-3">
          {tx(`${skipped} lines skipped (failed / pending / refunded)`, `${skipped} लाइनें छोड़ीं (असफल / पेंडिंग / रिफ़ंड)`)}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <BasisChip basis={r.basis} lang={lang} />
        <Link href="/m" className="group inline-flex items-center gap-0.5 text-[13px] font-semibold text-brand-ink">
          {tx("See your new forecast", "नया अनुमान देखें")}
          <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      </div>
      {r.forecasts[0]?.explanation_hi && (
        <p className="mt-2.5 text-[13px] leading-relaxed text-ink-2">{stripEmoji(hi ? r.forecasts[0].explanation_hi : r.forecasts[0].explanation_en)}</p>
      )}
    </motion.div>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-surface/75 px-3 py-2.5">
      <p className="text-[11.5px] text-ink-3">{k}</p>
      <p className="tabular mt-0.5 truncate text-[14px] font-semibold tracking-[-0.01em] text-ink">{v}</p>
    </div>
  );
}

function LastUpload({ u }: { u: SalesUpload }) {
  const { tx } = useLang();
  return (
    <Card className="flex items-center gap-3.5 p-4">
      <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-surface-2 text-ink-2">
        <CalendarDays className="size-5" strokeWidth={1.9} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] text-ink-3">
          {tx("Last upload", "पिछला अपलोड")}
          {u.source.startsWith("sample") ? tx(" · sample", " · सैंपल") : ""}
        </p>
        <p className="tabular truncate text-[14.5px] font-semibold tracking-[-0.01em] text-ink">
          {u.days} {tx("days", "दिन")} · {inr(u.total_paise)}
        </p>
        <p className="tabular truncate text-[12px] text-ink-3">
          {u.period_start && fmtDay(u.period_start)} – {u.period_end && fmtDay(u.period_end)} · {u.rows_used.toLocaleString("en-IN")} {tx("payments", "भुगतान")}
        </p>
      </div>
    </Card>
  );
}
