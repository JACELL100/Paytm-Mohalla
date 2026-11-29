"use client";

import Link from "next/link";
import { useState } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { ArrowRight, Play, Send, Volume2 } from "lucide-react";
import { easeOutExpo } from "@/lib/motion";
import { TelegramBotModal } from "@/components/ui/TelegramBotModal";

const WAVE_BARS = [0.42, 0.92, 0.64, 1, 0.5, 0.88, 0.36, 0.78, 0.56];

export function Hero() {
  const [speaking, setSpeaking] = useState(false);
  const [tgOpen, setTgOpen] = useState(false);
  const reduce = useReducedMotion();

  // Single orchestrated motion moment: GPU-composited multi-plane pointer parallax
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 120, damping: 22 });
  const sy = useSpring(py, { stiffness: 120, damping: 22 });

  const bgX = useTransform(sx, [-0.5, 0.5], [10, -10]);
  const bgY = useTransform(sy, [-0.5, 0.5], [6, -6]);
  const mastX = useTransform(sx, [-0.5, 0.5], [18, -18]);
  const fgX = useTransform(sx, [-0.5, 0.5], [-24, 24]);
  const fgY = useTransform(sy, [-0.5, 0.5], [-14, 14]);

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (reduce) return;
    const r = e.currentTarget.getBoundingClientRect();
    px.set((e.clientX - r.left) / r.width - 0.5);
    py.set((e.clientY - r.top) / r.height - 0.5);
  };
  const onPointerLeave = () => {
    px.set(0);
    py.set(0);
  };

  const playSoundbox = () => {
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
    <section
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      className="relative isolate flex min-h-[100dvh] items-center overflow-hidden bg-[#040B1A] pb-16 pt-24 text-white lg:pb-20 lg:pt-24"
    >
      {/* z-0: Art-directed Mumbai Marol dusk street environment plate */}
      <motion.div
        style={reduce ? undefined : { x: bgX, y: bgY, scale: 1.04 }}
        aria-hidden="true"
        className="gpu pointer-events-none absolute inset-0 z-0"
      >
        <img
          src="/art/hero-bg.webp"
          alt=""
          role="presentation"
          loading="eager"
          className="h-full w-full object-cover object-right opacity-90"
        />
      </motion.div>

      {/* z-5: Directional atmospheric scrim (protects stage-left editorial legibility) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[5] bg-[linear-gradient(90deg,rgba(4,11,26,0.94)_0%,rgba(4,11,26,0.78)_40%,rgba(4,11,26,0.34)_68%,rgba(4,11,26,0.12)_100%)] max-lg:bg-[linear-gradient(180deg,rgba(4,11,26,0.92)_0%,rgba(4,11,26,0.76)_55%,rgba(4,11,26,0.94)_100%)]"
      />

      {/* z-40: Subtle tactile film grain overlay unifying all diorama planes */}
      <div aria-hidden="true" className="bg-grain pointer-events-none absolute inset-0 z-[40] opacity-30" />

      {/* z-15: Interleaved back masthead behind the 3D Soundbox cutout */}
      <motion.div
        style={reduce ? undefined : { x: mastX }}
        aria-hidden="true"
        className="gpu pointer-events-none absolute inset-x-0 top-[15%] z-[15] select-none overflow-hidden px-6 lg:text-right"
      >
        <p className="font-display text-[19vw] font-bold leading-[0.85] tracking-[-0.06em] text-white/[0.045] lg:pr-8 lg:text-[180px]">
          MOHALLA
        </p>
      </motion.div>

      {/* z-20 & z-50: Asymmetric 12-col editorial + diorama composite */}
      <div className="relative z-20 mx-auto grid w-full max-w-6xl items-center gap-10 px-5 sm:px-8 lg:grid-cols-12 lg:gap-8">
        {/* Stage-Left Editorial Column (cols 1–6) */}
        <div className="relative z-50 lg:col-span-6">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-[#00BAF2]/35 bg-[#040B1A]/80 px-3.5 py-1.5 backdrop-blur-md">
            <span className="size-2 rounded-full bg-[#00BAF2] shadow-[0_0_10px_#00BAF2]" />
            <span className="text-[12px] font-semibold tracking-wide text-white">
              Pay<span className="text-[#00BAF2]">tm</span> for Business
            </span>
            <span className="h-3 w-px bg-white/20" />
            <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#7CE0FF]">Marol Pilot</span>
          </div>

          <h1 className="font-display mt-6 text-balance text-[42px] font-bold leading-[0.98] tracking-[-0.04em] text-white sm:text-[58px] lg:text-[66px]">
            One kirana is small.{" "}
            <span className="bg-[linear-gradient(125deg,#FFFFFF_0%,#7CE0FF_48%,#00BAF2_100%)] bg-clip-text text-transparent">
              Fifty buy like a chain.
            </span>
          </h1>

          <p className="mt-5 max-w-lg text-pretty text-[16.5px] leading-[1.6] text-[#B8C7E0] sm:text-[18px]">
            Mohalla pools neighbouring Paytm merchants into one wholesale order to unlock 4–6% distributor slabs, backed by
            all-or-nothing escrow and Hindi Soundbox voice commit.
          </p>

          <p lang="hi" className="lang-hi mt-2.5 text-[15px] font-medium text-[#52DCFF]">
            एक दुकान छोटी है — पूरा मोहल्ला मिलकर बड़ा है।
          </p>

          {/* Interactive Soundbox Voice Strip */}
          <button
            type="button"
            onClick={playSoundbox}
            className="group mt-6 flex w-full max-w-lg items-center gap-3.5 rounded-2xl border border-[#00BAF2]/30 bg-[#071530]/90 p-3 text-left backdrop-blur-md transition-colors hover:border-[#38D9FF]/70"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#00BAF2] text-[#040B1A] shadow-[0_6px_20px_-4px_rgba(0,186,242,0.8)]">
              {speaking ? <Volume2 className="size-5 animate-pulse" /> : <Play className="size-4 translate-x-0.5 fill-current" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7CE0FF]">
                {speaking ? "Speaking in Hindi…" : "Hear Paytm AI Soundbox"}
              </p>
              <p lang="hi" className="lang-hi truncate text-[13.5px] font-medium text-white">
                “रमेश जी, 40 केस कोला पूल 6% छूट पर खुला है — हाँ बोलें!”
              </p>
            </div>
            <div aria-hidden="true" className="flex h-6 items-center gap-[3px] pr-1">
              {WAVE_BARS.map((h, i) => (
                <motion.span
                  key={i}
                  className="w-[3px] origin-center rounded-full bg-[#38D9FF]"
                  style={{ height: 20 }}
                  animate={speaking ? { scaleY: [0.3, h, 0.25, h * 0.9] } : { scaleY: h * 0.45 }}
                  transition={
                    speaking
                      ? { duration: 0.5 + (i % 3) * 0.12, repeat: Infinity, repeatType: "mirror", delay: i * 0.05 }
                      : { duration: 0.25 }
                  }
                />
              ))}
            </div>
          </button>

          {/* Primary Actions */}
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              href="/login"
              className="group inline-flex h-12 items-center gap-2 rounded-xl bg-[#00BAF2] px-6 text-[15px] font-bold text-[#040B1A] shadow-[0_14px_34px_-10px_rgba(0,186,242,0.85)] transition hover:bg-[#38D9FF]"
            >
              Open Live Demo
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
            <button
              type="button"
              onClick={() => setTgOpen(true)}
              className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/18 bg-white/[0.06] px-4 text-[14px] font-semibold text-white backdrop-blur-md transition hover:border-[#00BAF2]/60 hover:bg-white/[0.1]"
            >
              <Send className="size-4 text-[#38D9FF]" />
              @PaytmMohallaAlertBot
            </button>
          </div>

          <dl className="mt-8 grid max-w-md grid-cols-3 gap-6 border-t border-white/12 pt-5">
            {[
              ["4–6%", "Slab discount"],
              ["₹0", "Merchant gas"],
              ["≥5", "Shops per pool"],
            ].map(([k, v]) => (
              <div key={v}>
                <dt className="sr-only">{v}</dt>
                <dd className="tabular font-display text-[24px] font-bold text-white">{k}</dd>
                <dd className="text-[12px] text-[#8FA3C7]">{v}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Stage-Right 3D Diorama Centerpiece (cols 7–12) */}
        <motion.div
          style={reduce ? undefined : { x: fgX, y: fgY }}
          initial={{ opacity: 0, y: 24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 1.0, ease: easeOutExpo, delay: 0.1 }}
          className="gpu relative z-20 flex flex-col items-center lg:col-span-6"
        >
          {/* Ambient glow behind Soundbox */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 size-[360px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(0,186,242,0.34),transparent_72%)] sm:size-[460px]"
          />

          <img
            src="/art/hero-soundbox.png"
            alt="Paytm AI Soundbox smart speaker diorama with pooled beverage crates"
            loading="eager"
            className="relative z-20 w-full max-w-[440px] select-none object-contain drop-shadow-[0_32px_48px_rgba(0,0,0,0.65)] lg:max-w-[500px]"
          />

          {/* Compact tactile status ledger anchored cleanly below Soundbox (zero text-art collision) */}
          <div className="relative z-30 -mt-3 flex w-full max-w-[420px] items-center justify-between gap-4 rounded-2xl border border-white/15 bg-[#06122B]/90 px-4 py-3 backdrop-blur-xl shadow-[0_20px_50px_-15px_rgba(0,0,0,0.85)]">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#7CE0FF]">Cola 2L · Marol Pool</p>
              <p className="mt-0.5 text-[14px] font-semibold text-white">40 / 40 cases · 6% off</p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#00E589]/15 px-3 py-1 font-mono text-[11px] font-bold text-[#00E589]">
              <span className="size-1.5 rounded-full bg-[#00E589]" />
              ESCROW LOCKED
            </span>
          </div>
        </motion.div>
      </div>

      <TelegramBotModal open={tgOpen} onClose={() => setTgOpen(false)} />
    </section>
  );
}
