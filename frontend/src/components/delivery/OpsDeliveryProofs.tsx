"use client";

import { useState } from "react";
import { ExternalLink, FileSignature, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Sheet";
import { Skeleton } from "@/components/ui/primitives";
import { ApiError } from "@/lib/api";
import { deliveryApi, shortVoucher, type Voucher } from "@/lib/delivery";
import { inr } from "@/lib/format";
import { useQuery } from "@/lib/query";
import { StatusPill, useVoucherPoll } from "./bits";
import { VoucherScanPanel } from "./ScanAnother";
import { ProblemHero, ProofList, VerifyHero, VoucherFacts, VoucherTimeline } from "./VoucherProof";

function VerifyModal({ hash, onClose }: { hash: string | null; onClose: () => void }) {
  const q = useVoucherPoll(hash);
  const v = q.data && q.data.voucher_hash === hash ? q.data : null;
  const missing = q.error instanceof ApiError && q.error.status === 404;
  return (
    <Modal open={!!hash} onClose={onClose} label="Delivery proof" className="max-h-[92dvh] max-w-[620px] overflow-y-auto p-5">
      {hash && (
        <div className="space-y-4">
          {missing ? (
            <div className="py-4">
              <ProblemHero title="Not recorded on Sepolia" sub="No voucher with this hash was ever issued — the QR is forged or altered." />
            </div>
          ) : !v ? (
            <Skeleton className="h-[420px] rounded-3xl" />
          ) : (
            <>
              <VerifyHero v={v} />
              <VoucherFacts v={v} />
              <VoucherTimeline v={v} />
              <ProofList v={v} />
              <a href={`/v/${v.voucher_hash}`} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 text-[13px] font-medium text-brand-ink hover:underline">
                Open the public page <ExternalLink className="size-3.5" />
              </a>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

/** Ops: compact list of delivery proofs + a "Verify a QR" tool. */
export function OpsDeliveryProofs() {
  const list = useQuery<Voucher[]>("ops:vouchers", () => deliveryApi.dVouchers(), { interval: 4000 });
  const [hash, setHash] = useState<string | null>(null);
  const [scan, setScan] = useState(false);
  const rows = (list.data ?? []).slice(0, 12);
  return (
    <section className="rounded-3xl bg-surface p-5 hairline shadow-[var(--shadow-soft)]" aria-labelledby="proofs-h">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <FileSignature className="size-4 text-brand-ink" aria-hidden />
          <h2 id="proofs-h" className="text-[15px] font-semibold tracking-[-0.01em] text-ink">Delivery proofs</h2>
          <span className="text-[12.5px] text-ink-3">Vouchers anchored on Sepolia · DeliveryLedger</span>
        </div>
        <Button size="sm" variant="outline" onClick={() => setScan(true)}>
          <ScanLine className="size-3.5" /> Verify a QR
        </Button>
      </div>
      {list.loading ? (
        <Skeleton className="mt-4 h-24 rounded-2xl" />
      ) : rows.length === 0 ? (
        <p className="mt-4 rounded-2xl bg-surface-2 px-4 py-5 text-center text-[13.5px] text-ink-3">No delivery QRs raised yet. Distributors raise one per shop from a funded order.</p>
      ) : (
        <div className="no-scrollbar mt-3 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead className="text-[11.5px] uppercase tracking-[0.06em] text-ink-3">
              <tr>
                <th className="py-2 pr-3 font-semibold">Item</th>
                <th className="py-2 pr-3 font-semibold">Shop</th>
                <th className="py-2 pr-3 font-semibold">Distributor</th>
                <th className="py-2 pr-3 font-semibold">Cases</th>
                <th className="py-2 pr-3 font-semibold">Status</th>
                <th className="py-2 pr-3 font-semibold">Voucher</th>
                <th className="py-2 font-semibold">Explorer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((v) => (
                <tr key={v.voucher_hash} className="cursor-pointer transition hover:bg-surface-2/60" onClick={() => setHash(v.voucher_hash)}>
                  <td className="py-2.5 pr-3 font-medium text-ink">
                    {v.pool.sku.emoji} {v.pool.sku.name}
                  </td>
                  <td className="max-w-[160px] truncate py-2.5 pr-3 text-ink-2">{v.merchant.name}</td>
                  <td className="max-w-[160px] truncate py-2.5 pr-3 text-ink-2">{v.distributor.name}</td>
                  <td className="py-2.5 pr-3 tabular text-ink">
                    {v.decision && v.decision.cases_received !== v.cases ? `${v.decision.cases_received}/` : ""}
                    {v.cases} <span className="text-ink-3">· {inr(v.amount_paise)}</span>
                  </td>
                  <td className="py-2.5 pr-3">
                    <StatusPill status={v.status} />
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[12px] text-ink-2">{shortVoucher(v.voucher_hash, 4)}</td>
                  <td className="py-2.5" onClick={(e) => e.stopPropagation()}>
                    <span className="flex gap-2 text-[12px] font-medium">
                      {[
                        ["Issue", v.issue_tx?.explorer_url],
                        ["Decision", v.decision_tx?.explorer_url],
                        ["Release", v.release_tx?.explorer_url],
                      ].map(([k, u]) =>
                        u ? (
                          <a key={k} href={u} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-brand-ink hover:underline">
                            {k} <ExternalLink className="size-3" />
                          </a>
                        ) : null,
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <>
            <Modal open={scan} onClose={() => setScan(false)} label="Verify a delivery QR" className="max-h-[92dvh] max-w-[440px] overflow-y-auto p-5">
              <h2 className="mb-4 pr-10 text-[20px] font-semibold tracking-[-0.02em] text-ink">Verify a QR</h2>
              {scan && (
                <VoucherScanPanel
                  onHash={(h) => {
                    setScan(false);
                    setHash(h);
                  }}
                />
              )}
            </Modal>
            <VerifyModal hash={hash} onClose={() => setHash(null)} />
      </>
    </section>
  );
}
