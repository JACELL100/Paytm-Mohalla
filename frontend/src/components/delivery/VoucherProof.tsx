"use client";

import { ProductGlyph } from "@/lib/icons";
import { motion } from "motion/react";
import { Check, Clock3, ExternalLink, FileSignature, Loader2, PackageCheck, ShieldAlert, Store, Truck, Wallet, X } from "lucide-react";
import { cn, inr } from "@/lib/format";
import { useDemoNow } from "@/lib/clock";
import { SEPOLIA_ADDR, isDecided, shortVoucher, txBusy, type Voucher } from "@/lib/delivery";
import { CopyHash, StatusPill, TxRow, VerifiedCheck } from "./bits";
import type { TxRef } from "@/lib/types";

const ist = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function leftLabel(ms: number) {
  if (ms <= 0) return "expired";
  const m = Math.floor(ms / 60000);
  if (m >= 60) return `${Math.floor(m / 60)}h ${m % 60}m left`;
  const s = Math.floor((ms % 60000) / 1000);
  return `${m}:${String(s).padStart(2, "0")} left`;
}

/** Hero: verified / recording / problem. */
export function VerifyHero({ v }: { v: Voucher }) {
  const onChain = v.issue_tx && (v.issue_tx.status === "confirmed" || v.issue_tx.status === "simulated");
  const recording = v.status === "issuing" || txBusy(v.issue_tx);
  return (
    <div className="flex flex-col items-center text-center">
      {recording ? (
        <div className="grid size-[132px] place-items-center">
          <span className="relative grid size-[88px] place-items-center rounded-full bg-brand-soft text-brand-ink">
            <Loader2 className="size-9 animate-spin" />
            <span className="absolute inset-0 animate-pulse-ring rounded-full border border-brand/50" />
          </span>
        </div>
      ) : (
        <VerifiedCheck tone={onChain ? (v.status === "not_received" ? "warn" : "ok") : "danger"} />
      )}
      <motion.h1 initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }} className="mt-3 text-[26px] font-semibold tracking-[-0.03em] text-ink sm:text-[30px]">
        {recording ? "Recording on Sepolia…" : onChain ? "Verified on Sepolia" : "Not confirmed on-chain"}
      </motion.h1>
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.35 }} className="lang-hi mt-0.5 text-[15px] font-medium text-ok">
        {recording ? <span className="text-brand-ink">Sepolia पर दर्ज हो रहा है…</span> : onChain ? "✓ Sepolia पर सत्यापित" : <span className="text-danger">Chain पर पक्का नहीं</span>}
      </motion.p>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }} className="mt-3">
        <StatusPill status={v.status} />
      </motion.div>
    </div>
  );
}

export function ProblemHero({ title, sub, titleHi, subHi }: { title: string; sub: string; titleHi?: string; subHi?: string }) {
  return (
    <div className="flex flex-col items-center text-center">
      <VerifiedCheck tone="danger" />
      <h1 className="mt-3 text-[26px] font-semibold tracking-[-0.03em] text-ink">{title}</h1>
      {titleHi && <p className="lang-hi mt-0.5 text-[15px] font-medium text-danger">{titleHi}</p>}
      <p className="mt-2 max-w-sm text-[14px] text-ink-2">{sub}</p>
      {subHi && <p className="lang-hi mt-1 max-w-sm text-[13.5px] text-ink-3">{subHi}</p>}
    </div>
  );
}

/** Item, shop, distributor, cases. */
export function VoucherFacts({ v }: { v: Voucher }) {
  const now = useDemoNow();
  const left = new Date(v.expires_at).getTime() - now;
  const rows: { icon: typeof Store; k: string; val: React.ReactNode }[] = [
    { icon: Store, k: "Shop", val: v.identity?.shop_name || v.merchant.name },
    { icon: Truck, k: "Distributor", val: v.distributor.name },
    { icon: Wallet, k: "In escrow", val: <span className="tabular">{inr(v.amount_paise)}</span> },
    {
      icon: Clock3,
      k: "Valid until",
      val: (
        <span className="tabular">
          {ist(v.expires_at)} IST{v.status === "issued" && now > 0 && <span className="ml-1.5 text-ink-3">· {leftLabel(left)}</span>}
        </span>
      ),
    },
  ];
  return (
    <div className="rounded-[26px] bg-surface p-5 hairline shadow-[var(--shadow-soft)]">
      <div className="flex items-center gap-4">
        <ProductGlyph className="size-16 rounded-[20px]" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[19px] font-semibold tracking-[-0.02em] text-ink">{v.pool.sku.name}</p>
          {v.pool.sku.name_hi && v.pool.sku.name_hi !== v.pool.sku.name && <p className="lang-hi truncate text-[13px] text-ink-3">{v.pool.sku.name_hi}</p>}
        </div>
        <div className="text-right">
          <p className="text-[30px] font-semibold leading-none tracking-[-0.04em] text-ink tabular">{v.cases}</p>
          <p className="mt-1 text-[12px] text-ink-3">{v.cases === 1 ? "case" : "cases"}</p>
        </div>
      </div>
      <dl className="mt-4 divide-y divide-line border-t border-line">
        {rows.map((r) => (
          <div key={r.k} className="flex items-center gap-3 py-2.5 text-[14px]">
            <r.icon className="size-4 shrink-0 text-ink-3" aria-hidden />
            <dt className="w-24 shrink-0 text-ink-3">{r.k}</dt>
            <dd className="min-w-0 flex-1 truncate text-right font-medium text-ink">{r.val}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

type StepState = "done" | "busy" | "wait" | "fail" | "skip";

function Step({ n, title, sub, state, tx, last }: { n: number; title: React.ReactNode; sub?: React.ReactNode; state: StepState; tx?: TxRef | null; last?: boolean }) {
  return (
    <li className="relative flex gap-4 pb-6 last:pb-0">
      {!last && <span className={cn("absolute left-[15px] top-9 bottom-0 w-[2px] rounded-full", state === "done" ? "bg-ok/40" : "bg-line-strong")} aria-hidden />}
      <motion.span
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.1 * n, type: "spring", stiffness: 420, damping: 22 }}
        className={cn(
          "relative z-10 grid size-8 shrink-0 place-items-center rounded-full text-[13px] font-semibold",
          state === "done" && "bg-ok text-white",
          state === "busy" && "bg-brand-soft text-brand-ink",
          state === "wait" && "bg-surface-2 text-ink-3 hairline",
          state === "fail" && "bg-danger text-white",
          state === "skip" && "bg-surface-2 text-ink-3",
        )}
      >
        {state === "done" ? <Check className="size-4" strokeWidth={3} /> : state === "busy" ? <Loader2 className="size-4 animate-spin" /> : state === "fail" ? <X className="size-4" /> : n}
      </motion.span>
      <div className="min-w-0 flex-1 pt-1">
        <p className={cn("text-[15px] font-semibold", state === "wait" || state === "skip" ? "text-ink-3" : "text-ink")}>{title}</p>
        {sub && <div className="mt-0.5 text-[13px] text-ink-2">{sub}</div>}
        {tx && <TxRow className="mt-2.5" label="Transaction" tx={tx} />}
      </div>
    </li>
  );
}

const stateOf = (tx: TxRef | null | undefined): StepState =>
  !tx ? "wait" : txBusy(tx) ? "busy" : tx.status === "failed" ? "fail" : "done";

/** issued → shop's decision → payment released. */
export function VoucherTimeline({ v }: { v: Voucher }) {
  const d = v.decision;
  const decided = isDecided(v.status);
  const decisionTitle = !d
    ? "Shop’s decision"
    : d.decision === "received"
      ? "Shop confirmed: received in full"
      : d.decision === "partial"
        ? `Shop confirmed: ${d.cases_received} of ${v.cases} cases`
        : "Shop reported: not received";
  const decisionSub = d ? (
    <>
      Signed under <span className="font-medium text-ink">{v.identity?.shop_name || v.merchant.name}</span> · {ist(d.at)} IST
      {d.note && <span className="mt-1 block rounded-xl bg-surface-2 px-3 py-2 text-[13px] text-ink-2">“{d.note}”</span>}
    </>
  ) : v.status === "expired" ? (
    "The QR expired before the shop scanned it."
  ) : v.status === "cancelled" ? (
    "The distributor cancelled this QR."
  ) : (
    "Waiting for the shopkeeper to scan and confirm."
  );
  const releaseState: StepState =
    v.status === "not_received" || v.status === "partial" || v.status === "expired" || v.status === "cancelled" ? "skip" : v.release_tx ? stateOf(v.release_tx) : "wait";
  const held = v.status === "not_received" || v.status === "partial";
  const releaseTitle = held ? "Payment held in escrow" : `Payment released${v.released_paise != null ? ` · ${inr(v.released_paise)}` : ""}`;
  const releaseSub = held
      ? "Nothing was paid out. Paytm ops resolves it with the distributor; the shop’s money stays refundable."
      : v.release_tx
        ? "Escrow paid the distributor directly on-chain (1% Paytm fee in the same tx)."
        : "Released automatically the moment the shop confirms.";
  return (
    <ol className="rounded-[26px] bg-surface p-5 hairline shadow-[var(--shadow-soft)]">
      <Step n={1} title="Delivery QR issued on Sepolia" sub={v.created_at ? `${ist(v.created_at)} IST · by ${v.distributor.name}` : `by ${v.distributor.name}`} state={stateOf(v.issue_tx)} tx={v.issue_tx} />
      <Step n={2} title={decisionTitle} sub={decisionSub} state={decided ? stateOf(v.decision_tx) : v.status === "expired" || v.status === "cancelled" ? "skip" : "wait"} tx={v.decision_tx} />
      <Step n={3} title={releaseTitle} sub={releaseSub} state={releaseState} tx={v.release_tx} last />
    </ol>
  );
}

function ProofRow({ k, value, href }: { k: string; value: string | null | undefined; href?: string | null }) {
  if (!value) return null;
  return (
    <div className="py-2.5">
      <p className="text-[12px] font-medium text-ink-3">{k}</p>
      <div className="mt-0.5 flex items-center gap-1">
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className="min-w-0 flex-1 break-all font-mono text-[12px] leading-relaxed text-brand-ink underline-offset-2 hover:underline">
            {value}
            <ExternalLink className="ml-1 inline size-3 align-[-1px]" />
          </a>
        ) : (
          <span className="min-w-0 flex-1 break-all font-mono text-[12px] leading-relaxed text-ink">{value}</span>
        )}
        <CopyHash value={value} />
      </div>
    </div>
  );
}

/** Every hash, address and explorer link. */
export function ProofList({ v }: { v: Voucher }) {
  const contract = v.chain?.contract_address;
  return (
    <section className="rounded-[26px] bg-surface p-5 hairline shadow-[var(--shadow-soft)]">
      <div className="flex items-center gap-2">
        <FileSignature className="size-4 text-brand-ink" aria-hidden />
        <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">On-chain proof</h2>
        <span className="ml-auto rounded-full bg-surface-2 px-2.5 py-1 text-[11.5px] font-medium text-ink-2">Ethereum Sepolia{v.chain?.chain_id ? ` · ${v.chain.chain_id}` : ""}</span>
      </div>
      <div className="mt-2 divide-y divide-line">
        <ProofRow k="Voucher hash" value={v.voucher_hash} />
        <ProofRow k="DeliveryLedger contract" value={contract} href={v.chain?.contract_url ?? (contract ? SEPOLIA_ADDR(contract) : null)} />
        <ProofRow k="Escrow (MohallaPools) contract" value={v.chain?.pools_address} href={v.chain?.pools_url ?? (v.chain?.pools_address ? SEPOLIA_ADDR(v.chain.pools_address) : null)} />
        <ProofRow k="Issue transaction" value={v.issue_tx?.tx_hash} href={v.issue_tx?.explorer_url} />
        <ProofRow k="Decision transaction" value={v.decision_tx?.tx_hash} href={v.decision_tx?.explorer_url} />
        <ProofRow k="Escrow release transaction" value={v.release_tx?.tx_hash} href={v.release_tx?.explorer_url} />
        {v.attestation_url && <ProofRow k="EAS delivery attestation" value={v.attestation_url.split("/").pop() ?? v.attestation_url} href={v.attestation_url} />}
        <ProofRow k="Shop wallet" value={v.identity?.wallet} href={v.identity?.wallet ? SEPOLIA_ADDR(v.identity.wallet) : null} />
        <ProofRow k="Shop’s on-chain id" value={v.identity?.merchant_id_hex} />
        <ProofRow k="Decision note hash" value={v.decision?.note_hash && !/^0x0+$/.test(v.decision.note_hash) ? v.decision.note_hash : null} />
        <ProofRow k="Distributor wallet" value={v.distributor.wallet_address ?? null} href={v.distributor.wallet_address ? SEPOLIA_ADDR(v.distributor.wallet_address) : null} />
      </div>
      <p className="mt-3 flex items-start gap-2 rounded-2xl bg-surface-2 px-3.5 py-3 text-[12.5px] text-ink-2">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-ink-3" aria-hidden />
        The voucher hash commits to the pool, shop, distributor, cases and expiry. Change any of them and the hash no longer matches the one on Sepolia.
      </p>
    </section>
  );
}

/** Compact outcome line for lists. */
export function OutcomeLine({ v }: { v: Voucher }) {
  if (!v.decision) return <span className="text-ink-3">{shortVoucher(v.voucher_hash)}</span>;
  return (
    <span className="inline-flex items-center gap-1">
      <PackageCheck className="size-3.5" aria-hidden />
      {v.decision.cases_received}/{v.cases} cases
    </span>
  );
}
