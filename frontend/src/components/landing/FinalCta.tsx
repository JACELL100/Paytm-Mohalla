"use client";

import Link from "next/link";
import { useState } from "react";
import { motion } from "motion/react";
import { ArrowRight, Send } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { TelegramBotModal } from "@/components/ui/TelegramBotModal";
import { Reveal } from "./Reveal";

export function FinalCta() {
  const [tgOpen, setTgOpen] = useState(false);

  return (
    <section className="dark bg-[#020612] px-3 py-20 text-white sm:px-5 sm:py-28">
      <Reveal className="relative mx-auto max-w-6xl overflow-hidden rounded-[32px] border border-[#00BAF2]/30 bg-[#040B1A] px-6 py-16 text-center text-white shadow-[0_30px_90px_-20px_rgba(0,186,242,0.35)] sm:px-12 sm:py-24">
        <img
          src="/art/cta-bg.webp"
          alt=""
          role="presentation"
          loading="lazy"
          className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover object-right opacity-55"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] bg-[radial-gradient(ellipse_at_center,rgba(4,14,38,0.72)_0%,rgba(2,8,23,0.92)_78%)]"
        />
        <div aria-hidden="true" className="bg-grain pointer-events-none absolute inset-0 z-[2] opacity-25" />
        <div aria-hidden className="absolute -top-40 left-1/2 z-[2] h-80 w-[90%] -translate-x-1/2 rounded-full bg-[#00BAF2]/20 blur-[90px]" />
        <div className="relative z-10">
          <p lang="hi" className="lang-hi text-[15px] font-medium text-[#7CE0FF]">
            चलिए, मोहल्ले को मिलकर खरीदना सिखाएँ।
          </p>
          <h2 className="font-display mx-auto mt-4 max-w-3xl text-balance text-[34px] font-bold leading-[1.03] tracking-[-0.04em] sm:text-[56px]">
            See Ramesh’s street buy like a chain — live.
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-[16px] leading-relaxed text-white/75 sm:text-[17px]">
            Sign in as the merchant, distributor or Paytm Ops — and connect <span className="font-semibold text-[#52DCFF]">@PaytmMohallaAlertBot</span> for live Telegram alerts.
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            <motion.span whileTap={{ scale: 0.97 }} whileHover={{ y: -2 }} className="inline-flex">
              <Link
                href="/login"
                className="group inline-flex h-12 items-center gap-2 rounded-2xl bg-gradient-to-r from-[#00BAF2] to-[#38D9FF] px-6 text-[15px] font-bold text-[#020612] shadow-[0_14px_34px_-10px_rgba(0,186,242,0.9)] transition hover:brightness-110"
              >
                Launch Live Demo
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </motion.span>
            <motion.span whileTap={{ scale: 0.97 }} className="inline-flex">
              <button
                type="button"
                onClick={() => setTgOpen(true)}
                className="inline-flex h-12 items-center gap-2 rounded-2xl border border-[#38D9FF]/35 bg-[#041430]/80 px-5 text-[14.5px] font-semibold text-[#7CE0FF] transition hover:border-[#38D9FF] hover:bg-[#082048]"
              >
                <Send className="size-4 text-[#229ED9]" />
                Connect Telegram Bot
              </button>
            </motion.span>
            <motion.span whileTap={{ scale: 0.97 }} className="inline-flex">
              <Link
                href="/ops"
                className="inline-flex h-12 items-center rounded-2xl bg-white/10 px-5 text-[15px] font-medium text-white ring-1 ring-white/15 transition-colors hover:bg-white/15"
              >
                Ops Console
              </Link>
            </motion.span>
          </div>
        </div>
      </Reveal>
      <TelegramBotModal open={tgOpen} onClose={() => setTgOpen(false)} />
    </section>
  );
}

export function Footer() {
  return (
    <footer className="dark border-t border-white/8 bg-[#020612] text-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="flex items-center gap-4">
          <Logo size={28} paytmPrefix tone="light" />
          <span className="text-[13px] text-[#7C91B8]">AI Buying Co-op · Team DotLocal</span>
        </div>
        <div className="text-[12.5px] leading-relaxed text-[#7C91B8] sm:text-right">
          <p>Paytm Build for India AI Hackathon · Mumbai · Track: Merchant Growth AI</p>
          <p>A hackathon prototype: synthetic sales grounded in open map and weather data, on the Sepolia testnet. Not affiliated with or endorsed by Paytm.</p>
          <p>
            Data: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline-offset-2 hover:text-white hover:underline">OpenStreetMap contributors</a> · Weather by <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="underline-offset-2 hover:text-white hover:underline">Open-Meteo.com</a>
          </p>
        </div>
      </div>
    </footer>
  );
}
