"use client";

import { motion } from "motion/react";
import { ShoppingBag, Layers, HandCoins } from "lucide-react";
import { NumberTicker } from "@/components/ui/primitives";
import { easeOutExpo } from "@/lib/motion";
import { Eyebrow, Reveal } from "./Reveal";

function QuickCommerceGraphic() {
  return (
    <svg viewBox="0 0 240 54" className="mt-5 h-[54px] w-full overflow-visible" aria-hidden>
      <text x="0" y="13" className="fill-[#7C91B8] text-[10px] font-mono">DARK STORE SLAB RATE</text>
      <rect x="0" y="19" width="240" height="7" rx="3.5" fill="rgba(255,255,255,0.07)" />
      <motion.rect
        x="0"
        y="19"
        height="7"
        rx="3.5"
        fill="#00BAF2"
        initial={{ width: 0 }}
        whileInView={{ width: 214 }}
        viewport={{ once: true }}
        transition={{ duration: 1.0, ease: easeOutExpo, delay: 0.15 }}
      />
      <text x="0" y="40" className="fill-[#7C91B8] text-[10px] font-mono">SOLO KIRANA SHARE</text>
      <rect x="0" y="45" width="240" height="7" rx="3.5" fill="rgba(255,255,255,0.07)" />
      <motion.rect
        x="0"
        y="45"
        height="7"
        rx="3.5"
        fill="#FF5C6C"
        initial={{ width: 0 }}
        whileInView={{ width: 112 }}
        viewport={{ once: true }}
        transition={{ duration: 1.0, ease: easeOutExpo, delay: 0.3 }}
      />
    </svg>
  );
}

function SlabStairGraphic() {
  const bars = [
    { x: 0, h: 14, label: "4 cs · 0%", fill: "#33476B" },
    { x: 82, h: 26, label: "20 cs · 3%", fill: "#00BAF2" },
    { x: 164, h: 40, label: "40 cs · 6%", fill: "#00E589" },
  ];
  return (
    <svg viewBox="0 0 240 54" className="mt-5 h-[54px] w-full overflow-visible" aria-hidden>
      {bars.map((b, idx) => (
        <g key={b.label}>
          <motion.rect
            x={b.x}
            y={42 - b.h}
            width="74"
            height={b.h}
            rx="6"
            fill={b.fill}
            initial={{ scaleY: 0 }}
            whileInView={{ scaleY: 1 }}
            viewport={{ once: true }}
            style={{ transformOrigin: `${b.x + 37}px 42px` }}
            transition={{ duration: 0.7, ease: easeOutExpo, delay: 0.12 * idx }}
          />
          <text x={b.x + 37} y="53" textAnchor="middle" className="fill-[#9DB0D1] text-[9.5px] font-mono">
            {b.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

function CreditFlowGraphic() {
  return (
    <svg viewBox="0 0 240 54" className="mt-5 h-[54px] w-full overflow-visible" aria-hidden>
      <line x1="16" y1="22" x2="224" y2="22" stroke="rgba(255,255,255,0.14)" strokeWidth="2" strokeDasharray="4 4" />
      <motion.line
        x1="16"
        y1="22"
        x2="224"
        y2="22"
        stroke="#00BAF2"
        strokeWidth="2.5"
        strokeLinecap="round"
        initial={{ pathLength: 0 }}
        whileInView={{ pathLength: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 1.1, ease: easeOutExpo, delay: 0.2 }}
      />
      {[
        { cx: 16, label: "Cash upfront", color: "#FF5C6C" },
        { cx: 120, label: "Escrow lock", color: "#00BAF2" },
        { cx: 224, label: "Trust Score", color: "#00E589" },
      ].map((n) => (
        <g key={n.label}>
          <circle cx={n.cx} cy="22" r="6" fill={n.color} />
          <circle cx={n.cx} cy="22" r="2.5" fill="#020612" />
          <text x={n.cx} y="44" textAnchor={n.cx === 16 ? "start" : n.cx === 224 ? "end" : "middle"} className="fill-[#9DB0D1] text-[9.5px] font-mono">
            {n.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

const CARDS = [
  {
    icon: ShoppingBag,
    code: "THREAT // 01",
    value: 46,
    format: (n: number) => `~${Math.round(n)}%`,
    title: "Quick commerce is squeezing kiranas",
    body: "Of quick-commerce shoppers say they now buy less from their neighbourhood kirana.",
    note: "Directional · industry survey",
    Graphic: QuickCommerceGraphic,
  },
  {
    icon: Layers,
    code: "THREAT // 02",
    value: 6,
    format: (n: number) => `${Math.round(n)}%`,
    title: "Small lots miss the slab",
    body: "Distributor schemes reward volume. A shop buying 6 cases never reaches the 40-case slab a chain store gets every week.",
    note: "Typical FMCG slab at 40 cases",
    Graphic: SlabStairGraphic,
  },
  {
    icon: HandCoins,
    code: "THREAT // 03",
    value: 30,
    format: (n: number) => `${Math.round(n)}+ days`,
    title: "Distributors fear non-payment",
    body: "Chasing dues from dozens of small shops is costly, so distributors price in the risk and ration credit.",
    note: "Directional · typical credit cycle",
    Graphic: CreditFlowGraphic,
  },
];

export function Problem() {
  return (
    <section id="problem" className="relative scroll-mt-24 border-t border-white/6 bg-[#030817] py-24 sm:py-32">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <Reveal className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-end">
          <div>
            <Eyebrow>Market Telemetry · Why Kiranas Lose</Eyebrow>
            <h2 className="font-display mt-4 text-balance text-[34px] font-bold leading-[1.03] tracking-[-0.035em] text-white sm:text-[48px]">
              India’s ~1.3 crore kiranas buy alone. <span className="text-[#64789C]">So they pay more.</span>
            </h2>
          </div>
          <p className="text-[16px] leading-relaxed text-[#9DB0D1]">
            Ramesh runs a general store in Marol. He orders by gut feel, in small lots, at full price — while the
            supermarket down the road buys the same cola 6% cheaper.
          </p>
        </Reveal>

        <div className="mt-14 grid gap-5 md:grid-cols-3">
          {CARDS.map((c, i) => (
            <motion.article
              key={c.title}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "0px 0px -10% 0px" }}
              transition={{ duration: 0.8, ease: easeOutExpo, delay: i * 0.08 }}
              whileHover={{ y: -4 }}
              className="hud-panel group relative flex flex-col overflow-hidden rounded-[26px] p-7 transition-all duration-300 hover:shadow-[0_24px_60px_-20px_rgba(0,186,242,0.35)]"
            >
              <span aria-hidden className="pointer-events-none absolute right-0 top-0 h-24 w-24 bg-[radial-gradient(circle_at_top_right,rgba(0,186,242,0.16),transparent_70%)]" />
              <div className="flex items-center justify-between">
                <span className="grid size-10 place-items-center rounded-xl border border-[#00BAF2]/30 bg-[#00BAF2]/12 text-[#38D9FF]">
                  <c.icon className="size-5" aria-hidden />
                </span>
                <span className="font-mono text-[10.5px] font-semibold tracking-[0.12em] text-[#52DCFF]">
                  {c.code}
                </span>
              </div>
              <p className="font-display mt-6 text-[50px] font-bold leading-none tracking-[-0.04em] text-white">
                <NumberTicker value={c.value} from={0} format={c.format} duration={1.4} />
              </p>
              <h3 className="mt-3 text-[17.5px] font-semibold tracking-[-0.015em] text-white">{c.title}</h3>
              <p className="mt-2 text-[14.5px] leading-relaxed text-[#9DB0D1]">{c.body}</p>
              <c.Graphic />
              <p className="mt-auto pt-5 font-mono text-[11px] text-[#64789C]">{c.note}</p>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}
