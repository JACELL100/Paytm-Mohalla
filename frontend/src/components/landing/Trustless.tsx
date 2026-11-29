"use client";

import { motion } from "motion/react";
import { Lock, Fuel, EyeOff, Check, RotateCcw } from "lucide-react";
import { easeOut, spring } from "@/components/ui/motion";
import { useLang } from "@/lib/i18n";
import { Eyebrow, Reveal, SectionHeading, cardIn } from "./Reveal";

export function Trustless() {
  const { tx } = useLang();
  const pillars = [
    {
      icon: Lock,
      title: tx("All-or-nothing escrow", "सब-या-कुछ-नहीं escrow"),
      body: tx(
        "Matches how slab schemes work. Money is pooled in a smart contract that even Paytm can’t move without the shop’s signature. Miss the target, and everyone gets every rupee back.",
        "Slab schemes जैसा ही। पैसा smart contract में रहता है जिसे दुकान के signature के बिना Paytm भी नहीं हिला सकता। Target छूटा, तो सबको पूरा पैसा वापस।",
      ),
    },
    {
      icon: Fuel,
      title: tx("Gasless. Crypto-free.", "बिना gas, बिना crypto।"),
      body: tx(
        "Merchants sign off-chain (EIP-712); one operator wallet relays and pays all gas. The shopkeeper sees rupees, a confirm button and a receipt, never a wallet.",
        "दुकानदार off-chain sign करते हैं (EIP-712); एक operator wallet सारा gas भरता है। दुकानदार को सिर्फ़ रुपये, confirm button और रसीद दिखती है, wallet कभी नहीं।",
      ),
    },
    {
      icon: EyeOff,
      title: tx("Private by design", "शुरू से निजी"),
      body: tx(
        "A pool only exists with 5 or more shops. Members see totals, never another shop’s name or sales. Data use is consented, in line with the DPDP Act.",
        "Pool कम से कम 5 दुकानों से ही बनता है। सदस्य सिर्फ़ कुल देखते हैं, किसी दूसरी दुकान का नाम या बिक्री नहीं। Data का उपयोग सहमति से, DPDP Act के अनुसार।",
      ),
    },
  ];
  const states = [
    { label: tx("Open", "खुला"), sub: tx("Shops commit", "दुकानें जुड़ती हैं"), tone: "bg-brand-soft text-brand-ink" },
    { label: tx("Funded", "पैसा पूरा"), sub: tx("Target reached", "Target पूरा"), tone: "bg-navy text-white" },
    { label: tx("Delivered", "पहुँच गया"), sub: tx("Paid per scan", "हर scan पर भुगतान"), tone: "bg-ok text-white" },
  ];
  const proofs = [
    tx("Verified contracts on Etherscan", "Etherscan पर verified contracts"),
    tx("1% fee visible on-chain", "1% fee chain पर दिखती है"),
    tx("Signatures, not custody", "Signature, custody नहीं"),
    tx("Refunds are permissionless", "Refund बिना इजाज़त के"),
  ];
  return (
    <section id="trust" className="scroll-mt-24 bg-surface py-24 sm:py-32">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <Reveal className="max-w-2xl">
          <Eyebrow>{tx("Trustless by design", "भरोसे की ज़रूरत ही नहीं")}</Eyebrow>
          <SectionHeading>
            {tx("Fifty strangers can buy together", "पचास अनजान लोग साथ खरीद सकते हैं")}{" "}
            <span className="text-ink-3">{tx("because nobody has to trust anybody.", "क्योंकि किसी को किसी पर भरोसा नहीं करना पड़ता।")}</span>
          </SectionHeading>
        </Reveal>

        <Reveal delay={0.08} className="mt-14 rounded-[26px] bg-bg p-5 hairline sm:p-8">
          <div className="flex flex-col items-stretch gap-3 md:flex-row md:items-center">
            {states.map((s, i) => (
              <div key={i} className="flex flex-1 flex-col items-stretch gap-3 md:flex-row md:items-center">
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ ...spring, delay: 0.15 + i * 0.18 }}
                  className="surface-card flex items-center gap-3 p-4 md:flex-1"
                >
                  <span className={`tabular grid size-9 place-items-center rounded-[12px] text-[13px] font-semibold ${s.tone}`}>{i + 1}</span>
                  <div>
                    <p className="text-[15px] font-semibold tracking-[-0.01em] text-ink">{s.label}</p>
                    <p className="text-[12.5px] text-ink-3">{s.sub}</p>
                  </div>
                </motion.div>
                {i < states.length - 1 && (
                  <div className="relative mx-auto h-6 w-px overflow-hidden bg-line-strong md:mx-0 md:h-px md:w-10" aria-hidden>
                    <motion.span
                      className="absolute left-0 top-0 size-full bg-brand"
                      initial={{ scaleX: 0, scaleY: 0 }}
                      whileInView={{ scaleX: 1, scaleY: 1 }}
                      viewport={{ once: true }}
                      transition={{ delay: 0.3 + i * 0.18, duration: 0.5, ease: easeOut }}
                      style={{ originX: 0, originY: 0 }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-2.5 rounded-2xl bg-surface-2 px-4 py-3 text-[13.5px] text-ink-2">
            <RotateCcw className="size-4 shrink-0 text-ink-3" aria-hidden />
            <span>
              {tx(
                "Deadline passes before the target, or the distributor never delivers?",
                "Target से पहले deadline निकल गई, या distributor ने delivery नहीं की?",
              )}{" "}
              <b className="font-semibold text-ink">{tx("Automatic full refund.", "अपने-आप पूरा refund।")}</b>
            </span>
          </div>
        </Reveal>

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {pillars.map((p, i) => (
            <motion.article key={i} {...cardIn(i)} className="lift rounded-[22px] bg-bg p-7 hairline">
              <span className="grid size-10 place-items-center rounded-[14px] bg-navy text-white">
                <p.icon className="size-[18px]" aria-hidden />
              </span>
              <h3 className="mt-6 text-[18px] font-semibold tracking-[-0.02em] text-ink">{p.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{p.body}</p>
            </motion.article>
          ))}
        </div>

        <Reveal delay={0.08} className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-ink-3">
          {proofs.map((t) => (
            <span key={t} className="inline-flex items-center gap-1.5">
              <Check className="size-3.5 text-ok" aria-hidden /> {t}
            </span>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
