"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { QrCode, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { deliveryApi, isLive, type Voucher } from "@/lib/delivery";
import { useQuery } from "@/lib/query";
import type { DistributorOrder, Pool } from "@/lib/types";
import { StatusPill } from "./bits";
import { VoucherModal, type VoucherTarget } from "./VoucherModal";

/** Distributor order row: "Raise delivery QR" (or reopen the live one) + the latest voucher's status. */
export function VoucherRowAction({ pool, delivery, settled }: { pool: Pool; delivery: DistributorOrder["deliveries"][number]; settled?: boolean }) {
  // One shared list for every row (same key → one request).
  const all = useQuery<Voucher[]>("d:vouchers", () => deliveryApi.dVouchers(), { interval: 3000 });
  const [target, setTarget] = useState<VoucherTarget | null>(null);
  const latest = all.data?.find((v) => v.pool.id === pool.id && v.merchant.id === delivery.merchant.id) ?? null;
  const live = latest && isLive(latest.status) ? latest : null;
  return (
    <>
      {latest && !live && latest.status !== "cancelled" && latest.status !== "received" && <StatusPill status={latest.status} />}
      {settled ? (
        latest && (
          <a href={latest.qr_url} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[12.5px] font-medium text-brand-ink hover:bg-brand-soft">
            <ShieldCheck className="size-3.5" /> Proof
          </a>
        )
      ) : (
        <Button size="sm" variant={live ? "outline" : "primary"} onClick={() => setTarget({ pool, delivery, voucher: live })}>
          {live ? <ShieldCheck className="size-3.5 text-ok" /> : <QrCode className="size-3.5" />}
          {live ? "View delivery QR" : "Raise delivery QR"}
        </Button>
      )}
      {/* portal: the row is a transformed (layout-animated) element, which would trap a fixed overlay */}
      {target && createPortal(<VoucherModal target={target} onClose={() => setTarget(null)} />, document.body)}
    </>
  );
}
