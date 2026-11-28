"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { CheckCircle2, Wallet } from "lucide-react";
import { dataApi } from "@/lib/data-api";
import { errorMessage } from "@/lib/api";
import { invalidate, useQuery } from "@/lib/query";
import { useLang } from "@/lib/i18n";
import { cn, inr } from "@/lib/format";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { TxBadge } from "@/components/ui/TxBadge";
import { toast } from "@/components/ui/Toaster";
import { TestMoneyNote } from "./bits";
import type { TopupResult, WalletOverview } from "@/lib/data-types";

const PRESETS = [100_000, 500_000, 1_000_000, 2_500_000]; // ₹1k, ₹5k, ₹10k, ₹25k

/** Add test money to the escrow wallet (minted as tINR). Clearly labelled: no real payment. */
export function TopupSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { lang } = useLang();
  const hi = lang === "hi";
  const w = useQuery<WalletOverview>(open ? "data:wallet" : null, dataApi.wallet, { staleMs: 0 });
  const [amount, setAmount] = useState(500_000);
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<TopupResult | null>(null);
  const left = w.data?.left_today_paise ?? 5_000_000;
  const value = custom ? Math.round(Number(custom.replace(/[^\d.]/g, "")) * 100) || 0 : amount;

  const close = () => {
    setDone(null);
    setCustom("");
    onClose();
  };

  async function submit() {
    setBusy(true);
    try {
      const r = await dataApi.topup(value);
      setDone(r);
      void invalidate("m:home");
      void invalidate("data:wallet");
    } catch (e) {
      toast(hi ? "टॉप-अप नहीं हुआ" : "Top-up failed", { body: errorMessage(e), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={close} title={hi ? "वॉलेट में टेस्ट पैसे डालें" : "Add test money"}>
      <TestMoneyNote lang={lang} />
      {done ? (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-5 text-center">
          <CheckCircle2 className="mx-auto size-12 text-ok" />
          <p className="mt-3 text-[22px] font-semibold tracking-[-0.02em] text-ink">{inr(done.topup.amount_paise)}</p>
          <p className={cn("mt-1 text-[14px] text-ink-2", hi && "lang-hi")}>
            {hi ? "टेस्ट पैसे वॉलेट में जुड़ गए। नया बैलेंस" : "Test money added. New balance"}{" "}
            <b className="tabular text-ink">{inr(done.wallet.balance_paise)}</b>
          </p>
          {done.topup.tx && (
            <div className="mt-3 flex justify-center">
              <TxBadge tx={done.topup.tx} lang={lang} />
            </div>
          )}
          <p className={cn("mt-3 text-[12px] text-ink-3", hi && "lang-hi")}>
            {hi ? "यह tINR (टेस्ट रुपया) है, सिर्फ़ पूल एस्क्रो के लिए।" : "Minted as tINR (test rupees), usable only in pool escrow."}
          </p>
          <Button className="mt-5 w-full" size="lg" onClick={close}>
            {hi ? "ठीक है" : "Done"}
          </Button>
        </motion.div>
      ) : (
        <div className="mt-4">
          <div className="flex items-center justify-between text-[13px] text-ink-3">
            <span className="flex items-center gap-1.5">
              <Wallet className="size-4" /> {hi ? "अभी बैलेंस" : "Balance"}{" "}
              <b className="tabular text-ink">{w.data ? inr(w.data.balance_paise) : "…"}</b>
            </span>
            <span className={cn(hi && "lang-hi")}>
              {hi ? "आज बाकी" : "Left today"} <b className="tabular text-ink-2">{inr(left)}</b>
            </span>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2">
            {PRESETS.map((p) => (
              <button
                key={p}
                onClick={() => {
                  setAmount(p);
                  setCustom("");
                }}
                disabled={p > left}
                className={cn(
                  "h-11 rounded-2xl text-[14px] font-semibold tabular transition disabled:opacity-40",
                  !custom && amount === p ? "bg-navy text-white dark:bg-brand dark:text-[#00142e]" : "bg-surface-2 text-ink",
                )}
              >
                {inr(p)}
              </button>
            ))}
          </div>
          <label className="mt-3 flex h-12 items-center gap-2 rounded-2xl bg-surface-2 px-4">
            <span className="text-[15px] font-semibold text-ink-3">₹</span>
            <input
              inputMode="decimal"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder={hi ? "दूसरी रकम" : "Other amount"}
              className="h-full flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-ink-3"
            />
          </label>
          <Button
            className="mt-4 w-full"
            size="xl"
            variant="brand"
            loading={busy}
            disabled={value < 100 || value > left}
            onClick={submit}
          >
            {hi ? `${inr(value)} टेस्ट पैसे डालें` : `Add ${inr(value)} test money`}
          </Button>
          <p className={cn("mt-3 text-center text-[12px] leading-relaxed text-ink-3", hi && "lang-hi")}>
            {hi
              ? "कोई असली पैसा नहीं कटेगा। रोज़ ₹50,000 तक। Paytm का असली भुगतान स्टेजिंग में ही जुड़ेगा।"
              : "No real money moves. Up to ₹50,000 a day. Real Paytm payments only in the staging integration."}
          </p>
        </div>
      )}
    </Sheet>
  );
}
