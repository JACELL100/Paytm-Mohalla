"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, ChevronDown, Radio, ShieldCheck, Sparkles, Volume2 } from "lucide-react";
import { easeOutExpo } from "@/lib/motion";
import { MohallaVisual } from "./MohallaVisual";

const rise = (delay: number) => ({
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.85, ease: easeOutExpo, delay },
});

const WAVE_BARS = [0.45, 0.9, 0.65, 1, 0.55, 0.85, 0.4, 0.75, 0.5];

export function Hero() {
  return (
    <section className="relative overflow-hidden pb-20 pt-24 sm:pt-28 lg:pb-28 lg:pt-32">
      {/* Paytm-signature atmospheric backdrop: GPU-static radial glows + subtle blueprint grid */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div
          className="absolute inset-0 opacity-[0.42] dark:opacity-[0.18]"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, rgba(0,41,112,0.14) 1px, transparent 0)",
            backgroundSize: "24px 24px",
            maskImage: "radial-gradient(ellipse 80% 70% at 50% 30%, black 35%, transparent 100%)",
          }}
        />
        <div className="absolute -top-44 left-1/2 h-[540px] w-[1040px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(0,186,242,0.18),transparent)]" />
        <div className="absolute right-[-8%] top-28 h-[440px] w-[520px] rounded-full bg-[radial-gradient(closest-side,rgba(0,41,112,0.12),transparent)]" />
      </div>

      <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 sm:px-8 lg:grid-cols-[1.02fr_1fr] lg:gap-12">
        <div>
          {/* Paytm for Business × Mohalla Pill */}
          <motion.div {...rise(0)} className="inline-flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full bg-surface px-3.5 py-1.5 text-[12.5px] font-semibold text-navy hairline shadow-[var(--shadow-soft)] dark:text-white">
              <span className="relative flex size-2">
                <span className="absolute inset-0 animate-ping rounded-full bg-brand opacity-75" />
                <span className="relative size-2 rounded-full bg-brand" />
              </span>
              <span>
                Pay<span className="text-brand">tm</span> for Business · AI Soundbox Skill
              </span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2.5 py-1 text-[11.5px] font-semibold text-ok">
              <Sparkles className="size-3" /> Live on Sepolia
            </span>
          </motion.div>

          <motion.h1
            {...rise(0.06)}
            className="mt-5 text-balance text-[38px] font-bold leading-[1.02] tracking-[-0.045em] text-ink sm:text-[54px] lg:text-[62px]"
          >
            One kirana is small.{" "}
            <span className="bg-[linear-gradient(125deg,#002970_0%,#0077D4_45%,#00BAF2_100%)] bg-clip-text text-transparent dark:bg-[linear-gradient(125deg,#FFFFFF_0%,#5FD6FF_55%,#00BAF2_100%)]">
              Fifty kiranas buy like a chain.
            </span>
          </motion.h1>

          <motion.p {...rise(0.12)} className="mt-5 max-w-xl text-pretty text-[16.5px] leading-relaxed text-ink-2 sm:text-[18px]">
            Mohalla turns neighbouring Paytm merchants into one bulk buyer. AI forecasts street demand, pools ≥5 shops to
            unlock distributor discount slabs, and locks money in escrow until Delivery QR scan.
          </motion.p>

          {/* Interactive-style Paytm Soundbox Voice Strip */}
          <motion.div
            {...rise(0.17)}
            className="mt-5 flex items-center gap-3 rounded-2xl bg-gradient-to-r from-[#002970] via-[#003b99] to-[#005bb5] p-3 text-white shadow-[0_14px_34px_-14px_rgba(0,41,112,0.75)]"
          >
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/12 ring-1 ring-white/20">
              <Volume2 className="size-5 text-[#22c6ff]" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#7ce0ff]">
                  Paytm AI Soundbox
                </span>
                <span className="text-[10.5px] text-white/60">· Hindi Voice Commit</span>
              </div>
              <p lang="hi" className="lang-hi truncate text-[13.5px] font-medium text-white">
                “रमेश जी, 40 केस कोला पूल 6% छूट पर खुला है — हाँ बोलें!”
              </p>
            </div>
            {/* 60fps GPU-composited scaleY soundwave */}
            <div aria-hidden className="flex h-6 items-center gap-[3px] pr-1">
              {WAVE_BARS.map((h, idx) => (
                <motion.span
                  key={idx}
                  className="w-[3px] origin-center rounded-full bg-[#22c6ff]"
                  style={{ height: 22 }}
                  animate={{ scaleY: [h * 0.45, h, h * 0.35, h * 0.85] }}
                  transition={{
                    duration: 1.1 + (idx % 3) * 0.2,
                    repeat: Infinity,
                    repeatType: "mirror",
                    ease: "easeInOut",
                    delay: idx * 0.08,
                  }}
                />
              ))}
            </div>
          </motion.div>

          {/* CTAs */}
          <motion.div {...rise(0.22)} className="mt-7 flex flex-wrap items-center gap-3">
            <motion.span whileTap={{ scale: 0.97 }} whileHover={{ y: -1.5 }} className="inline-flex">
              <Link
                href="/login"
                className="group inline-flex h-12 items-center gap-2 rounded-2xl bg-navy px-6 text-[15px] font-semibold text-white shadow-[0_1px_0_rgba(255,255,255,0.18)_inset,0_16px_34px_-12px_rgba(0,41,112,0.75)] transition-colors hover:bg-navy-2"
              >
                Open the live demo
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </motion.span>
            <motion.span whileTap={{ scale: 0.97 }} className="inline-flex">
              <a
                href="#how"
                className="inline-flex h-12 items-center gap-1.5 rounded-2xl bg-surface px-5 text-[15px] font-medium text-ink hairline shadow-[var(--shadow-soft)] transition-colors hover:bg-surface-2"
              >
                How it works <ChevronDown className="size-4 text-ink-3" aria-hidden />
              </a>
            </motion.span>
          </motion.div>

          {/* Metrics strip */}
          <motion.dl {...rise(0.28)} className="mt-10 grid max-w-md grid-cols-3 gap-5 border-t border-line pt-6">
            {[
              ["4–6%", "slab discount unlocked"],
              ["₹0", "gas paid by merchants"],
              ["≥5", "shops per pool, always"],
            ].map(([k, v]) => (
              <div key={v}>
                <dt className="sr-only">{v}</dt>
                <dd className="tabular text-[24px] font-bold tracking-[-0.03em] text-ink">{k}</dd>
                <dd className="mt-0.5 text-[12px] leading-snug text-ink-3">{v}</dd>
              </div>
            ))}
          </motion.dl>
        </div>

        {/* Right Column: Live 60fps Marol Street Canvas + Paytm Soundbox & Escrow Floating HUDs */}
        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 1.0, ease: easeOutExpo, delay: 0.14 }}
          className="relative"
        >
          <MohallaVisual />

          {/* Floating Paytm Soundbox Pill (top-left) */}
          <motion.div
            animate={{ y: [0, -5, 0] }}
            transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut" }}
            className="pointer-events-none absolute -left-2 -top-3 hidden items-center gap-2 rounded-2xl bg-surface/92 px-3 py-2 backdrop-blur-md hairline shadow-[var(--shadow-lift)] sm:flex"
          >
            <span className="grid size-7 place-items-center rounded-xl bg-brand-soft text-brand-ink">
              <Radio className="size-4" />
            </span>
            <div>
              <p className="text-[11px] font-semibold leading-none text-ink">Marol H3 Cluster</p>
              <p className="mt-0.5 text-[10.5px] text-ink-3">44 Paytm kiranas live</p>
            </div>
          </motion.div>

          {/* Floating Escrow & Trust Pill (bottom-left) */}
          <motion.div
            animate={{ y: [0, 5, 0] }}
            transition={{ duration: 6.2, repeat: Infinity, ease: "easeInOut", delay: 0.6 }}
            className="pointer-events-none absolute -bottom-3 left-4 hidden items-center gap-2 rounded-2xl bg-navy px-3.5 py-2 text-white shadow-[0_14px_30px_-10px_rgba(0,41,112,0.7)] sm:flex"
          >
            <ShieldCheck className="size-4 text-[#22c6ff]" />
            <span className="text-[11.5px] font-medium">
              All-or-nothing escrow · <span className="font-semibold text-[#7ce0ff]">1% Paytm fee</span>
            </span>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
