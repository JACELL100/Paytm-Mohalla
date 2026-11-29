"use client";

import { AnimatePresence, motion } from "motion/react";
import { Check, Copy, ExternalLink, Loader2, X } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/format";
import { STATUS_LABEL, shortVoucher, txBusy, type Voucher, type VoucherStatus } from "@/lib/delivery";
import { useQuery } from "@/lib/query";
import { deliveryApi } from "@/lib/delivery";
import type { Lang, TxRef } from "@/lib/types";

const TONE = {
  brand: "bg-brand-soft text-brand-ink",
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger",
  neutral: "bg-surface-2 text-ink-2",
};

export function StatusPill({ status, lang = "en", className }: { status: VoucherStatus; lang?: Lang; className?: string }) {
  const s = STATUS_LABEL[status];
  const live = status === "issuing" || status === "issued";
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium", TONE[s.tone], lang === "hi" && "lang-hi", className)}>
      {live && (
        <span className="relative flex size-1.5">
          <span className="absolute inset-0 animate-ping rounded-full bg-current opacity-60" />
          <span className="relative size-1.5 rounded-full bg-current" />
        </span>
      )}
      {s[lang]}
    </span>
  );
}

const TXL = {
  pending: { hi: "Sepolia पर भेजा जा रहा है…", en: "Submitting to Sepolia…" },
  sent: { hi: "Block का इंतज़ार…", en: "Waiting for a block…" },
  confirmed: { hi: "Sepolia पर पक्का", en: "Confirmed on Sepolia" },
  simulated: { hi: "दर्ज (simulated)", en: "Recorded (simulated)" },
  failed: { hi: "Chain पर अटका — फिर कोशिश होगी", en: "Chain write failed — retrying" },
};

/** One on-chain step: label, live status, short hash and an explorer link. No polling of its own. */
export function TxRow({ label, tx, lang = "en", className, dark }: { label: React.ReactNode; tx: TxRef | null | undefined; lang?: Lang; className?: string; dark?: boolean }) {
  if (!tx) return null;
  const busy = txBusy(tx);
  const ok = tx.status === "confirmed" || tx.status === "simulated";
  return (
    <div className={cn("flex items-center gap-3 rounded-2xl px-3.5 py-3 transition-colors duration-500", busy ? "bg-brand-soft" : ok ? "bg-ok-soft" : "bg-danger-soft", className)}>
      <span className="relative grid size-8 shrink-0 place-items-center">
        <AnimatePresence mode="popLayout" initial={false}>
          {busy ? (
            <motion.span key="b" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} className="grid size-8 place-items-center rounded-full bg-brand/15 text-brand-ink">
              <Loader2 className="size-4 animate-spin" />
            </motion.span>
          ) : ok ? (
            <motion.span key="ok" initial={{ scale: 0.4, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 500, damping: 18 }} className="grid size-8 place-items-center rounded-full bg-ok text-white">
              <Check className="size-4" strokeWidth={3} />
            </motion.span>
          ) : (
            <motion.span key="x" initial={{ scale: 0.6 }} animate={{ scale: 1 }} className="grid size-8 place-items-center rounded-full bg-danger text-white">
              <X className="size-4" />
            </motion.span>
          )}
        </AnimatePresence>
        {busy && <span className="absolute inset-0 animate-pulse-ring rounded-full border border-brand/50" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[12px] font-medium", dark ? "text-white/60" : "text-ink-3")}>{label}</span>
        <span className={cn("block text-[13.5px] font-medium leading-tight", ok ? "text-ok" : busy ? "text-brand-ink" : "text-danger", lang === "hi" && "lang-hi")}>{TXL[tx.status][lang]}</span>
        <span className={cn("mt-0.5 block truncate font-mono text-[11px]", dark ? "text-white/50" : "text-ink-3")}>{tx.tx_hash ? shortVoucher(tx.tx_hash, 6) : "…"}</span>
      </span>
      {tx.explorer_url && (
        <a href={tx.explorer_url} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface px-2.5 py-1.5 text-[12px] font-medium text-ink hairline transition hover:bg-surface-2">
          Etherscan <ExternalLink className="size-3" />
        </a>
      )}
    </div>
  );
}

export function CopyHash({ value, className, label = "Copy" }: { value: string; className?: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        } catch {
          /* clipboard blocked */
        }
      }}
      aria-label={`${label} ${value}`}
      className={cn("inline-flex size-7 shrink-0 items-center justify-center rounded-full text-ink-3 transition hover:bg-surface-2 hover:text-ink", className)}
    >
      {done ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5" />}
    </button>
  );
}

/** Animated "verified" check with soft rings. */
export function VerifiedCheck({ size = 88, tone = "ok" }: { size?: number; tone?: "ok" | "danger" | "warn" }) {
  const bg = tone === "ok" ? "bg-ok" : tone === "warn" ? "bg-warn" : "bg-danger";
  const soft = tone === "ok" ? "bg-ok/15" : tone === "warn" ? "bg-warn/15" : "bg-danger/15";
  return (
    <div className="relative grid place-items-center" style={{ width: size * 1.5, height: size * 1.5 }}>
      <motion.span className={cn("absolute inset-0 rounded-full", soft)} initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: [0.4, 1.12, 1], opacity: 1 }} transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }} />
      <motion.span
        className={cn("relative grid place-items-center rounded-full text-white shadow-[0_16px_40px_-12px_currentColor]", bg)}
        style={{ width: size, height: size }}
        initial={{ scale: 0, rotate: -40 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ delay: 0.12, type: "spring", stiffness: 420, damping: 16 }}
      >
        <svg viewBox="0 0 24 24" style={{ width: size * 0.48, height: size * 0.48 }} fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
          {tone === "ok" ? (
            <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.32, duration: 0.45 }} />
          ) : tone === "warn" ? (
            <motion.path d="M12 7v6M12 17h.01" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.32, duration: 0.4 }} />
          ) : (
            <motion.path d="M7 7l10 10M17 7L7 17" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.32, duration: 0.4 }} />
          )}
        </svg>
      </motion.span>
    </div>
  );
}

/** Polls a voucher while anything about it is still moving on-chain. */
/** Polls the public verify endpoint: fast while txs are in flight, slow once the voucher is settled
 * (each backend verify does a live Sepolia read, so don't hammer it from every judge's phone). */
export function useVoucherPoll(hash: string | null) {
  const [settled, setSettled] = useState(false);
  const q = useQuery<Voucher>(hash ? `voucher:public:${hash}` : null, () => deliveryApi.verify(hash!), { interval: settled ? 20000 : 2000, staleMs: 0 });
  const v = q.data;
  const done = !!v && v.status !== "issuing" && v.status !== "issued" && !txBusy(v.issue_tx) && !txBusy(v.decision_tx) && !txBusy(v.release_tx);
  if (done !== settled) setSettled(done);
  return q;
}
