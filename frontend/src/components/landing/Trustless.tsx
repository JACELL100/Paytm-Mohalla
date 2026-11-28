"use client";

import { motion } from "motion/react";
import { Lock, Fuel, EyeOff, Check, RotateCcw } from "lucide-react";
import { easeOutExpo } from "@/lib/motion";
import { Eyebrow, Reveal } from "./Reveal";

const PILLARS = [
  {
    icon: Lock,
    tag: "SMART CONTRACT",
    title: "All-or-nothing escrow",
    body: "Matches how slab schemes work. Money is pooled in a smart contract that even Paytm can’t move without the shop’s signature. Miss the target, and everyone gets every rupee back.",
  },
  {
    icon: Fuel,
    tag: "RELAYER PAID",
    title: "Gasless. Crypto-free.",
    body: "Merchants sign off-chain (EIP-712); one operator wallet relays and pays all gas. The shopkeeper sees rupees, a confirm button and a receipt — never a wallet.",
  },
  {
    icon: EyeOff,
    tag: "DPDP COMPLIANT",
    title: "Private by design",
    body: "A pool only exists with 5 or more shops. Members see totals, never another shop’s name or sales. Data use is consented, in line with the DPDP Act.",
  },
];

const STATES = [
  { label: "Open", sub: "Shops commit", tone: "bg-[#00BAF2]/20 text-[#38D9FF] border border-[#00BAF2]/40" },
  { label: "Funded", sub: "Target reached", tone: "bg-[#002970] text-white border border-[#38D9FF]/40" },
  { label: "Delivered", sub: "Paid per scan", tone: "bg-[#00E589] text-[#020612]" },
];

export function Trustless() {
  return (
    <section id="trust" className="scroll-mt-24 border-t border-white/6 bg-[#03091B] py-24 sm:py-32">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <Reveal className="max-w-2xl">
          <Eyebrow>Escrow Protocol · Zero Custody Risk</Eyebrow>
          <h2 className="font-display mt-4 text-balance text-[34px] font-bold leading-[1.03] tracking-[-0.035em] text-white sm:text-[48px]">
            Fifty strangers can buy together <span className="text-[#64789C]">— because nobody has to trust anybody.</span>
          </h2>
        </Reveal>

        {/* Vault State Machine */}
        <Reveal delay={0.1} className="hud-panel mt-14 rounded-[28px] p-6 sm:p-10">
          <div className="flex flex-col items-stretch gap-4 md:flex-row md:items-center">
            {STATES.map((s, i) => (
              <div key={s.label} className="flex flex-1 flex-col items-stretch gap-4 md:flex-row md:items-center">
                <motion.div
                  initial={{ opacity: 0, scale: 0.92 }}
                  whileInView={{ opacity: 1, scale: 1 }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.2 + i * 0.22, type: "spring", stiffness: 300, damping: 22 }}
                  className="flex items-center gap-3.5 rounded-2xl border border-white/10 bg-[#050E24] p-4 md:flex-1"
                >
                  <span className={`grid size-10 place-items-center rounded-xl font-mono text-[13px] font-bold ${s.tone}`}>
                    0{i + 1}
                  </span>
                  <div>
                    <p className="text-[15.5px] font-semibold text-white">{s.label}</p>
                    <p className="font-mono text-[11.5px] text-[#7C91B8]">{s.sub}</p>
                  </div>
                </motion.div>
                {i < STATES.length - 1 && (
                  <div className="relative mx-auto h-8 w-px overflow-hidden bg-white/12 md:mx-0 md:h-[2px] md:w-12" aria-hidden>
                    <motion.span
                      className="absolute left-0 top-0 size-full bg-gradient-to-r from-[#00BAF2] to-[#00E589]"
                      initial={{ scaleX: 0, scaleY: 0 }}
                      whileInView={{ scaleX: 1, scaleY: 1 }}
                      viewport={{ once: true }}
                      transition={{ delay: 0.4 + i * 0.22, duration: 0.5, ease: easeOutExpo }}
                      style={{ originX: 0, originY: 0 }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="mt-5 flex items-center gap-2.5 rounded-2xl border border-[#00BAF2]/20 bg-[#002970]/30 px-4 py-3 text-[13.5px] text-[#A6B8D8]">
            <RotateCcw className="size-4 shrink-0 text-[#38D9FF]" aria-hidden />
            Deadline passes before the target, or the distributor never delivers? <b className="font-semibold text-white">Automatic full refund.</b>
          </div>
        </Reveal>

        <div className="mt-6 grid gap-5 md:grid-cols-3">
          {PILLARS.map((p, i) => (
            <motion.article
              key={p.title}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "0px 0px -10% 0px" }}
              transition={{ duration: 0.8, ease: easeOutExpo, delay: i * 0.08 }}
              whileHover={{ y: -4 }}
              className="hud-panel rounded-[26px] p-7 transition-all duration-300 hover:shadow-[0_24px_60px_-20px_rgba(0,186,242,0.3)]"
            >
              <div className="flex items-center justify-between">
                <span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-[#00BAF2] to-[#0055C4] text-[#020612]">
                  <p.icon className="size-5" aria-hidden />
                </span>
                <span className="font-mono text-[10px] font-semibold tracking-[0.12em] text-[#52DCFF]">{p.tag}</span>
              </div>
              <h3 className="mt-6 text-[18px] font-semibold tracking-[-0.02em] text-white">{p.title}</h3>
              <p className="mt-2 text-[14.5px] leading-relaxed text-[#9DB0D1]">{p.body}</p>
            </motion.article>
          ))}
        </div>

        <Reveal delay={0.1} className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-[#7C91B8]">
          {["Verified contracts on Etherscan", "1% fee visible on-chain", "Signatures, not custody", "Refunds are permissionless"].map((t) => (
            <span key={t} className="inline-flex items-center gap-1.5">
              <Check className="size-3.5 text-[#00E589]" aria-hidden /> {t}
            </span>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
