"use client";

import { motion } from "motion/react";
import { Check, EyeOff, Fuel, Lock, RotateCcw } from "lucide-react";
import { easeOutExpo } from "@/lib/motion";

const STATES = [
  { num: "01", label: "Open", sub: "Shops commit cases", tone: "bg-[#00BAF2]/15 text-[#0077B6]" },
  { num: "02", label: "Funded", sub: "40-case slab locked", tone: "bg-[#002970] text-white" },
  { num: "03", label: "Delivered", sub: "QR scan releases payout", tone: "bg-[#12A150] text-white" },
];

const PILLARS = [
  {
    icon: Lock,
    title: "All-or-nothing escrow",
    body: "Money sits in a smart contract even Paytm cannot move without the shop's EIP-712 signature. Miss the target, and every rupee refunds.",
  },
  {
    icon: Fuel,
    title: "Gasless & crypto-free",
    body: "Paytm's relayer pays gas in the background. Shopkeepers see rupees, Hindi voice confirmation, and a receipt — never a wallet.",
  },
  {
    icon: EyeOff,
    title: "Private by design",
    body: "Pools require at least 5 shops. No merchant ever sees another shop's sales volume or identity.",
  },
];

export function Trustless() {
  return (
    <section id="trust" className="relative isolate scroll-mt-24 overflow-hidden bg-[#F7F9FC] py-24 text-[#0B1220] sm:py-32">
      {/* Background plate: architectural platinum & cyan vault relief */}
      <img
        src="/art/trust-bg.webp"
        alt=""
        role="presentation"
        loading="lazy"
        className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover object-right opacity-100"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1] bg-[linear-gradient(90deg,rgba(247,249,252,0.94)_0%,rgba(247,249,252,0.78)_44%,rgba(247,249,252,0.08)_72%,transparent_100%)] max-lg:bg-[linear-gradient(180deg,rgba(247,249,252,0.94)_0%,rgba(247,249,252,0.82)_55%,rgba(247,249,252,0.22)_100%)]"
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-[2] h-16 bg-gradient-to-b from-[#F7F9FC] to-transparent" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] h-16 bg-gradient-to-t from-[#F7F9FC] to-transparent" />

      <div className="relative z-10 mx-auto max-w-6xl px-5 sm:px-8">
        <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-14">
          {/* Left: Escrow State Machine + Architectural Pillars */}
          <div className="lg:col-span-7">
            <p className="inline-flex items-center gap-2 font-mono text-[11.5px] font-semibold uppercase tracking-[0.14em] text-[#0077B6]">
              <span className="h-px w-5 bg-[#00BAF2]" />
              Trustless by Design
            </p>
            <h2 className="font-display mt-4 text-balance text-[34px] font-bold leading-[1.04] tracking-[-0.035em] text-[#0B1220] sm:text-[46px]">
              Fifty strangers buy together <span className="text-[#6B7689]">without trusting each other.</span>
            </h2>

            {/* 3-Step Escrow Flow */}
            <div className="mt-10 grid gap-3 sm:grid-cols-3">
              {STATES.map((s, i) => (
                <motion.div
                  key={s.label}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.65, ease: easeOutExpo, delay: i * 0.1 }}
                  className="rounded-2xl bg-white p-4 ring-1 ring-[#0B1220]/8 shadow-[0_6px_20px_-10px_rgba(11,18,32,0.12)]"
                >
                  <span className={`inline-flex rounded-lg px-2 py-0.5 font-mono text-[11px] font-bold ${s.tone}`}>
                    {s.num}
                  </span>
                  <p className="mt-3 text-[16px] font-semibold text-[#0B1220]">{s.label}</p>
                  <p className="mt-0.5 text-[12.5px] text-[#4A5468]">{s.sub}</p>
                </motion.div>
              ))}
            </div>

            <div className="mt-4 flex items-center gap-2.5 rounded-2xl bg-[#EBF4FB] px-4 py-3 text-[13.5px] text-[#002970]">
              <RotateCcw className="size-4 shrink-0 text-[#0077B6]" aria-hidden />
              Deadline missed or non-delivery? <b className="font-semibold">Automatic 100% refund on-chain.</b>
            </div>

            <div className="mt-8 divide-y divide-[#0B1220]/10 border-t border-[#0B1220]/10">
              {PILLARS.map((p) => (
                <div key={p.title} className="flex items-start gap-4 py-4">
                  <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-[#002970] text-white">
                    <p.icon className="size-4" aria-hidden />
                  </span>
                  <div>
                    <h3 className="text-[16px] font-semibold text-[#0B1220]">{p.title}</h3>
                    <p className="mt-1 text-[14px] leading-relaxed text-[#4A5468]">{p.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right: Sculpted 3D Escrow Vault + QR Pass Diorama */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 20 }}
            whileInView={{ opacity: 1, scale: 1, y: 0 }}
            viewport={{ once: true, amount: 0.12 }}
            transition={{ duration: 0.85, ease: easeOutExpo }}
            className="lg:col-span-5"
          >
            <div className="relative overflow-hidden rounded-[32px] bg-white/80 p-8 ring-1 ring-[#0B1220]/10 backdrop-blur-md shadow-[0_28px_70px_-24px_rgba(0,41,112,0.18)]">
              <img
                src="/art/escrow-vault.png"
                alt="3D Escrow Vault cube with emerald verified shield and floating Delivery QR pass"
                loading="lazy"
                className="mx-auto w-full max-w-[360px] object-contain drop-shadow-[0_28px_42px_rgba(0,41,112,0.22)]"
              />
              <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-[#0B1220]/8 pt-4 text-[12px] text-[#4A5468]">
                <span className="inline-flex items-center gap-1.5">
                  <Check className="size-3.5 text-[#12A150]" /> Sepolia verified
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="size-3.5 text-[#12A150]" /> 1% on-chain fee
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="size-3.5 text-[#12A150]" /> EAS Trust Score
                </span>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
