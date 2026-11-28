"use client";

import { motion } from "motion/react";
import { Percent, Landmark, Megaphone, Radio } from "lucide-react";
import { easeOutExpo } from "@/lib/motion";
import { MohallaVisual } from "./MohallaVisual";

const MODEL = [
  { icon: Percent, title: "1–2% fee on pooled GMV", body: "Paid by the distributor — who gets guaranteed escrow payout and larger drops per route." },
  { icon: Landmark, title: "Pool Credit distribution", body: "Short-tenor working capital repaid automatically from daily Paytm settlements." },
  { icon: Megaphone, title: "Brand schemes", body: "FMCG brands place bulk schemes directly in front of ready-to-buy neighbourhood pools." },
  { icon: Radio, title: "AI Soundbox retention", body: "Turns the counter Soundbox from a passive payment chime into an active buying assistant." },
];

const ROWS: [string, string, string?][] = [
  ["Pool size", "40 cases × ₹1,500"],
  ["Pooled GMV", "₹60,000"],
  ["Shops' saving (6% slab)", "₹3,600", "shared across 12 shops"],
  ["Paytm fee (1%)", "₹600", "+ lending fee on financed share"],
];

export function ForPaytm() {
  return (
    <section id="paytm" className="dark scroll-mt-24 bg-[#040B1A] py-24 text-white sm:py-32">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-2 font-mono text-[11.5px] font-semibold uppercase tracking-[0.14em] text-[#52DCFF]">
            <span className="h-px w-5 bg-[#00BAF2]" />
            Built for Paytm
          </p>
          <h2 className="font-display mt-4 text-balance text-[34px] font-bold leading-[1.04] tracking-[-0.035em] text-white sm:text-[48px]">
            Only <span className="text-white">Pay<span className="text-[#00BAF2]">tm</span></span> sees the whole street.
          </h2>
          <p className="mt-4 text-[17px] leading-relaxed text-[#9DB0D1]">
            Live Marol street simulation below: 44 Paytm merchants pulsing with festival demand, streaming cases into one
            escrow pool to unlock the distributor slab.
          </p>
        </div>

        {/* Live 60fps Canvas Network + Unit Economics Ledger */}
        <div className="mt-12 grid items-center gap-10 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-7">
            <MohallaVisual />
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-[28px] border border-[#00BAF2]/25 bg-gradient-to-br from-[#002E7A] via-[#031946] to-[#040B1A] p-7 shadow-[0_28px_70px_-20px_rgba(0,186,242,0.3)]">
              <p className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 font-mono text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#7CE0FF]">
                <span className="size-1.5 rounded-full bg-[#00E589]" />
                Unit Economics · 1 Pool
              </p>
              <h3 className="font-display mt-4 text-[22px] font-bold">One pool, in numbers</h3>
              <dl className="mt-5 divide-y divide-white/10">
                {ROWS.map(([k, v, note]) => (
                  <div key={k} className="flex items-baseline justify-between gap-4 py-3">
                    <dt className="text-[13.5px] text-white/75">
                      {k}
                      {note && <span className="block text-[11.5px] text-white/45">{note}</span>}
                    </dt>
                    <dd className="tabular font-display shrink-0 text-[18px] font-bold text-white">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {MODEL.map((m, i) => (
                <motion.div
                  key={m.title}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.6, ease: easeOutExpo, delay: i * 0.06 }}
                  className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"
                >
                  <m.icon className="size-4 text-[#00BAF2]" aria-hidden />
                  <h4 className="mt-2.5 text-[14.5px] font-semibold text-white">{m.title}</h4>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-[#9DB0D1]">{m.body}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
