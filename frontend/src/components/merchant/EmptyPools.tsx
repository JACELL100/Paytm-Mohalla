"use client";

import { motion, useReducedMotion } from "motion/react";
import { Check, Store, Truck, Users } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/format";

const COPY = {
  hi: {
    title: "अभी आपके पास कोई pool नहीं है",
    body: "जब आपके इलाके का कोई distributor pool शुरू करेगा, आपका न्योता यहीं दिखेगा — और Soundbox पर सुनाई भी देगा।",
    steps: ["आपकी दुकान Mohalla पर जुड़ गई", "पास का distributor pool शुरू करेगा", "मिलकर order करें, हर case पर बचत"],
    invite: "पास की दुकानों को भी बुलाएँ — जितनी ज़्यादा दुकानें, उतनी बड़ी छूट।",
  },
  en: {
    title: "No pools near you yet",
    body: "When a distributor near you starts a pool, your invite shows up right here — and plays on your Soundbox.",
    steps: ["Your shop is on Mohalla", "A nearby distributor starts a pool", "Order together, save on every case"],
    invite: "Invite the shops around you — more shops unlock bigger discounts.",
  },
};

/** Honest empty state for a brand-new shop: no invented pools, just what happens next. */
export function EmptyPools({ first = true }: { first?: boolean }) {
  const { lang } = useLang();
  const c = COPY[lang];
  const reduce = useReducedMotion();
  const dots = Array.from({ length: 7 }, (_, i) => {
    const a = (i / 7) * Math.PI * 2 - Math.PI / 2;
    return { x: 60 + Math.cos(a) * 44, y: 60 + Math.sin(a) * 44, d: i * 0.25 };
  });
  return (
    <section className="relative overflow-hidden rounded-[28px] bg-surface p-5 hairline shadow-[var(--shadow-soft)]">
      <div aria-hidden className="absolute -right-12 -top-14 size-44 rounded-full bg-brand/10 blur-2xl" />
      <div className="relative flex items-center gap-4">
        <svg viewBox="0 0 120 120" className="size-[92px] shrink-0" aria-hidden>
          <circle cx="60" cy="60" r="44" fill="none" stroke="var(--line-strong)" strokeDasharray="2 5" />
          {dots.map((d, i) => (
            <motion.circle
              key={i}
              cx={d.x}
              cy={d.y}
              r={4}
              fill="var(--surface-3)"
              stroke="var(--line-strong)"
              animate={reduce ? undefined : { opacity: [0.45, 1, 0.45] }}
              transition={{ duration: 2.6, delay: d.d, repeat: Infinity, ease: "easeInOut" }}
            />
          ))}
          <motion.circle
            cx="60"
            cy="60"
            r="20"
            fill="var(--brand)"
            opacity={0.16}
            animate={reduce ? undefined : { r: [18, 26, 18], opacity: [0.22, 0.05, 0.22] }}
            transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
          />
          <circle cx="60" cy="60" r="13" fill="var(--navy)" />
          <path d="M54 58.5h12M55.5 58.5v6.5h9v-6.5M53.5 58.5l2-4h9l2 4" stroke="white" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
        </svg>
        <div className="min-w-0">
          <h2 className="text-[18px] font-semibold leading-snug tracking-[-0.02em] text-ink">{c.title}</h2>
          <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">{c.body}</p>
        </div>
      </div>
      <ol className="relative mt-4 space-y-2">
        {c.steps.map((s, i) => {
          const done = i === 0 || (!first && i === 1);
          const Icon = [Store, Truck, Users][i];
          return (
            <li key={s} className="flex items-center gap-3 rounded-2xl bg-surface-2/70 px-3 py-2.5">
              <span className={cn("grid size-7 shrink-0 place-items-center rounded-full", done ? "bg-ok text-white" : "bg-surface text-ink-3 hairline")}>
                {done ? <Check className="size-3.5" strokeWidth={3} /> : <Icon className="size-3.5" />}
              </span>
              <span className={cn("text-[13.5px]", done ? "font-medium text-ink" : "text-ink-2")}>{s}</span>
            </li>
          );
        })}
      </ol>
      <p className="relative mt-3 px-1 text-[12.5px] text-ink-3">{c.invite}</p>
    </section>
  );
}
