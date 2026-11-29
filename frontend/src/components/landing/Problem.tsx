"use client";

import { motion } from "motion/react";
import { NumberTicker } from "@/components/ui/primitives";
import { easeOutExpo } from "@/lib/motion";

const LEDGER = [
  {
    value: 46,
    format: (n: number) => `~${Math.round(n)}%`,
    title: "Quick commerce is pulling buyers away",
    body: "Shoppers buying less from neighbourhood kiranas because dark stores get bulk distributor rates.",
    bar: 46,
    color: "#E5484D",
  },
  {
    value: 6,
    format: (n: number) => `${Math.round(n)}%`,
    title: "Small lots never reach the slab",
    body: "A solo shop buying 4–6 cases pays full rate, while a 40-case order unlocks the distributor's top scheme.",
    bar: 78,
    color: "#00BAF2",
  },
  {
    value: 30,
    format: (n: number) => `${Math.round(n)}+ days`,
    title: "No formal credit trail",
    body: "Distributors demand cash upfront because small shops lack verifiable repayment history.",
    bar: 62,
    color: "#002970",
  },
];

export function Problem() {
  return (
    <section id="problem" className="relative isolate scroll-mt-24 overflow-hidden bg-[#F7F9FC] py-24 text-[#0B1220] sm:py-32">
      {/* Background plate: high-key alabaster Mumbai street corner fading into clean ledger space */}
      <img
        src="/art/problem-bg.webp"
        alt=""
        role="presentation"
        loading="lazy"
        className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover object-left opacity-100"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1] bg-[linear-gradient(90deg,transparent_0%,rgba(247,249,252,0.16)_36%,rgba(247,249,252,0.82)_62%,rgba(247,249,252,0.95)_100%)] max-lg:bg-[linear-gradient(180deg,transparent_0%,rgba(247,249,252,0.78)_48%,rgba(247,249,252,0.96)_100%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-[2] h-20 bg-gradient-to-b from-[#F7F9FC] to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] h-20 bg-gradient-to-t from-[#F7F9FC] to-transparent"
      />

      <div className="relative z-10 mx-auto grid max-w-6xl items-center gap-14 px-5 sm:px-8 lg:grid-cols-12 lg:gap-12">
        {/* Left: Sculpted 3D Kirana Cluster Diorama */}
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.12 }}
          transition={{ duration: 0.85, ease: easeOutExpo }}
          className="relative lg:col-span-6"
        >
          <div className="relative overflow-hidden rounded-[32px] bg-white/80 p-6 ring-1 ring-[#0B1220]/10 backdrop-blur-md shadow-[0_28px_70px_-24px_rgba(0,41,112,0.16)] sm:p-10">
            <img
              src="/art/kirana-cluster.png"
              alt="Three miniature Mumbai kirana stores linked by glowing cyan pooled-buying arcs"
              loading="lazy"
              className="mx-auto w-full max-w-[480px] object-contain drop-shadow-[0_24px_38px_rgba(0,41,112,0.18)]"
            />
            <div className="mt-4 flex items-center justify-between border-t border-[#0B1220]/8 pt-4 text-[12px] text-[#4A5468]">
              <span className="font-mono font-semibold uppercase tracking-[0.1em] text-[#002970]">
                Marol Street Cluster
              </span>
              <span>12+ shops pooling into 1 order</span>
            </div>
          </div>
        </motion.div>

        {/* Right: Editorial Thesis & Swiss Ledger */}
        <div className="lg:col-span-6">
          <p className="inline-flex items-center gap-2 font-mono text-[11.5px] font-semibold uppercase tracking-[0.14em] text-[#0077B6]">
            <span className="h-px w-5 bg-[#00BAF2]" />
            Why Kiranas Lose Today
          </p>
          <h2 className="font-display mt-4 text-balance text-[34px] font-bold leading-[1.04] tracking-[-0.035em] text-[#0B1220] sm:text-[46px]">
            Buying alone costs every street <span className="text-[#0077B6]">its margin.</span>
          </h2>
          <p className="mt-4 text-[16.5px] leading-relaxed text-[#4A5468]">
            Ramesh stocks by gut feel in small lots at full price — while the supermarket down the road buys the exact same cola 6% cheaper.
          </p>

          <dl className="mt-10 divide-y divide-[#0B1220]/10 border-y border-[#0B1220]/10">
            {LEDGER.map((row, idx) => (
              <motion.div
                key={row.title}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.65, ease: easeOutExpo, delay: idx * 0.08 }}
                className="grid grid-cols-[110px_1fr] items-baseline gap-4 py-5 sm:grid-cols-[136px_1fr]"
              >
                <dt className="font-display tabular text-[32px] font-bold leading-none tracking-[-0.03em] text-[#002970] sm:text-[38px]">
                  <NumberTicker value={row.value} from={0} format={row.format} duration={1.3} />
                </dt>
                <dd>
                  <p className="text-[16px] font-semibold text-[#0B1220]">{row.title}</p>
                  <p className="mt-1 text-[14px] leading-relaxed text-[#4A5468]">{row.body}</p>
                  <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#0B1220]/8">
                    <motion.div
                      className="h-full origin-left rounded-full"
                      style={{ backgroundColor: row.color }}
                      initial={{ scaleX: 0 }}
                      whileInView={{ scaleX: row.bar / 100 }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.9, ease: easeOutExpo, delay: 0.15 + idx * 0.08 }}
                    />
                  </div>
                </dd>
              </motion.div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
