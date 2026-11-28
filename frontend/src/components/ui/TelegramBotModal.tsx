"use client";

import { AnimatePresence, motion } from "motion/react";
import { BellRing, CheckCircle2, ExternalLink, Send, Sparkles, Terminal, X } from "lucide-react";
import { useState } from "react";
import { OverlayPortal } from "./OverlayPortal";

export function TelegramBotModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const botUrl = "https://t.me/PaytmMohallaAlertBot";

  const copyHandle = async () => {
    try {
      await navigator.clipboard.writeText("@PaytmMohallaAlertBot");
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  };

  return (
    <OverlayPortal>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] grid place-items-center bg-[#020612]/80 p-4 backdrop-blur-md"
            onClick={onClose}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-lg overflow-hidden rounded-[28px] border border-[#00BAF2]/25 bg-[#060E24] p-6 text-[#eef2f8] shadow-[0_30px_90px_-15px_rgba(0,186,242,0.35)] sm:p-7"
            >
              <div
                aria-hidden
                className="pointer-events-none absolute -right-20 -top-20 size-60 rounded-full bg-[#00BAF2]/20 blur-3xl"
              />
              <div className="relative flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="grid size-12 place-items-center rounded-2xl bg-[#229ED9]/15 text-[#38D9FF] ring-1 ring-[#38D9FF]/30">
                    <Send className="size-5 -translate-x-0.5 translate-y-0.5" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-[19px] font-bold tracking-[-0.02em] text-white">
                        @PaytmMohallaAlertBot
                      </h3>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#00E589]/15 px-2 py-0.5 text-[10.5px] font-semibold text-[#00E589]">
                        <span className="size-1.5 animate-pulse rounded-full bg-[#00E589]" />
                        LIVE
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12.5px] text-[#8FA3C7]">
                      Real-time Telegram alerts for store owners, distributors &amp; customers
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Telegram modal"
                  className="grid size-8 place-items-center rounded-full bg-white/5 text-[#8FA3C7] transition hover:bg-white/10 hover:text-white"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="relative mt-6 space-y-3">
                {[
                  {
                    step: "01",
                    title: "Open @PaytmMohallaAlertBot in Telegram",
                    desc: "Click Connect below (or open your Merchant / Distributor / Ops dashboard to link your specific shop).",
                  },
                  {
                    step: "02",
                    title: "Tap Start & pick your role",
                    desc: "Choose Store Owner (Kirana), Distributor, Customer, or Paytm Ops. Commands: /pools, /status, /lang, /stop.",
                  },
                  {
                    step: "03",
                    title: "Trigger live alerts from the website",
                    desc: "Inside /m, /d, or /ops, click Test on the Telegram Alerts card — or join/fill a pool or scan a Delivery QR.",
                  },
                ].map((item) => (
                  <div
                    key={item.step}
                    className="flex gap-3.5 rounded-2xl border border-white/8 bg-white/[0.03] p-3.5"
                  >
                    <span className="font-mono text-[12px] font-bold text-[#00BAF2]">{item.step}</span>
                    <div>
                      <p className="text-[13.5px] font-semibold text-white">{item.title}</p>
                      <p className="mt-0.5 text-[12.5px] leading-relaxed text-[#9BB0D3]">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="relative mt-5 flex items-center justify-between gap-3 rounded-2xl border border-[#00BAF2]/20 bg-[#002970]/40 px-4 py-3">
                <div className="flex items-center gap-2 text-[12px] text-[#BCEEFF]">
                  <Terminal className="size-4 text-[#00BAF2]" />
                  <span className="font-mono">Backend polling active when FastAPI runs</span>
                </div>
                <button
                  type="button"
                  onClick={copyHandle}
                  className="text-[11.5px] font-semibold text-[#38D9FF] hover:underline"
                >
                  {copied ? "Copied!" : "Copy @handle"}
                </button>
              </div>

              <div className="relative mt-6 flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-10 items-center rounded-xl border border-white/10 px-4 text-[13px] font-medium text-[#9BB0D3] transition hover:bg-white/5 hover:text-white"
                >
                  Close
                </button>
                <a
                  href={botUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-[#229ED9] to-[#00BAF2] px-5 text-[13.5px] font-semibold text-[#020612] shadow-[0_10px_28px_-8px_rgba(0,186,242,0.8)] transition hover:brightness-110"
                >
                  <Sparkles className="size-4" />
                  Open @PaytmMohallaAlertBot
                  <ExternalLink className="size-3.5" />
                </a>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </OverlayPortal>
  );
}
