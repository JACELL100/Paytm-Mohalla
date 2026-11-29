"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { Wallet } from "lucide-react";
import { dataApi } from "@/lib/data-api";
import { errorMessage } from "@/lib/api";
import { invalidate, useQuery } from "@/lib/query";
import { useLang } from "@/lib/i18n";
import { cn, inr } from "@/lib/format";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { TxBadge } from "@/components/ui/TxBadge";
import { toast } from "@/components/ui/Toaster";
import { SuccessCheck } from "@/components/merchant/ConfirmCard";
import { SPRING } from "@/components/merchant/bits";
import { TestMoneyNote } from "./bits";
import type { TopupResult, WalletOverview } from "@/lib/data-types";

const PRESETS = [100_000, 500_000, 1_000_000, 2_500_000]; // ₹1k, ₹5k, ₹10k, ₹25k

/** Add test money to the escrow wallet (minted as tINR). Clearly labelled: no real payment. */
export function TopupSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { lang, tx } = useLang();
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
      toast(tx("Top-up failed", "टॉप-अप नहीं हुआ"), { body: errorMessage(e), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={close} title={tx("Add test money", "वॉलेट में टेस्ट पैसे डालें")}>
      <TestMoneyNote lang={lang} />
      {done ? (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={SPRING} className="mt-6 flex flex-col items-center text-center">
          <SuccessCheck size={60} />
          <p className="tabular mt-4 text-[26px] font-semibold tracking-[-0.03em] text-ink">{inr(done.topup.amount_paise)}</p>
          <p className="mt-1 text-[14px] text-ink-2">
            {tx("Test money added. New balance", "टेस्ट पैसे वॉलेट में जुड़ गए। नया बैलेंस")}{" "}
            <b className="tabular font-semibold text-ink">{inr(done.wallet.balance_paise)}</b>
          </p>
          {done.topup.tx && (
            <div className="mt-4 flex justify-center">
              <TxBadge tx={done.topup.tx} lang={lang} />
            </div>
          )}
          <p className="mt-3 text-[12.5px] text-ink-3">
            {tx("Minted as tINR (test rupees), usable only in pool escrow.", "यह tINR (टेस्ट रुपया) है, सिर्फ़ पूल एस्क्रो के लिए।")}
          </p>
          <Button className="mt-6 w-full" size="lg" onClick={close}>
            {tx("Done", "ठीक है")}
          </Button>
        </motion.div>
      ) : (
        <div className="mt-5">
          <div className="flex items-center justify-between gap-3 text-[13px] text-ink-3">
            <span className="flex items-center gap-1.5">
              <Wallet className="size-4" strokeWidth={1.9} aria-hidden /> {tx("Balance", "अभी बैलेंस")}{" "}
              <b className="tabular font-semibold text-ink">{w.data ? inr(w.data.balance_paise) : "…"}</b>
            </span>
            <span>
              {tx("Left today", "आज बाकी")} <b className="tabular font-semibold text-ink-2">{inr(left)}</b>
            </span>
          </div>
          <div role="radiogroup" aria-label={tx("Amount", "रकम")} className="mt-3 grid grid-cols-4 gap-1 rounded-2xl bg-surface-2 p-1">
            {PRESETS.map((p) => {
              const on = !custom && amount === p;
              return (
                <button
                  key={p}
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    setAmount(p);
                    setCustom("");
                  }}
                  disabled={p > left}
                  className={cn(
                    "tabular relative z-10 h-10 rounded-xl text-[14px] font-semibold transition-colors disabled:opacity-40",
                    on ? "text-ink" : "text-ink-2 hover:text-ink",
                  )}
                >
                  {on && <motion.span layoutId="topup-pill" transition={SPRING} className="absolute inset-0 -z-10 rounded-xl bg-surface shadow-[var(--shadow-soft)]" />}
                  {inr(p)}
                </button>
              );
            })}
          </div>
          <label className="mt-3 flex h-12 items-center gap-2 rounded-2xl bg-surface-2 px-4 transition-shadow focus-within:shadow-[0_0_0_2px_var(--brand)]">
            <span className="text-[15px] font-semibold text-ink-3">₹</span>
            <input
              inputMode="decimal"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder={tx("Other amount", "दूसरी रकम")}
              className="tabular h-full flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-ink-3"
            />
          </label>
          <Button className="mt-5 w-full" size="xl" variant="primary" loading={busy} disabled={value < 100 || value > left} onClick={submit}>
            {tx(`Add ${inr(value)} test money`, `${inr(value)} टेस्ट पैसे डालें`)}
          </Button>
          <p className="mt-3 text-center text-[12px] leading-relaxed text-ink-3">
            {tx(
              "No real money moves. Up to ₹50,000 a day. Real Paytm payments only in the staging integration.",
              "कोई असली पैसा नहीं कटेगा। रोज़ ₹50,000 तक। Paytm का असली भुगतान स्टेजिंग में ही जुड़ेगा।",
            )}
          </p>
        </div>
      )}
    </Sheet>
  );
}
