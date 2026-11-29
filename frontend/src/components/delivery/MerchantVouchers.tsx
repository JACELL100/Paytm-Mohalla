"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ChevronRight, ExternalLink, QrCode, ScanLine, ShieldCheck, Truck } from "lucide-react";
import { deliveryApi, shortVoucher, type Voucher } from "@/lib/delivery";
import { cn, inr } from "@/lib/format";
import { useQuery } from "@/lib/query";
import { Skeleton } from "@/components/ui/primitives";
import type { Lang } from "@/lib/types";
import { StatusPill } from "./bits";

export const useMyVouchers = (status: "pending" | "all" = "pending") =>
  useQuery<Voucher[]>(`m:vouchers:${status}`, () => deliveryApi.mVouchers(status), { interval: 5000 });

const T = {
  arrived: { hi: "डिलीवरी QR आया है", en: "A delivery QR is here" },
  arrived_n: { hi: "डिलीवरी QR आए हैं", en: "delivery QRs are here" },
  sub: { hi: "माल मिलते ही distributor का QR स्कैन करें", en: "Scan the distributor’s QR when the goods arrive" },
  scan: { hi: "स्कैन करें", en: "Scan" },
  from: { hi: "से", en: "from" },
  cases: { hi: "case", en: "cases" },
  proof: { hi: "Sepolia सबूत", en: "Sepolia proof" },
  none: { hi: "अभी कोई डिलीवरी QR नहीं", en: "No delivery QRs right now" },
};

/** Home: "डिलीवरी QR आया है" card (renders nothing when there's none). */
export function DeliveryQrHomeCard({ lang, className }: { lang: Lang; className?: string }) {
  const q = useMyVouchers("pending");
  const list = q.data ?? [];
  if (!list.length) return null;
  const first = list[0];
  const hi = lang === "hi" ? "lang-hi" : undefined;
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={className}>
      <Link href="/m/deliveries" className="relative block overflow-hidden rounded-[26px] bg-[linear-gradient(140deg,#002e6e_0%,#0a6bd6_100%)] p-4 text-white shadow-[var(--shadow-lift)] transition active:scale-[0.985]">
        <div aria-hidden className="absolute -right-8 -top-10 size-36 rounded-full bg-white/10 blur-2xl" />
        <div className="relative flex items-center gap-3">
          <span className="relative grid size-12 shrink-0 place-items-center rounded-2xl bg-white/15">
            <QrCode className="size-6" />
            <span className="absolute -right-1 -top-1 flex size-3">
              <span className="absolute inset-0 animate-ping rounded-full bg-[#22c6ff] opacity-70" />
              <span className="relative size-3 rounded-full bg-[#22c6ff]" />
            </span>
          </span>
          <div className="min-w-0 flex-1">
            <p className={cn("text-[17px] font-semibold tracking-[-0.01em]", hi)}>{list.length > 1 ? `${list.length} ${T.arrived_n[lang]}` : T.arrived[lang]}</p>
            <p className="truncate text-[13px] text-white/75">
              {first.pool.sku.emoji} {first.cases} {T.cases[lang]} {lang === "hi" ? first.pool.sku.name_hi ?? first.pool.sku.name : first.pool.sku.name} · {first.distributor.name}
            </p>
          </div>
          <span className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-white px-3.5 text-[13.5px] font-semibold text-[#002e6e]">
            <ScanLine className="size-4" /> <span className={hi}>{T.scan[lang]}</span>
          </span>
        </div>
        <p className={cn("relative mt-3 flex items-center gap-1.5 text-[12px] text-white/70", hi)}>
          <ShieldCheck className="size-3.5" /> {T.sub[lang]}
        </p>
      </Link>
    </motion.div>
  );
}

export function VoucherListItem({ v, lang }: { v: Voucher; lang: Lang }) {
  return (
    <li className="rounded-[22px] bg-surface p-3.5 hairline shadow-[var(--shadow-soft)]">
      <div className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-surface-2 text-[22px]">{v.pool.sku.emoji}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className={cn("truncate text-[15px] font-semibold text-ink", lang === "hi" && "lang-hi")}>{lang === "hi" ? v.pool.sku.name_hi ?? v.pool.sku.name : v.pool.sku.name}</p>
            <StatusPill status={v.status} lang={lang} />
          </div>
          <p className="mt-0.5 flex items-center gap-1 truncate text-[12.5px] text-ink-3">
            <Truck className="size-3.5 shrink-0" />
            {v.cases} {T.cases[lang]} · {inr(v.amount_paise)} · {v.distributor.name}
          </p>
        </div>
      </div>
      <div className="mt-2.5 flex items-center gap-2 border-t border-line pt-2.5">
        <span className="font-mono text-[11.5px] text-ink-3">{shortVoucher(v.voucher_hash, 6)}</span>
        {v.issue_tx?.explorer_url && (
          <a href={v.issue_tx.explorer_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] font-medium text-ok">
            <ShieldCheck className="size-3.5" /> <span className={lang === "hi" ? "lang-hi" : undefined}>{T.proof[lang]}</span> <ExternalLink className="size-3" />
          </a>
        )}
        <Link href={`/v/${v.voucher_hash}`} target="_blank" className="ml-auto inline-flex items-center text-[12px] font-medium text-brand-ink">
          Proof <ChevronRight className="size-3.5" />
        </Link>
      </div>
    </li>
  );
}

export function VoucherList({ status, lang }: { status: "pending" | "all"; lang: Lang }) {
  const q = useMyVouchers(status);
  if (q.loading) return <Skeleton className="h-[96px] rounded-[22px]" />;
  const list = q.data ?? [];
  if (!list.length)
    return <p className={cn("rounded-[22px] bg-surface-2 px-4 py-5 text-center text-[13.5px] text-ink-3", lang === "hi" && "lang-hi")}>{T.none[lang]}</p>;
  return (
    <ul className="space-y-2">
      {list.map((v) => (
        <VoucherListItem key={v.voucher_hash} v={v} lang={lang} />
      ))}
    </ul>
  );
}
