"use client";

import { motion, useReducedMotion } from "motion/react";
import { Reveal } from "./Reveal";

const STACK = [
  "Next.js 16",
  "FastAPI",
  "Supabase Mumbai",
  "Groq · gpt-oss-120b",
  "Whisper large-v3",
  "Chronos-2",
  "Telegram Bot API",
  "Uber H3",
  "Solidity · Foundry",
  "Ethereum Sepolia",
  "EAS Attestations",
  "Leaflet · OSM",
  "Open-Meteo",
];

function Pill({ t }: { t: string }) {
  return (
    <span className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-[#00BAF2]/20 bg-[#06112B] px-5 font-mono text-[13px] font-medium text-[#9DB0D1]">
      <span className="size-1.5 rounded-full bg-[#00BAF2]" />
      {t}
    </span>
  );
}

export function TechStrip() {
  const reduce = useReducedMotion();
  return (
    <section aria-label="Technology" className="dark relative isolate overflow-hidden border-y border-white/8 bg-[#030817] py-14 text-white">
      <img
        src="/art/distributor-bg.webp"
        alt=""
        role="presentation"
        loading="lazy"
        className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover opacity-20"
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[1] bg-[#030817]/75" />
      <Reveal className="relative z-10 mx-auto max-w-6xl px-5 text-center sm:px-8">
        <p className="font-mono text-[12px] font-semibold uppercase tracking-[0.14em] text-[#52DCFF]">
          Open Models · Open Rails · Real Telemetry
        </p>
        <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-[#9DB0D1]">
          Grounded in open data: real shop locations from OpenStreetMap, real Mumbai weather from Open-Meteo, and festival calendars from <span className="font-mono text-[13px] text-white">holidays</span>.
        </p>
      </Reveal>
      {reduce ? (
        <div className="relative z-10 mx-auto mt-8 flex max-w-5xl flex-wrap justify-center gap-2.5 px-5">
          {STACK.map((t) => (
            <Pill key={t} t={t} />
          ))}
        </div>
      ) : (
        <div className="relative z-10 mt-8 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]">
          <motion.div
            className="flex w-max gap-2.5 pr-2.5"
            animate={{ x: ["0%", "-50%"] }}
            transition={{ duration: 36, repeat: Infinity, ease: "linear" }}
          >
            {[...STACK, ...STACK].map((t, i) => (
              <Pill key={`${t}-${i}`} t={t} />
            ))}
          </motion.div>
        </div>
      )}
    </section>
  );
}
