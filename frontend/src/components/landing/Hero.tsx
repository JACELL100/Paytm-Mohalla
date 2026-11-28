"use client";

import Link from "next/link";
import { useState } from "react";
import { motion } from "motion/react";
import { ArrowRight, Play, Send, Sparkles, Volume2 } from "lucide-react";
import { easeOutExpo } from "@/lib/motion";
import { HeroBackgroundCanvas } from "./HeroBackgroundCanvas";
import { MohallaVisual } from "./MohallaVisual";
import { TelegramBotModal } from "@/components/ui/TelegramBotModal";

const rise = (delay: number) => ({
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.85, ease: easeOutExpo, delay },
});

const WAVE_BARS = [0.42, 0.92, 0.64, 1, 0.5, 0.88, 0.36, 0.78, 0.56, 0.94, 0.45];

export function Hero() {
  const [speaking, setSpeaking] = useState(false);
  const [tgOpen, setTgOpen] = useState(false);

  const playSoundboxDemo = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSpeaking((s) => !s);
      return;
    }
    window.speechSynthesis.cancel();
    if (speaking) {
      setSpeaking(false);
      return;
    }
    const utter = new SpeechSynthesisUtterance(
      "Ramesh ji, 40 case Cola pool 6 percent chhoot par khula hai. Haan bolein aur ek tap mein confirm karein!",
    );
    utter.lang = "hi-IN";
    utter.rate = 1.02;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  return (
    <section className="relative flex min-h-[94dvh] items-center overflow-hidden bg-[#020612] pb-20 pt-24 sm:pt-28 lg:pb-24 lg:pt-28">
      <HeroBackgroundCanvas />

      {/* Volumetric spotlight gradients (static GPU layers) */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -top-40 left-1/3 h-[560px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(0,186,242,0.16),transparent)]" />
        <div className="absolute bottom-0 right-0 h-[480px] w-[620px] rounded-full bg-[radial-gradient(closest-side,rgba(0,41,112,0.38),transparent)]" />
      </div>

      {/* Interleaved depth masthead behind the hero stage */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-14 select-none overflow-hidden text-center font-display text-[13vw] font-bold leading-none tracking-[-0.06em] text-white/[0.025] lg:text-[170px]"
      >
        PAYTM MOHALLA
      </div>

      <div className="relative z-10 mx-auto grid w-full max-w-6xl items-center gap-12 px-5 sm:px-8 lg:grid-cols-[1.03fr_1fr] lg:gap-12">
        {/* Left Command Column */}
        <div>
          <motion.div {...rise(0)} className="inline-flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#00BAF2]/30 bg-[#06122B]/90 px-3.5 py-1.5 text-[12px] font-semibold tracking-wide text-white shadow-[0_0_24px_-6px_rgba(0,186,242,0.5)]">
              <span className="relative flex size-2">
                <span className="absolute inset-0 animate-ping rounded-full bg-[#00BAF2] opacity-80" />
                <span className="relative size-2 rounded-full bg-[#00BAF2]" />
              </span>
              <span>
                Pay<span className="text-[#00BAF2]">tm</span> for Business · Soundbox AI
              </span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#00E589]/30 bg-[#00E589]/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#00E589]">
              <Sparkles className="size-3" /> SEPOLIA LIVE
            </span>
          </motion.div>

          <motion.h1
            {...rise(0.06)}
            className="font-display mt-5 text-balance text-[40px] font-bold leading-[1.0] tracking-[-0.04em] text-white sm:text-[56px] lg:text-[64px]"
          >
            One kirana is small.{" "}
            <span className="text-gradient-brand">Fifty kiranas buy like a chain.</span>
          </motion.h1>

          <motion.p {...rise(0.12)} className="mt-5 max-w-xl text-pretty text-[16.5px] leading-relaxed text-[#A6B8D8] sm:text-[18px]">
            Mohalla turns neighbouring Paytm merchants into one bulk buyer. AI forecasts street demand, pools ≥5 shops to
            unlock distributor discount slabs, and locks escrow until Delivery QR scan.
          </motion.p>

          <motion.p {...rise(0.15)} lang="hi" className="lang-hi mt-2.5 text-[14.5px] font-medium text-[#52DCFF]">
            एक दुकान छोटी है — पूरा मोहल्ला मिलकर बड़ा है।
          </motion.p>

          {/* Interactive Paytm AI Soundbox Deck */}
          <motion.button
            type="button"
            onClick={playSoundboxDemo}
            {...rise(0.18)}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.99 }}
            className="group mt-6 flex w-full max-w-xl items-center gap-3.5 rounded-2xl border border-[#00BAF2]/30 bg-gradient-to-r from-[#002970]/90 via-[#041D4D]/95 to-[#06122E]/95 p-3.5 text-left shadow-[0_18px_40px_-14px_rgba(0,186,242,0.4)] transition hover:border-[#38D9FF]/60"
          >
            <div className="relative grid size-11 shrink-0 place-items-center rounded-xl bg-[#00BAF2]/15 text-[#38D9FF] ring-1 ring-[#00BAF2]/40">
              {speaking ? <Volume2 className="size-5 animate-pulse" /> : <Play className="size-4.5 translate-x-0.5" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#52DCFF]">
                  {speaking ? "SOUNDBOX SPEAKING…" : "TAP TO HEAR SOUNDBOX AI"}
                </span>
                <span className="text-[10.5px] text-white/50">· Hindi Voice Commit</span>
              </div>
              <p lang="hi" className="lang-hi truncate text-[13.5px] font-medium text-white">
                “रमेश जी, 40 केस कोला पूल 6% छूट पर खुला है — हाँ बोलें!”
              </p>
            </div>
            <div aria-hidden className="flex h-7 items-center gap-[3px] pr-1">
              {WAVE_BARS.map((h, idx) => (
                <motion.span
                  key={idx}
                  className="w-[3px] origin-center rounded-full bg-[#38D9FF]"
                  style={{ height: 24 }}
                  animate={
                    speaking
                      ? { scaleY: [0.3, h, 0.25, h * 0.9] }
                      : { scaleY: [h * 0.4, h * 0.75, h * 0.4] }
                  }
                  transition={{
                    duration: speaking ? 0.55 + (idx % 3) * 0.12 : 1.4 + (idx % 3) * 0.2,
                    repeat: Infinity,
                    repeatType: "mirror",
                    ease: "easeInOut",
                    delay: idx * 0.06,
                  }}
                />
              ))}
            </div>
          </motion.button>

          {/* Action Dock */}
          <motion.div {...rise(0.24)} className="mt-7 flex flex-wrap items-center gap-3">
            <motion.span whileTap={{ scale: 0.97 }} whileHover={{ y: -2 }} className="inline-flex">
              <Link
                href="/login"
                className="group inline-flex h-12 items-center gap-2 rounded-2xl bg-gradient-to-r from-[#00BAF2] to-[#38D9FF] px-6 text-[15px] font-bold text-[#020612] shadow-[0_14px_34px_-10px_rgba(0,186,242,0.85)] transition hover:brightness-110"
              >
                Launch Live Demo
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </motion.span>
            <motion.span whileTap={{ scale: 0.97 }} className="inline-flex">
              <button
                type="button"
                onClick={() => setTgOpen(true)}
                className="inline-flex h-12 items-center gap-2 rounded-2xl border border-[#229ED9]/45 bg-[#06152F]/90 px-4 text-[14px] font-semibold text-[#7CE0FF] transition hover:border-[#38D9FF] hover:bg-[#0A2147]"
              >
                <Send className="size-4 text-[#229ED9]" />
                Telegram Bot
              </button>
            </motion.span>
            <a
              href="#how"
              className="inline-flex h-12 items-center rounded-2xl border border-white/12 px-4 text-[14px] font-medium text-[#A6B8D8] transition hover:border-white/25 hover:text-white"
            >
              7-Step Flow
            </a>
          </motion.div>

          {/* Tactical Telemetry Bar */}
          <motion.dl {...rise(0.3)} className="mt-9 grid max-w-lg grid-cols-3 gap-4 border-t border-white/10 pt-5">
            {[
              ["4–6%", "Slab discount unlocked", "text-[#00E589]"],
              ["₹0", "Gas paid by merchants", "text-[#38D9FF]"],
              ["≥5", "Shops per pool privacy", "text-white"],
            ].map(([k, v, cls]) => (
              <div key={v}>
                <dt className="sr-only">{v}</dt>
                <dd className={`tabular font-display text-[24px] font-bold tracking-[-0.03em] ${cls}`}>{k}</dd>
                <dd className="mt-0.5 text-[11.5px] leading-snug text-[#7C91B8]">{v}</dd>
              </div>
            ))}
          </motion.dl>
        </div>

        {/* Right 3D Diorama Stage */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 24 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 1.0, ease: easeOutExpo, delay: 0.14 }}
        >
          <MohallaVisual />
        </motion.div>
      </div>

      <TelegramBotModal open={tgOpen} onClose={() => setTgOpen(false)} />
    </section>
  );
}
