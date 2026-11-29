"use client";

import { AnimatePresence, motion } from "motion/react";
import { Ban, ChevronLeft, Clock, MessageCircle, PackageMinus, PhoneOutgoing, ShieldCheck, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Sheet";
import { toast } from "@/components/ui/Toaster";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { invalidate } from "@/lib/query";
import { useLang } from "@/lib/i18n";
import { ProductGlyph, stripEmoji } from "@/lib/icons";
import { spring } from "@/components/ui/motion";
import type { Call, IssueKind, IssueReportResponse, Pool } from "@/lib/types";
import { AnswerTally, CallDetail, IssueCallList, SkippedList, useIssueCalls } from "./IssueCalls";
import { isActive, ISSUE_KIND } from "./meta";

const KINDS: { k: IssueKind; icon: LucideIcon }[] = [
  { k: "delayed", icon: Clock },
  { k: "short_stock", icon: PackageMinus },
  { k: "cannot_deliver", icon: Ban },
  { k: "other", icon: MessageCircle },
];
const ETAS: [string, string][] = [
  ["Today, 6 PM", "आज, शाम 6 बजे"],
  ["Tomorrow, 11 AM", "कल, सुबह 11 बजे"],
  ["In 2 days", "2 दिन में"],
];
const ISSUE_SUB_HI: Record<IssueKind, string> = {
  delayed: "Delivery देर से होगी",
  short_stock: "पूरा माल नहीं भेज पाएँगे",
  cannot_deliver: "यह order deliver नहीं होगा",
  other: "कुछ और जो दुकानों को पता होना चाहिए",
};

export function ReportIssueModal({ pool, onClose, onReported }: { pool: Pool | null; onClose: () => void; onReported?: (r: IssueReportResponse) => void }) {
  const { tx } = useLang();
  return (
    <Modal open={!!pool} onClose={onClose} label={tx("Report an issue", "समस्या बताएँ")} className="max-w-[560px]">
      {pool && <Body key={pool.id} pool={pool} onClose={onClose} onReported={onReported} />}
    </Modal>
  );
}

function Body({ pool, onClose, onReported }: { pool: Pool; onClose: () => void; onReported?: (r: IssueReportResponse) => void }) {
  const [kind, setKind] = useState<IssueKind>("delayed");
  const [note, setNote] = useState("");
  const [eta, setEta] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<IssueReportResponse | null>(null);
  const { lang, tx } = useLang();
  const hi = lang === "hi";

  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.reportIssue({ pool_id: pool.id, kind, note: note.trim(), eta: kind === "cannot_deliver" ? undefined : eta.trim() || undefined });
      setResult(r);
      onReported?.(r);
      void invalidate("d:issues");
      void invalidate("ops:calls");
    } catch (e) {
      toast(tx("Couldn't report the issue", "समस्या दर्ज नहीं हुई"), { tone: "error", body: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence mode="wait" initial={false}>
      {!result ? (
        <motion.div key="form" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={spring}>
          <div className="flex items-center gap-3 pr-8">
            <ProductGlyph category={pool.sku.category} className="size-12" />
            <div className="min-w-0">
              <p className="title-tight text-[19px] text-ink">{tx("Report an issue", "समस्या बताएँ")}</p>
              <p className="truncate text-[13px] text-ink-3">
                {stripEmoji(pool.sku.name)} · <span className="tabular">{pool.target_cases}</span> {tx("cases", "पेटी")} · <span className="tabular">{pool.member_count}</span> {tx("shops", "दुकानें")}
              </p>
            </div>
          </div>

          <fieldset className="mt-5">
            <legend className="eyebrow mb-2">{tx("What's wrong?", "क्या समस्या है?")}</legend>
            <div className="grid grid-cols-2 gap-2">
              {KINDS.map(({ k, icon: Icon }) => {
                const on = kind === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKind(k)}
                    aria-pressed={on}
                    className={cn("press relative flex items-start gap-3 rounded-[16px] p-3.5 text-left transition-colors", on ? "text-ink" : "bg-surface-2/60 text-ink-2 hover:bg-surface-2")}
                  >
                    {on && <motion.span layoutId="kind-pill" className="absolute inset-0 rounded-[16px] bg-brand-soft ring-1 ring-brand/40" transition={{ type: "spring", stiffness: 520, damping: 40 }} />}
                    <Icon className={cn("relative mt-0.5 size-4 shrink-0", on ? "text-brand-ink" : "text-ink-3")} />
                    <span className="relative min-w-0">
                      <span className="block text-[14px] font-semibold">{hi ? ISSUE_KIND[k].hi : ISSUE_KIND[k].en}</span>
                      <span className="block text-[12px] text-ink-3">{hi ? ISSUE_SUB_HI[k] : ISSUE_KIND[k].sub}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <label className="mt-4 block">
            <span className="eyebrow mb-1.5 block">{tx("Note for the shops", "दुकानों के लिए note")}</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder={tx("e.g. Truck stuck at the Bhiwandi toll; new slot tomorrow morning", "जैसे: Truck भिवंडी toll पर अटका है; कल सुबह नया समय")}
              className="w-full resize-none rounded-2xl bg-surface-2 px-4 py-3 text-[14px] text-ink outline-none hairline placeholder:text-ink-3 focus-visible:ring-2 focus-visible:ring-brand"
            />
          </label>

          <AnimatePresence initial={false}>
            {kind !== "cannot_deliver" && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <label className="mt-4 block">
                  <span className="eyebrow mb-1.5 block">{tx("New delivery time", "Delivery का नया समय")}</span>
                  <input
                    value={eta}
                    onChange={(e) => setEta(e.target.value)}
                    maxLength={80}
                    placeholder={tx("e.g. Tomorrow, 11 AM", "जैसे: कल, सुबह 11 बजे")}
                    className="h-11 w-full rounded-full bg-surface-2 px-4 text-[14px] text-ink outline-none hairline placeholder:text-ink-3 focus-visible:ring-2 focus-visible:ring-brand"
                  />
                </label>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ETAS.map((pair) => {
                    const e = hi ? pair[1] : pair[0];
                    return (
                      <button
                        key={pair[0]}
                        type="button"
                        onClick={() => setEta(e)}
                        className={cn("press h-7 rounded-full px-3 text-[12px] font-medium transition-colors", eta === e ? "bg-navy text-white dark:bg-brand dark:text-[#00142e]" : "bg-surface-2 text-ink-2 hover:text-ink")}
                      >
                        {e}
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <p className="mt-5 flex items-start gap-2 rounded-2xl bg-surface-2/60 p-3 text-[12.5px] leading-relaxed text-ink-2">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ok" />
            {tx(
              "Mohalla Saathi (AI) phones every shop in this order that agreed to calls, explains what happened and asks: wait or refund. It says it's an AI and never asks for an OTP. Money stays in escrow.",
              "Mohalla साथी (AI) इस order की हर उस दुकान को कॉल करता है जिसने कॉल की अनुमति दी है, बताता है क्या हुआ और पूछता है: इंतज़ार या refund। वह बताता है कि वह AI है और कभी OTP नहीं माँगता। पैसा escrow में रहता है।",
            )}
          </p>

          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              {tx("Cancel", "रद्द करें")}
            </Button>
            <Button variant="primary" loading={busy} onClick={() => void submit()}>
              {!busy && <PhoneOutgoing className="size-4" />} {tx("Report and call shops", "बताएँ और दुकानों को कॉल करें")}
            </Button>
          </div>
        </motion.div>
      ) : (
        <motion.div key="result" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
          <IssueResult result={result} onClose={onClose} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function IssueResult({ result, onClose }: { result: IssueReportResponse; onClose?: () => void }) {
  const calls = useIssueCalls(result.issue.id, result.calls);
  const [open, setOpen] = useState<Call | null>(null);
  const { tx } = useLang();
  const n = result.calls.length;
  if (open)
    return (
      <div>
        <button onClick={() => setOpen(null)} className="-ml-1 mb-3 inline-flex items-center gap-1 rounded-full px-2 py-1 text-[13px] font-medium text-ink-2 transition hover:bg-surface-2 hover:text-ink">
          <ChevronLeft className="size-4" /> {tx("All calls", "सभी कॉल")}
        </button>
        <CallDetail seed={open} />
      </div>
    );
  return (
    <div>
      <div className="flex items-center gap-3.5 pr-8">
        <span className="relative grid size-12 place-items-center rounded-full bg-brand text-white">
          {n > 0 && <span className="absolute inset-0 animate-pulse-ring rounded-full bg-brand/25" />}
          <PhoneOutgoing className="relative size-5" />
        </span>
        <div>
          <p className="title-tight text-[19px] text-ink">
            {n === 0
              ? tx("No shops to call", "कॉल के लिए कोई दुकान नहीं")
              : (calls.data ?? []).some(isActive)
                ? tx(`Calling ${n} ${n === 1 ? "shop" : "shops"}…`, `${n} दुकानों को कॉल हो रहा है…`)
                : tx(`Called ${n} ${n === 1 ? "shop" : "shops"}`, `${n} दुकानों को कॉल हुआ`)}
          </p>
          <p className="text-[13px] text-ink-3">
            {n > 0
              ? tx("Mohalla Saathi phones each shop in turn. Answers appear here live.", "Mohalla साथी एक-एक करके हर दुकान को कॉल करता है। जवाब यहाँ लाइव दिखते हैं।")
              : tx("None of the shops in this order agreed to calls yet.", "इस order की किसी दुकान ने अभी कॉल की अनुमति नहीं दी है।")}
          </p>
        </div>
      </div>
      <AnswerTally calls={calls.data ?? []} className="mt-4" />
      <div className="mt-3 max-h-[300px] overflow-y-auto">
        <IssueCallList calls={calls.data} onOpen={setOpen} />
      </div>
      <div className="mt-3">
        <SkippedList skipped={result.skipped} />
      </div>
      {onClose && (
        <div className="mt-5 flex justify-end">
          <Button variant="secondary" onClick={onClose}>
            {tx("Done", "हो गया")}
          </Button>
        </div>
      )}
    </div>
  );
}
