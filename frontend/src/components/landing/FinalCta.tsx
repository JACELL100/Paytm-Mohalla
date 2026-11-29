"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { spring } from "@/components/ui/motion";
import { useLang } from "@/lib/i18n";
import { Reveal } from "./Reveal";

export function FinalCta() {
  const { tx } = useLang();
  return (
    <section className="px-3 py-20 sm:px-5 sm:py-28">
      <Reveal className="relative mx-auto max-w-6xl overflow-hidden rounded-[32px] bg-navy px-6 py-16 text-center text-white shadow-[var(--shadow-float)] sm:px-12 sm:py-24">
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(120%_80%_at_50%_0%,rgba(255,255,255,0.10),transparent_60%)]" />
        <div className="relative">
          <p className="text-[15px] text-white/60">{tx("Let’s teach the mohalla to buy together.", "चलिए, मोहल्ले को मिलकर खरीदना सिखाएँ।")}</p>
          <h2 className="display mx-auto mt-4 max-w-3xl text-[34px] sm:text-[56px]">
            {tx("See Ramesh’s street buy like a chain, live.", "देखिए रमेश की गली कैसे एक चेन की तरह खरीदती है, लाइव।")}
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-[16px] leading-relaxed text-white/70 sm:text-[17px]">
            {tx(
              "Sign in as the merchant, the distributor or Paytm Ops and walk the whole story in four minutes.",
              "दुकानदार, distributor या Paytm Ops बनकर sign in करें और चार मिनट में पूरी कहानी देखें।",
            )}
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            <motion.span whileTap={{ scale: 0.97 }} whileHover={{ y: -1 }} transition={spring} className="inline-flex">
              <Link
                href="/login"
                className="group inline-flex h-12 items-center gap-2 rounded-full bg-white px-6 text-[15px] font-medium text-navy shadow-[0_1px_2px_rgba(0,0,0,0.2),0_10px_24px_-12px_rgba(0,0,0,0.5)] transition-colors duration-200 hover:bg-white/90"
              >
                {tx("Open the live demo", "लाइव डेमो खोलें")}
                <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </motion.span>
            <motion.span whileTap={{ scale: 0.97 }} className="inline-flex">
              <Link
                href="/ops"
                className="inline-flex h-12 items-center rounded-full px-5 text-[15px] font-medium text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.22)] transition-colors duration-200 hover:bg-white/10"
              >
                {tx("Ops console", "Ops कंसोल")}
              </Link>
            </motion.span>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

export function Footer() {
  const { tx } = useLang();
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="flex items-center gap-4">
          <Logo size={24} />
          <span className="text-[13px] text-ink-3">{tx("Built for Paytm merchants", "Paytm दुकानदारों के लिए")}</span>
        </div>
        <div className="max-w-xl space-y-1 text-[12.5px] leading-relaxed text-ink-3 sm:text-right">
          <p>Paytm Build for India AI Hackathon · Mumbai · Track: Merchant Growth AI</p>
          <p>
            {tx(
              "A hackathon prototype: synthetic sales grounded in open map and weather data, on the Sepolia testnet. Not affiliated with or endorsed by Paytm.",
              "एक hackathon prototype: खुले map और मौसम data पर आधारित synthetic बिक्री, Sepolia testnet पर। Paytm से संबद्ध या समर्थित नहीं।",
            )}
          </p>
          <p>
            Data: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline-offset-2 hover:text-ink-2 hover:underline">OpenStreetMap contributors</a> · Weather by <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="underline-offset-2 hover:text-ink-2 hover:underline">Open-Meteo.com</a>
          </p>
        </div>
      </div>
    </footer>
  );
}
