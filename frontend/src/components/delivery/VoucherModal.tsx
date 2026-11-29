"use client";

import { AnimatePresence, motion } from "motion/react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import { Ban, Check, Copy, Download, ExternalLink, Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Sheet";
import { toast } from "@/components/ui/Toaster";
import { errorMessage } from "@/lib/api";
import { useDemoNow } from "@/lib/clock";
import { deliveryApi, isDecided, shortVoucher, txBusy, type Voucher } from "@/lib/delivery";
import { inr, mmss } from "@/lib/format";
import { invalidate, useQuery } from "@/lib/query";
import type { DistributorOrder, Pool } from "@/lib/types";
import { CopyHash, StatusPill, TxRow, VerifiedCheck } from "./bits";

export interface VoucherTarget {
  pool: Pool;
  delivery: DistributorOrder["deliveries"][number];
  /** existing live voucher for this row, if any */
  voucher?: Voucher | null;
}

function countdown(ms: number) {
  if (ms <= 0) return "expired";
  return ms >= 3600000 ? `${Math.floor(ms / 3600000)}h ${Math.floor((ms % 3600000) / 60000)}m` : mmss(ms);
}

export function VoucherModal({ target, onClose }: { target: VoucherTarget | null; onClose: () => void }) {
  const [issued, setIssued] = useState<{ key: string; v: Voucher } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<"pdf" | "cancel" | null>(null);
  const [copied, setCopied] = useState(false);
  const now = useDemoNow();

  const key = target ? `${target.pool.id}:${target.delivery.merchant.id}` : "";
  const start = target?.voucher ?? (issued?.key === key ? issued.v : null);

  // Raise (or re-open) the voucher once per opened row.
  useEffect(() => {
    if (!target || target.voucher) return;
    let alive = true;
    const k = `${target.pool.id}:${target.delivery.merchant.id}`;
    deliveryApi
      .issue(target.pool.id, target.delivery.merchant.id)
      .then((v) => {
        if (!alive) return;
        setIssued({ key: k, v });
        setErr(null);
        void invalidate("d:vouchers");
      })
      .catch((e) => alive && setErr(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [target]);

  const live = useQuery<Voucher[]>(start ? `d:vouchers:${start.pool.id}` : null, () => deliveryApi.dVouchers(start!.pool.id), { interval: 1500, staleMs: 0 });
  const v = live.data?.find((x) => x.voucher_hash === start?.voucher_hash) ?? start;
  const recording = !!v && (v.status === "issuing" || txBusy(v.issue_tx));
  const left = v && now ? new Date(v.expires_at).getTime() - now : null;
  const d = target?.delivery;

  const copy = async () => {
    if (!v) return;
    try {
      await navigator.clipboard.writeText(v.qr_url);
      setCopied(true);
      toast("Voucher link copied", { tone: "success", body: "Send it to the shop, or open it to verify" });
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast("Couldn't copy", { tone: "error", body: v.qr_url });
    }
  };
  const pdf = async () => {
    if (!v) return;
    setBusy("pdf");
    try {
      const { downloadDeliverySlip } = await import("@/lib/delivery-pdf");
      await downloadDeliverySlip(v);
    } catch (e) {
      toast("Couldn't build the PDF", { tone: "error", body: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };
  const cancel = async () => {
    if (!v) return;
    setBusy("cancel");
    try {
      await deliveryApi.cancel(v.voucher_hash);
      toast("Delivery QR cancelled", { tone: "info", body: "The old QR will now fail verification." });
      void invalidate("d:");
      void live.refresh();
    } catch (e) {
      toast("Couldn't cancel", { tone: "error", body: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal open={!!target} onClose={onClose} label="Delivery QR" className="max-h-[94dvh] max-w-[560px] overflow-y-auto p-6 sm:p-7">
      {target && d && (
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-brand-ink">Delivery QR · on-chain</p>
          <h2 className="mt-1 pr-10 text-[24px] font-semibold tracking-[-0.025em] text-ink">{d.merchant.name}</h2>
          <p className="mt-1 text-[14px] text-ink-2">
            {target.pool.sku.emoji} {d.cases} {d.cases === 1 ? "case" : "cases"} of {target.pool.sku.name} · <span className="font-medium text-ink tabular">{inr(d.amount_paise)}</span>
          </p>

          {err && !v ? (
            <div className="mt-6 rounded-3xl bg-danger-soft px-5 py-6 text-center">
              <p className="text-[15px] font-semibold text-danger">Couldn’t raise the delivery QR</p>
              <p className="mt-1 text-[13.5px] text-ink-2">{err}</p>
            </div>
          ) : !v ? (
            <div className="mt-6 grid place-items-center rounded-3xl bg-surface-2 py-16">
              <Loader2 className="size-7 animate-spin text-brand-ink" />
              <p className="mt-3 text-[14px] text-ink-2">Raising the voucher…</p>
            </div>
          ) : (
            <>
              <TxRow className="mt-5" label="Voucher anchored on Sepolia" tx={v.issue_tx} />
              <AnimatePresence mode="wait" initial={false}>
                {isDecided(v.status) ? (
                  <motion.div key="done" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="mt-5 flex flex-col items-center rounded-3xl bg-surface-2/60 px-5 py-6 text-center">
                    <VerifiedCheck size={72} tone={v.status === "received" ? "ok" : v.status === "partial" ? "warn" : "danger"} />
                    <p className="mt-2 text-[20px] font-semibold tracking-[-0.02em] text-ink">
                      {v.status === "received" ? "Shop confirmed full delivery" : v.status === "partial" ? `Shop received ${v.decision?.cases_received} of ${v.cases} cases` : "Shop reported: not received"}
                    </p>
                    {v.released_paise != null && <p className="mt-1 text-[15px] font-medium text-ok tabular">Payment released {inr(v.released_paise)}</p>}
                    {v.decision?.note && <p className="mt-2 rounded-xl bg-surface px-3 py-2 text-[13px] text-ink-2 hairline">“{v.decision.note}”</p>}
                    <div className="mt-4 w-full space-y-2 text-left">
                      <TxRow label="Shop’s decision" tx={v.decision_tx} />
                      <TxRow label="Escrow release" tx={v.release_tx} />
                    </div>
                  </motion.div>
                ) : (
                  <motion.div key="qr" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                    <div className="relative mx-auto mt-5 grid w-fit place-items-center rounded-[28px] bg-white p-5 shadow-[var(--shadow-lift)] ring-1 ring-black/5">
                      <motion.div animate={{ opacity: recording || v.status !== "issued" ? 0.25 : 1, filter: recording ? "blur(3px)" : "blur(0px)" }} transition={{ duration: 0.5 }}>
                        <QRCodeSVG value={v.qr_url} size={300} level="M" marginSize={2} bgColor="#ffffff" fgColor="#04122b" title="Mohalla delivery voucher QR" />
                      </motion.div>
                      {recording && (
                        <div className="absolute inset-0 grid place-items-center">
                          <span className="inline-flex items-center gap-2 rounded-full bg-[#04122b] px-3.5 py-2 text-[13px] font-medium text-white shadow-lg">
                            <Loader2 className="size-4 animate-spin" /> Confirming on Sepolia…
                          </span>
                        </div>
                      )}
                      {!recording && v.status !== "issued" && (
                        <div className="absolute inset-0 grid place-items-center">
                          <StatusPill status={v.status} className="h-8 px-3.5 text-[13px]" />
                        </div>
                      )}
                    </div>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[13px] text-ink-2">
                      <span className="inline-flex items-center gap-1 font-mono text-[12.5px] text-ink">
                        {shortVoucher(v.voucher_hash, 6)} <CopyHash value={v.voucher_hash} className="size-6" />
                      </span>
                      <span className="text-ink-3">·</span>
                      <span className="tabular">{v.cases} cases</span>
                      <span className="text-ink-3">·</span>
                      <span className="tabular">{v.status === "issued" ? left === null ? "valid 24 h" : `expires in ${countdown(left)}` : <StatusPill status={v.status} />}</span>
                    </div>
                    <div className="mt-5 grid grid-cols-3 gap-2">
                      <Button variant="primary" size="lg" className="rounded-xl px-3" onClick={() => void pdf()} loading={busy === "pdf"} disabled={recording}>
                        {busy !== "pdf" && <Download className="size-4" />} PDF
                      </Button>
                      <Button variant="outline" size="lg" className="rounded-xl px-3" onClick={() => void copy()}>
                        {copied ? <Check className="size-4 text-ok" /> : <Copy className="size-4" />} {copied ? "Copied" : "Copy link"}
                      </Button>
                      <Button variant="danger" size="lg" className="rounded-xl px-3" onClick={() => void cancel()} loading={busy === "cancel"} disabled={v.status !== "issued" && v.status !== "issuing"}>
                        {busy !== "cancel" && <Ban className="size-4" />} Cancel
                      </Button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              <a href={v.qr_url} target="_blank" rel="noreferrer" className="mt-4 flex items-center justify-center gap-1.5 text-[12.5px] font-medium text-brand-ink hover:underline">
                <ShieldCheck className="size-3.5" /> Open the public verification page <ExternalLink className="size-3" />
              </a>
              <p className="mt-2 text-center text-[12px] text-ink-3">One-time voucher · hash anchored on Sepolia · only this shop can confirm it</p>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
