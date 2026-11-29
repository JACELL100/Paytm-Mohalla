"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { Banknote, HandCoins, Landmark, Layers, PiggyBank, ShieldCheck, type LucideIcon } from "lucide-react";
import { NumberTicker, Skeleton } from "@/components/ui/primitives";
import { cn, inrCompact } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import type { OpsKpis } from "@/lib/types";

type Tx = (en: string, hi: string) => string;

interface TileDef {
  key: keyof OpsKpis;
  label: (tx: Tx) => string;
  icon: LucideIcon;
  money?: boolean;
  sub: (k: OpsKpis, tx: Tx) => string;
  accent: string;
}

const TILES: TileDef[] = [
  { key: "pooled_gmv_paise", label: (tx) => tx("Pooled GMV", "Pooled GMV"), icon: Layers, money: true, sub: (_, tx) => tx("B2B orders via pools", "Pools से B2B ऑर्डर"), accent: "text-ink-3" },
  { key: "merchant_savings_paise", label: (tx) => tx("Merchant savings", "दुकानदारों की बचत"), icon: PiggyBank, money: true, sub: (_, tx) => tx("From unlocked slabs", "खुले slabs से"), accent: "text-ok" },
  { key: "loans_paise", label: (tx) => tx("Pool Credit issued", "दिया गया Pool Credit"), icon: HandCoins, money: true, sub: (_, tx) => tx("Via lending partners", "Lending partners के ज़रिए"), accent: "text-ink-3" },
  { key: "fee_revenue_paise", label: (tx) => tx("Paytm fee revenue", "Paytm fee कमाई"), icon: Banknote, money: true, sub: (_, tx) => tx("1% on delivered GMV", "Delivered GMV पर 1%"), accent: "text-brand-ink" },
  { key: "active_pools", label: (tx) => tx("Active pools", "चालू pools"), icon: Landmark, sub: (k, tx) => tx(`${k.funded_pools} funded · ${k.merchants} shops`, `${k.funded_pools} funded · ${k.merchants} दुकानें`), accent: "text-ink-3" },
  { key: "avg_trust", label: (tx) => tx("Avg Trust Score", "औसत Trust Score"), icon: ShieldCheck, sub: (_, tx) => tx("300–900 · EAS-backed", "300–900 · EAS पर आधारित"), accent: "text-ok" },
];

function Tile({ def, kpis, i }: { def: TileDef; kpis: OpsKpis; i: number }) {
  const { tx } = useLang();
  const value = kpis[def.key] as number;
  const [prev, setPrev] = useState(value);
  const [delta, setDelta] = useState<{ v: number; id: number } | null>(null);
  if (value !== prev) {
    setPrev(value);
    if (value > prev) setDelta({ v: value - prev, id: (delta?.id ?? 0) + 1 });
  }
  useEffect(() => {
    if (!delta) return;
    const t = setTimeout(() => setDelta(null), 2800);
    return () => clearTimeout(t);
  }, [delta]);

  const fmt = def.money ? (n: number) => inrCompact(n) : (n: number) => Math.round(n).toLocaleString("en-IN");
  const Icon = def.icon;
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 380, damping: 34, delay: i * 0.04 }}
      className={cn(
        "surface-card lift relative overflow-hidden p-5 transition-shadow duration-500",
        delta && "shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--ok)_45%,transparent),var(--shadow-card)]",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-[13px] font-medium tracking-[-0.005em] text-ink-2">{def.label(tx)}</p>
        <Icon className={cn("size-4 shrink-0", def.accent)} strokeWidth={1.75} aria-hidden />
      </div>
      <div className="mt-4 flex items-baseline gap-2">
        <NumberTicker value={value} format={fmt} className="text-[30px] font-semibold leading-none tracking-[-0.035em] text-ink" />
        <AnimatePresence>
          {delta && (
            <motion.span
              key={delta.id}
              initial={{ opacity: 0, y: 6, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6 }}
              className="rounded-full bg-ok-soft px-2 py-0.5 text-[11.5px] font-semibold text-ok tabular"
            >
              +{fmt(delta.v)}
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <p className="mt-2.5 truncate text-[12.5px] text-ink-3">{def.sub(kpis, tx)}</p>
    </motion.div>
  );
}

export function KpiTiles({ kpis }: { kpis: OpsKpis | undefined }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {TILES.map((t, i) =>
        kpis ? <Tile key={t.key} def={t} kpis={kpis} i={i} /> : <Skeleton key={t.key} className="h-[132px] rounded-[22px]" />,
      )}
    </div>
  );
}
