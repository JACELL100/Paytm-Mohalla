"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { ExternalLink, Minus, PackageCheck, PackageMinus, PackageX, Plus, ShieldCheck, Truck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { NumberTicker } from "@/components/ui/primitives";
import { TrustRing } from "@/components/merchant/bits";
import { errorMessage } from "@/lib/api";
import { PROBLEM_TEXT, deliveryApi, problemOf, shortVoucher, type Decided, type DecisionKind, type VerifyProblem, type Voucher } from "@/lib/delivery";
import { cn, inr } from "@/lib/format";
import { invalidate } from "@/lib/query";
import type { Lang } from "@/lib/types";
import { TxRow, VerifiedCheck, useVoucherPoll } from "./bits";

const L = {
  checking: { hi: "Sepolia पर जाँच रहे हैं…", en: "Checking on Sepolia…" },
  verified: { hi: "✓ Sepolia पर सत्यापित", en: "✓ Verified on Sepolia" },
  verified_sub: { hi: "यह QR असली है और आपकी दुकान के नाम पर है।", en: "This QR is genuine and addressed to your shop." },
  recording: { hi: "QR अभी Sepolia पर पक्का हो रहा है — आप फ़ैसला दर्ज कर सकते हैं।", en: "The QR is still being confirmed on Sepolia — you can record your decision." },
  from: { hi: "भेजने वाले", en: "From" },
  cases: { hi: "case", en: "cases" },
  escrow: { hi: "Escrow में", en: "In escrow" },
  issue_tx: { hi: "QR जारी हुआ (Sepolia)", en: "QR issued (Sepolia)" },
  what: { hi: "माल कैसा मिला?", en: "How was the delivery?" },
  full: { hi: "पूरा माल मिला", en: "Received everything" },
  full_sub: { hi: "Distributor को पैसा तुरंत मिलेगा", en: "The distributor is paid instantly" },
  part: { hi: "कुछ कम मिला", en: "Some cases missing" },
  part_sub: { hi: "पैसा escrow में रुका रहेगा", en: "Money stays in escrow" },
  none: { hi: "माल नहीं मिला", en: "Nothing arrived" },
  none_sub: { hi: "आपका पैसा सुरक्षित रहेगा", en: "Your money stays safe" },
  how_many: { hi: "कितने case मिले?", en: "How many cases arrived?" },
  note: { hi: "कुछ कहना है? (ज़रूरी नहीं)", en: "Add a note (optional)" },
  note_ph: { hi: "जैसे: 2 case फटे हुए थे", en: "e.g. 2 cases were damaged" },
  onchain: { hi: "आपका फ़ैसला आपकी दुकान के नाम से Sepolia blockchain पर दर्ज होगा। इसे बाद में बदला नहीं जा सकता।", en: "Your decision will be recorded on the Sepolia blockchain under your shop’s name. It can’t be changed later." },
  confirm: { hi: "पक्का करें", en: "Confirm" },
  back: { hi: "वापस", en: "Back" },
  scan_again: { hi: "फिर से स्कैन करें", en: "Scan again" },
  done: { hi: "हो गया", en: "Done" },
  rec_full: { hi: "डिलीवरी पक्की!", en: "Delivery confirmed!" },
  rec_part: { hi: "कम माल दर्ज हुआ", en: "Short delivery recorded" },
  rec_none: { hi: "“माल नहीं मिला” दर्ज हुआ", en: "“Not received” recorded" },
  paid: { hi: "Distributor को भुगतान", en: "Paid to distributor" },
  held: { hi: "आपका पैसा escrow में सुरक्षित है। Paytm टीम distributor से बात करेगी।", en: "Your money is safe in escrow. The Paytm team will follow up with the distributor." },
  decision_tx: { hi: "आपका फ़ैसला (Sepolia)", en: "Your decision (Sepolia)" },
  release_tx: { hi: "Escrow से भुगतान", en: "Escrow release" },
  trust_up: { hi: "Trust Score बढ़ा", en: "Trust Score up" },
  proof: { hi: "सबूत देखें", en: "View public proof" },
};

function Problem({ p, detail, lang, onAgain }: { p: VerifyProblem; detail?: string; lang: Lang; onAgain: () => void }) {
  const t = PROBLEM_TEXT[p];
  return (
    <motion.div key="problem" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-col items-center rounded-[28px] bg-surface px-5 pb-6 pt-4 text-center hairline shadow-[var(--shadow-soft)]">
      <VerifiedCheck tone={p === "expired" || p === "used" ? "warn" : "danger"} size={76} />
      <h2 className={cn("mt-2 text-[22px] font-semibold tracking-[-0.02em] text-ink", lang === "hi" && "lang-hi")}>{lang === "hi" ? t.hi : t.en}</h2>
      <p className={cn("mt-1.5 max-w-xs text-[14px] text-ink-2", lang === "hi" && "lang-hi")}>{lang === "hi" ? t.sub_hi : t.sub_en}</p>
      {detail && p === "other" && <p className="mt-2 text-[12.5px] text-ink-3">{detail}</p>}
      <Button variant="primary" size="lg" className="mt-5 w-full" onClick={onAgain}>
        <span className={lang === "hi" ? "lang-hi" : undefined}>{L.scan_again[lang]}</span>
      </Button>
    </motion.div>
  );
}

function VerifiedCard({ v, lang }: { v: Voucher; lang: Lang }) {
  const recording = v.status === "issuing";
  const hi = lang === "hi" ? "lang-hi" : undefined;
  return (
    <div className="rounded-[28px] bg-surface px-5 pb-5 pt-3 hairline shadow-[var(--shadow-soft)]">
      <div className="flex flex-col items-center text-center">
        <VerifiedCheck size={72} />
        <p className={cn("mt-1 text-[21px] font-semibold tracking-[-0.02em] text-ok", hi)}>{L.verified[lang]}</p>
        <p className={cn("mt-0.5 text-[13.5px] text-ink-2", hi)}>{recording ? L.recording[lang] : L.verified_sub[lang]}</p>
      </div>
      <div className="mt-4 flex items-center gap-3 rounded-2xl bg-surface-2 p-3.5">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-surface text-[26px] hairline">{v.pool.sku.emoji}</span>
        <div className="min-w-0 flex-1">
          <p className={cn("truncate text-[16px] font-semibold text-ink", lang === "hi" && v.pool.sku.name_hi && "lang-hi")}>{lang === "hi" ? v.pool.sku.name_hi ?? v.pool.sku.name : v.pool.sku.name}</p>
          <p className="flex items-center gap-1 truncate text-[12.5px] text-ink-3">
            <Truck className="size-3.5 shrink-0" /> <span className={hi}>{L.from[lang]}</span> {v.distributor.name}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[26px] font-semibold leading-none tracking-[-0.03em] text-ink tabular">{v.cases}</p>
          <p className={cn("mt-1 text-[11.5px] text-ink-3", hi)}>{L.cases[lang]}</p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between px-1 text-[13px]">
        <span className={cn("text-ink-3", hi)}>{L.escrow[lang]}</span>
        <span className="font-medium text-ink tabular">{inr(v.amount_paise)}</span>
      </div>
      <div className="mt-1 flex items-center justify-between px-1 text-[12.5px]">
        <span className="text-ink-3">Voucher</span>
        <span className="font-mono text-ink-2">{shortVoucher(v.voucher_hash, 6)}</span>
      </div>
      <TxRow className="mt-3" label={<span className={hi}>{L.issue_tx[lang]}</span>} tx={v.issue_tx} lang={lang} />
    </div>
  );
}

function Choice({ on, onClick, icon: Icon, title, sub, tone, lang }: { on: boolean; onClick: () => void; icon: typeof PackageCheck; title: string; sub: string; tone: "ok" | "warn" | "danger"; lang: Lang }) {
  const ring = tone === "ok" ? "ring-ok bg-ok-soft" : tone === "warn" ? "ring-warn bg-warn-soft" : "ring-danger bg-danger-soft";
  const ic = tone === "ok" ? "text-ok" : tone === "warn" ? "text-warn" : "text-danger";
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      aria-pressed={on}
      className={cn("flex w-full items-center gap-3 rounded-[22px] p-3.5 text-left transition", on ? `ring-2 ${ring}` : "bg-surface hairline hover:bg-surface-2/60")}
    >
      <span className={cn("grid size-11 shrink-0 place-items-center rounded-2xl bg-surface hairline", ic)}>
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block text-[16px] font-semibold text-ink", lang === "hi" && "lang-hi")}>{title}</span>
        <span className={cn("block text-[12.5px] text-ink-3", lang === "hi" && "lang-hi")}>{sub}</span>
      </span>
      <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border-2", on ? `border-current ${ic}` : "border-line-strong")}>{on && <span className="size-2.5 rounded-full bg-current" />}</span>
    </motion.button>
  );
}

function Receipt({ r, lang, onAgain }: { r: Decided; lang: Lang; onAgain: () => void }) {
  const polled = useVoucherPoll(r.voucher.voucher_hash).data;
  const v: Voucher = polled
    ? { ...r.voucher, decision_tx: polled.decision_tx ?? r.voucher.decision_tx, release_tx: polled.release_tx ?? r.voucher.release_tx, issue_tx: polled.issue_tx ?? r.voucher.issue_tx }
    : r.voucher;
  const kind = v.decision?.decision ?? "received";
  const hi = lang === "hi" ? "lang-hi" : undefined;
  return (
    <motion.div key="receipt" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-col items-center text-center">
      <VerifiedCheck tone={kind === "received" ? "ok" : "warn"} />
      <h2 className={cn("mt-2 text-[26px] font-semibold tracking-[-0.03em] text-ink", hi)}>{kind === "received" ? L.rec_full[lang] : kind === "partial" ? L.rec_part[lang] : L.rec_none[lang]}</h2>
      <p className="mt-1 text-[14px] text-ink-2">
        {v.pool.sku.emoji} {v.pool.sku.name} · {v.decision?.cases_received ?? v.cases}/{v.cases} {L.cases[lang]}
      </p>

      <div className="mt-5 w-full space-y-2.5 rounded-[26px] bg-surface p-5 text-left hairline shadow-[var(--shadow-soft)]">
        {kind === "received" && r.payout_paise != null ? (
          <div className="pb-2">
            <p className={cn("text-[12.5px] font-medium text-ink-3", hi)}>{L.paid[lang]}</p>
            <p className="mt-1 text-[32px] font-semibold leading-none tracking-[-0.04em] text-ink">
              <NumberTicker value={r.payout_paise} from={0} format={(x) => inr(x)} />
            </p>
            {r.fee_paise != null && <p className="mt-1.5 text-[12.5px] text-ink-3">Paytm fee {inr(r.fee_paise, { paise: true })}</p>}
          </div>
        ) : (
          <p className={cn("rounded-2xl bg-ok-soft px-3.5 py-3 text-[13.5px] text-ink-2", hi)}>{L.held[lang]}</p>
        )}
        <TxRow label={<span className={hi}>{L.decision_tx[lang]}</span>} tx={v.decision_tx} lang={lang} />
        <TxRow label={<span className={hi}>{L.release_tx[lang]}</span>} tx={v.release_tx} lang={lang} />
        {r.attestation_url && (
          <a href={r.attestation_url} target="_blank" rel="noreferrer" className="flex items-center justify-between rounded-2xl bg-surface-2 px-3.5 py-3 text-[14px] font-medium text-ink transition hover:bg-surface-3">
            <span className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-ok" /> EAS attestation
            </span>
            <ExternalLink className="size-4 text-ink-3" />
          </a>
        )}
        <Link href={`/v/${v.voucher_hash}`} target="_blank" className="flex items-center justify-between rounded-2xl bg-surface-2 px-3.5 py-3 text-[14px] font-medium text-ink transition hover:bg-surface-3">
          <span className={cn("flex items-center gap-2", hi)}>
            <ShieldCheck className="size-4 text-brand-ink" /> {L.proof[lang]}
          </span>
          <ExternalLink className="size-4 text-ink-3" />
        </Link>
      </div>

      {r.trust && r.trust.delta > 0 && (
        <Link href="/m/trust" className="mt-3 flex w-full items-center gap-4 rounded-[26px] bg-[linear-gradient(135deg,#eafff3,#f4fbff)] p-4 text-left hairline dark:bg-surface">
          <TrustRing score={r.trust.score} from={r.trust.score - r.trust.delta} size={64} stroke={6}>
            <span className="tabular text-[15px] font-semibold text-ink">
              <NumberTicker value={r.trust.score} from={r.trust.score - r.trust.delta} duration={1.6} />
            </span>
          </TrustRing>
          <div className="flex-1">
            <p className={cn("text-[13px] font-medium text-ink-3", hi)}>{L.trust_up[lang]}</p>
            <p className="text-[24px] font-semibold tracking-[-0.03em] text-ok">+{r.trust.delta}</p>
          </div>
        </Link>
      )}

      <div className="mt-5 grid w-full grid-cols-2 gap-2.5">
        <Button variant="secondary" size="lg" onClick={onAgain}>
          <span className={hi}>{L.scan_again[lang]}</span>
        </Button>
        <Link href="/m" className="inline-flex h-12 items-center justify-center rounded-2xl bg-navy text-[15px] font-medium text-white">
          <span className={hi}>{L.done[lang]}</span>
        </Link>
      </div>
    </motion.div>
  );
}

/** Scanned payload → on-chain verification → decision → receipt. */
export function VoucherDecisionFlow({ qr, lang, onReset, myMerchantId }: { qr: string; lang: Lang; onReset: () => void; myMerchantId?: string | null }) {
  const [state, setState] = useState<{ qr: string; v?: Voucher; problem?: VerifyProblem; detail?: string } | null>(null);
  const [kind, setKind] = useState<DecisionKind | null>(null);
  const [got, setGot] = useState(1);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<Decided | null>(null);
  const hi = lang === "hi" ? "lang-hi" : undefined;

  useEffect(() => {
    let alive = true;
    deliveryApi
      .scan(qr)
      .then(({ voucher }) => {
        if (!alive) return;
        const p = problemOf(null, voucher, myMerchantId);
        setState(p ? { qr, problem: p } : { qr, v: voucher });
        if ("vibrate" in navigator) navigator.vibrate?.([20, 40, 20]);
      })
      .catch((e) => alive && setState({ qr, problem: problemOf(e) ?? "other", detail: errorMessage(e) }));
    return () => {
      alive = false;
    };
  }, [qr, myMerchantId]);

  const cur = state?.qr === qr ? state : null;
  const v = cur?.v;

  const submit = async () => {
    if (!v || !kind) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await deliveryApi.decide(qr, { decision: kind, cases_received: kind === "partial" ? got : undefined, note: note.trim() || undefined });
      setDone(r);
      void invalidate("m:");
      void invalidate("pool:");
    } catch (e) {
      const p = problemOf(e);
      if (p && p !== "other" && p !== "network") setState({ qr, problem: p, detail: errorMessage(e) });
      else setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence mode="wait">
      {done ? (
        <Receipt key="receipt" r={done} lang={lang} onAgain={onReset} />
      ) : !cur ? (
        <motion.div key="checking" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center rounded-[28px] bg-surface py-12 hairline">
          <span className="relative grid size-20 place-items-center rounded-full bg-brand-soft">
            <span className="size-9 animate-spin rounded-full border-[3px] border-brand/30 border-t-brand" />
            <span className="absolute inset-0 animate-pulse-ring rounded-full border border-brand/50" />
          </span>
          <p className={cn("mt-4 text-[15px] font-medium text-ink", hi)}>{L.checking[lang]}</p>
        </motion.div>
      ) : cur.problem ? (
        <Problem key="problem" p={cur.problem} detail={cur.detail} lang={lang} onAgain={onReset} />
      ) : v ? (
        <motion.div key="decide" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
          <VerifiedCard v={v} lang={lang} />
          <section>
            <h3 className={cn("mb-2.5 px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3", hi)}>{L.what[lang]}</h3>
            <div className="space-y-2">
              <Choice on={kind === "received"} onClick={() => setKind("received")} icon={PackageCheck} title={L.full[lang]} sub={L.full_sub[lang]} tone="ok" lang={lang} />
              {v.cases > 1 && <Choice on={kind === "partial"} onClick={() => { setKind("partial"); setGot((g) => Math.min(Math.max(1, g), v.cases - 1)); }} icon={PackageMinus} title={L.part[lang]} sub={L.part_sub[lang]} tone="warn" lang={lang} />}
              <Choice on={kind === "not_received"} onClick={() => setKind("not_received")} icon={PackageX} title={L.none[lang]} sub={L.none_sub[lang]} tone="danger" lang={lang} />
            </div>
          </section>
          <AnimatePresence initial={false}>
            {kind === "partial" && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <div className="flex items-center justify-between rounded-[22px] bg-surface p-4 hairline">
                  <span className={cn("text-[14.5px] font-medium text-ink", hi)}>{L.how_many[lang]}</span>
                  <div className="flex items-center gap-3">
                    <Button type="button" variant="secondary" size="icon" aria-label="Fewer cases" onClick={() => setGot((g) => Math.max(1, g - 1))} disabled={got <= 1}>
                      <Minus className="size-4" />
                    </Button>
                    <span className="w-12 text-center text-[22px] font-semibold text-ink tabular">
                      {got}
                      <span className="text-[13px] font-normal text-ink-3">/{v.cases}</span>
                    </span>
                    <Button type="button" variant="secondary" size="icon" aria-label="More cases" onClick={() => setGot((g) => Math.min(v.cases - 1, g + 1))} disabled={got >= v.cases - 1}>
                      <Plus className="size-4" />
                    </Button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          {kind && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
              <label className="block">
                <span className={cn("mb-1.5 block px-1 text-[13px] font-medium text-ink-2", hi)}>{L.note[lang]}</span>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value.slice(0, 280))}
                  rows={2}
                  placeholder={L.note_ph[lang]}
                  className={cn("w-full resize-none rounded-2xl bg-surface p-3 text-[14px] text-ink outline-none hairline focus:shadow-[0_0_0_3px_var(--brand-soft)]", hi)}
                />
              </label>
              <p className={cn("flex items-start gap-2 rounded-2xl bg-brand-soft px-3.5 py-3 text-[13px] text-ink-2", hi)}>
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-ink" /> {L.onchain[lang]}
              </p>
              {err && <p role="alert" className="rounded-2xl bg-danger-soft px-3.5 py-3 text-[13px] text-danger">{err}</p>}
              <div className="grid grid-cols-[auto_1fr] gap-2.5">
                <Button variant="secondary" size="xl" onClick={onReset} disabled={busy}>
                  <span className={hi}>{L.back[lang]}</span>
                </Button>
                <Button variant={kind === "received" ? "success" : "primary"} size="xl" onClick={() => void submit()} loading={busy} data-testid="decision-confirm">
                  <span className={hi}>{L.confirm[lang]}</span>
                </Button>
              </div>
            </motion.div>
          )}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
