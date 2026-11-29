"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { Flame, Send, Sparkles, Ticket } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { invalidate, useQuery } from "@/lib/query";
import { useLang } from "@/lib/i18n";
import { cn, inr } from "@/lib/format";
import { toast } from "@/components/ui/Toaster";
import type { FlashDeal } from "@/lib/types";

const DISCOUNTS = [2, 3, 5] as const;

export function FlashDealCard({
  poolId,
  skuId,
  skuName,
  className,
}: {
  poolId?: string;
  skuId?: string;
  skuName?: string;
  className?: string;
}) {
  const { lang } = useLang();
  const deals = useQuery<FlashDeal[]>("m:flash-deals", api.flashDeals, { staleMs: 10000 });
  const [disc, setDisc] = useState<number>(3);
  const [busy, setBusy] = useState(false);

  const activeDeals = (deals.data ?? []).filter((d) => !poolId || d.pool_id === poolId).slice(0, 2);

  const launch = async () => {
    setBusy(true);
    try {
      const created = await api.createFlashDeal({ pool_id: poolId, sku_id: skuId, discount_pct: disc, hours_valid: 12 });
      toast(
        lang === "hi"
          ? `Telegram पर ${created.broadcast_count} लोगों को डील भेजी गई!`
          : `Flash Deal sent to ${created.broadcast_count} Telegram subscribers!`,
        { body: `Code: ${created.coupon_code}`, tone: "success" },
      );
      void invalidate("m:flash-deals");
    } catch (e) {
      toast(lang === "hi" ? "डील नहीं बन पाई" : "Couldn't launch deal", { body: errorMessage(e), tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[26px] bg-gradient-to-br from-[#002970] via-[#041D4D] to-[#040B1A] p-4 text-white shadow-[0_18px_40px_-16px_rgba(0,41,112,0.75)]",
        className,
      )}
    >
      <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 size-36 rounded-full bg-[#00BAF2]/25 blur-2xl" />
      <div className="relative flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[#FFB800]/18 text-[#FFB800] ring-1 ring-[#FFB800]/30">
            <Flame className="size-5" />
          </span>
          <div>
            <p className="text-[14.5px] font-semibold leading-tight text-white">
              {lang === "hi" ? "मोहल्ला स्ट्रीट फ़्लैश डील" : "Beat Quick-Commerce Flash Deal"}
            </p>
            <p className="mt-0.5 text-[12px] text-[#9DB8E6]">
              {skuName
                ? lang === "hi"
                  ? `${skuName} की थोक बचत ग्राहकों तक पहुँचाएँ`
                  : `Pass ${skuName} slab savings to local shoppers`
                : lang === "hi"
                  ? "पड़ोस के ग्राहकों को Telegram पर छूट भेजें"
                  : "Broadcast a street coupon via @PaytmMohallaAlertBot"}
            </p>
          </div>
        </div>
      </div>

      <div className="relative mt-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 rounded-full bg-white/10 p-1">
          {DISCOUNTS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDisc(d)}
              className={cn(
                "rounded-full px-3 py-1 text-[12px] font-semibold transition",
                disc === d ? "bg-[#00BAF2] text-[#040B1A]" : "text-white/75 hover:text-white",
              )}
            >
              -{d}%
            </button>
          ))}
        </div>
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          onClick={launch}
          disabled={busy}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#00E589] px-4 text-[12.5px] font-bold text-[#020612] shadow-[0_8px_20px_-6px_rgba(0,229,137,0.75)] transition hover:brightness-105 disabled:opacity-50"
        >
          <Send className="size-3.5" />
          {busy ? (lang === "hi" ? "भेज रहे हैं…" : "Sending…") : lang === "hi" ? "Telegram पर भेजें" : "Broadcast Deal"}
        </motion.button>
      </div>

      {activeDeals.length > 0 && (
        <div className="relative mt-3.5 space-y-2 border-t border-white/10 pt-3">
          {activeDeals.map((d) => (
            <div key={d.id} className="flex items-center justify-between rounded-xl bg-white/8 px-3 py-2 text-[12px]">
              <div className="min-w-0">
                <p className="truncate font-semibold text-white">
                  <Ticket className="mr-1.5 inline size-3.5 text-[#52DCFF]" />
                  {d.coupon_code}
                </p>
                <p className="mt-0.5 text-[11px] text-[#9DB8E6]">
                  {lang === "hi" ? d.title_hi : d.title_en} · {inr(d.deal_price_paise)}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#00E589]/20 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#00E589]">
                  <Sparkles className="size-3" /> {d.claims_count} claimed
                </span>
                <p className="mt-0.5 text-[10px] text-white/50">{d.broadcast_count} notified</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
