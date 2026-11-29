"use client";

import { AnimatePresence, motion, useMotionValueEvent, useScroll, useSpring } from "motion/react";
import { useRef, useState } from "react";
import { cn } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import { spring } from "@/components/ui/motion";
import { Eyebrow } from "./Reveal";
import { CreditViz, EscrowViz, ForecastViz, PoolViz, QrViz, TrustViz, VoiceViz } from "./HowVisuals";

type Tx = (en: string, hi: string) => string;

const steps = (tx: Tx) => [
  {
    id: "forecast",
    k: tx("Forecast", "अनुमान"),
    title: tx("Knows what you’ll sell before you do", "आपसे पहले जानता है कि क्या बिकेगा"),
    body: tx(
      "Chronos-2 forecasts each shop’s Paytm sales, split by category and lifted by festivals. Every number comes with a plain-language reason.",
      "Chronos-2 हर दुकान की Paytm बिक्री का अनुमान लगाता है — श्रेणी के हिसाब से, त्योहारों को ध्यान में रखकर। हर आँकड़े के साथ आसान भाषा में वजह भी।",
    ),
    Viz: ForecastViz,
  },
  {
    id: "pool",
    k: tx("Pool", "पूल"),
    title: tx("Nearby shops become one big order", "पास की दुकानें मिलकर एक बड़ा order"),
    body: tx(
      "The pool engine groups shops on the same streets that need the same item, and sets a target at the distributor’s next discount slab.",
      "Pool engine एक ही गलियों की उन दुकानों को जोड़ता है जिन्हें एक जैसा माल चाहिए, और distributor के अगले छूट slab पर लक्ष्य रखता है।",
    ),
    Viz: PoolViz,
  },
  {
    id: "voice",
    k: tx("Commit by voice", "बोलकर order"),
    title: tx("Say it in Hindi. Tap confirm.", "हिंदी में बोलिए। Confirm दबाइए।"),
    body: tx(
      "Mohalla Saathi understands Hindi and Hinglish, proposes the order, and never moves money without an explicit confirm.",
      "Mohalla Saathi हिंदी और Hinglish समझता है, order सुझाता है, और आपकी साफ़ हाँ के बिना कभी पैसा नहीं हिलाता।",
    ),
    Viz: VoiceViz,
  },
  {
    id: "credit",
    k: tx("Pool Credit", "Pool क्रेडिट"),
    title: tx("Short on cash? Pay later.", "पैसे कम हैं? बाद में दीजिए।"),
    body: tx(
      "An instant, explainable working-capital offer for exactly this order — repaid in small cuts from daily settlements.",
      "ठीक इसी order के लिए तुरंत, साफ़-साफ़ समझाया गया उधार — रोज़ के settlement से छोटी-छोटी किस्तों में वापस।",
    ),
    Viz: CreditViz,
  },
  {
    id: "escrow",
    k: tx("Escrow", "एस्क्रो"),
    title: tx("All or nothing. Nobody holds the money.", "सब या कुछ नहीं। पैसा किसी के हाथ में नहीं।"),
    body: tx(
      "Commitments sit in a smart-contract escrow on Sepolia. If the pool fills, the slab is locked. If not, everyone is refunded.",
      "Commitment Sepolia पर smart-contract escrow में रहते हैं। Pool भरा तो slab पक्का, नहीं तो सबको पूरा पैसा वापस।",
    ),
    Viz: EscrowViz,
  },
  {
    id: "qr",
    k: tx("Delivery QR", "डिलीवरी QR"),
    title: tx("Scan on delivery. Get paid on delivery.", "डिलीवरी पर scan, डिलीवरी पर भुगतान।"),
    body: tx(
      "The shop scans the distributor’s QR at the door. That releases its share — minus a 1% fee — straight from escrow.",
      "दुकानदार दरवाज़े पर distributor का QR scan करता है। उसका हिस्सा — 1% fee घटाकर — सीधे escrow से जारी हो जाता है।",
    ),
    Viz: QrViz,
  },
  {
    id: "trust",
    k: tx("Trust Score", "भरोसा स्कोर"),
    title: tx("Every honoured order builds credit", "हर निभाया order साख बढ़ाता है"),
    body: tx(
      "Deliveries and commitments become on-chain attestations — a Trade Trust Score anyone can verify, and the shop can carry anywhere.",
      "डिलीवरी और commitment on-chain attestation बनते हैं — एक Trade Trust Score जिसे कोई भी जाँच सकता है और दुकान कहीं भी ले जा सकती है।",
    ),
    Viz: TrustViz,
  },
];

export function HowItWorks() {
  const { tx } = useLang();
  const STEPS = steps(tx);
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const progress = useSpring(scrollYProgress, { stiffness: 200, damping: 40, mass: 0.4 });
  const [active, setActive] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", (p) => {
    const i = Math.min(STEPS.length - 1, Math.max(0, Math.floor(p * STEPS.length * 0.999)));
    setActive((prev) => (prev === i ? prev : i));
  });
  const step = STEPS[active];

  return (
    <section id="how" aria-label="How it works" className="relative">
      <div ref={ref} style={{ height: `${STEPS.length * 70 + 40}vh` }} className="relative">
        <div className="sticky top-0 flex h-dvh items-center overflow-hidden">
          <div className="mx-auto grid w-full max-w-6xl gap-6 px-5 pt-16 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16 lg:pt-0">
            {/* left: step list */}
            <div>
              <Eyebrow>{tx("How it works", "कैसे काम करता है")}</Eyebrow>
              <h2 className="display mt-3 text-[28px] text-ink sm:text-[44px]">
                {tx("Seven steps.", "सात कदम।")}{" "}
                <span className="hidden text-ink-3 sm:inline">{tx("One tap for the shopkeeper.", "दुकानदार के लिए बस एक tap।")}</span>
              </h2>

              {/* desktop list */}
              <ol className="relative mt-10 hidden lg:block">
                <div className="absolute bottom-2 left-[11px] top-2 w-px bg-line" aria-hidden />
                <motion.div
                  aria-hidden
                  className="absolute left-[11px] top-2 w-px origin-top bg-brand"
                  style={{ scaleY: progress, height: "calc(100% - 16px)" }}
                />
                {STEPS.map((s, i) => (
                  <li key={s.id} className="relative pl-10">
                    <span
                      className={cn(
                        "tabular absolute left-0 top-[9px] grid size-[23px] place-items-center rounded-full text-[11px] font-semibold transition-colors duration-500",
                        i < active && "bg-brand-soft text-brand-ink",
                        i === active && "bg-navy text-white ring-4 ring-brand-soft dark:bg-brand dark:text-[#00142e]",
                        i > active && "bg-surface text-ink-3 hairline",
                      )}
                    >
                      {i + 1}
                    </span>
                    <div className={cn("py-2 transition-opacity duration-500", i === active ? "opacity-100" : "opacity-40")}>
                      <p className="text-[17px] font-semibold tracking-[-0.015em] text-ink">{s.k}</p>
                      <motion.div
                        initial={false}
                        animate={{ height: i === active ? "auto" : 0, opacity: i === active ? 1 : 0 }}
                        transition={spring}
                        className="overflow-hidden"
                      >
                        <p className="max-w-md pt-1.5 text-[15px] leading-relaxed text-ink-2">{s.body}</p>
                      </motion.div>
                    </div>
                  </li>
                ))}
              </ol>

              {/* mobile: active step only */}
              <div className="mt-6 lg:hidden">
                <div className="flex gap-1.5" aria-hidden>
                  {STEPS.map((s, i) => (
                    <span
                      key={s.id}
                      className={cn("h-1 flex-1 rounded-full transition-colors duration-500", i <= active ? "bg-brand" : "bg-surface-3")}
                    />
                  ))}
                </div>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={step.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6, transition: { duration: 0.15 } }}
                    transition={spring}
                    className="mt-3 min-h-[104px]"
                  >
                    <p className="text-[13px] font-medium text-brand-ink">
                      <span className="tabular">
                        {active + 1}/{STEPS.length}
                      </span>{" "}
                      · {step.k}
                    </p>
                    <p className="mt-1.5 text-[19px] font-semibold tracking-[-0.02em] text-ink">{step.title}</p>
                    <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">{step.body}</p>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>

            {/* right: visual */}
            <div className="relative">
              <div className="surface-card relative flex h-[min(50dvh,440px)] items-center justify-center overflow-hidden rounded-[28px] p-6 sm:p-10 lg:h-[520px]">
                <p className="absolute left-7 top-6 hidden text-[13px] font-medium text-ink-3 lg:block">
                  <span className="tabular text-ink">{String(active + 1).padStart(2, "0")}</span>
                  <span className="mx-2 text-line-strong">/</span>
                  {step.title}
                </p>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={step.id}
                    initial={{ opacity: 0, y: 14, scale: 0.99 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.99, transition: { duration: 0.18 } }}
                    transition={spring}
                    className="relative flex w-full origin-center justify-center max-sm:scale-[0.84]"
                  >
                    <step.Viz />
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
