"use client";

import { motion } from "motion/react";
import { Percent, Landmark, Megaphone, Radio } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { Eyebrow, Reveal, SectionHeading, cardIn } from "./Reveal";

export function ForPaytm() {
  const { tx } = useLang();
  const model = [
    {
      icon: Percent,
      title: tx("Fee on pooled GMV", "Pooled GMV पर fee"),
      body: tx(
        "1–2% on every pooled order, paid by the distributor, who gets guaranteed payment and bigger drops.",
        "हर pooled order पर 1–2%, distributor देता है, जिसे पक्का भुगतान और बड़ी delivery मिलती है।",
      ),
    },
    {
      icon: Landmark,
      title: tx("Lending distribution", "Lending distribution"),
      body: tx(
        "Pool Credit is a high-intent, short-tenor loan with a known use and auto-repayment from settlements.",
        "Pool Credit एक छोटी अवधि का loan है, जिसका इस्तेमाल पता है और settlement से अपने-आप चुकता होता है।",
      ),
    },
    {
      icon: Megaphone,
      title: tx("Brand schemes", "Brand schemes"),
      body: tx(
        "FMCG brands pay to put their schemes in front of ready-to-buy pools on the right streets.",
        "FMCG brands सही गलियों के खरीदने को तैयार pools तक अपनी schemes पहुँचाने के लिए भुगतान करते हैं।",
      ),
    },
    {
      icon: Radio,
      title: tx("AI Soundbox engagement", "AI Soundbox engagement"),
      body: tx(
        "A new skill for the Soundbox: it already reports what happened. Mohalla acts on what’s coming.",
        "Soundbox की नई skill: वह बताता है क्या हुआ, Mohalla उस पर काम करता है जो आने वाला है।",
      ),
    },
  ];
  const rows: [string, string, string?][] = [
    [tx("Pool size", "Pool का आकार"), tx("40 cases × ₹1,500", "40 पेटी × ₹1,500")],
    [tx("Pooled GMV", "Pooled GMV"), "₹60,000"],
    [tx("Shops’ saving at the 6% slab", "6% slab पर दुकानों की बचत"), "₹3,600", tx("shared across 12 shops", "12 दुकानों में बँटी")],
    [tx("Paytm fee at 1%", "1% पर Paytm fee"), "₹600", tx("plus lending fee on the financed share", "साथ में financed हिस्से पर lending fee")],
  ];
  return (
    <section id="paytm" className="scroll-mt-24 py-24 sm:py-32">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <Reveal className="max-w-2xl">
          <Eyebrow>{tx("For Paytm", "Paytm के लिए")}</Eyebrow>
          <SectionHeading>{tx("Only Paytm has the whole street.", "पूरी गली सिर्फ़ Paytm के पास है।")}</SectionHeading>
          <p className="mt-5 text-[17px] leading-relaxed text-ink-2">
            {tx(
              "Payment data for every shop on the block, a Soundbox on every counter to reach them, and a lending book to fund them. Mohalla turns those into a network that gets stronger with every shop that joins.",
              "हर दुकान का payment data, हर counter पर Soundbox और funding के लिए lending book। Mohalla इन्हें एक ऐसे network में बदलता है जो हर नई दुकान के साथ मज़बूत होता है।",
            )}
          </p>
        </Reveal>

        <div className="mt-14 grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <div className="grid gap-4 sm:grid-cols-2">
            {model.map((m, i) => (
              <motion.article key={i} {...cardIn(i)} className="surface-card lift p-6">
                <span className="grid size-10 place-items-center rounded-[14px] bg-brand-soft text-brand-ink">
                  <m.icon className="size-[18px]" aria-hidden />
                </span>
                <h3 className="mt-5 text-[17px] font-semibold tracking-[-0.015em] text-ink">{m.title}</h3>
                <p className="mt-1.5 text-[14.5px] leading-relaxed text-ink-2">{m.body}</p>
              </motion.article>
            ))}
          </div>

          <Reveal delay={0.1} className="relative overflow-hidden rounded-[22px] bg-navy p-7 text-white shadow-[var(--shadow-lift)]">
            <div aria-hidden className="absolute inset-0 bg-[radial-gradient(90%_60%_at_100%_0%,rgba(255,255,255,0.09),transparent_60%)]" />
            <div className="relative">
              <p className="text-[12.5px] font-medium text-white/55">{tx("Illustrative, with stated assumptions", "उदाहरण, बताई गई मान्यताओं के साथ")}</p>
              <h3 className="mt-2 text-[22px] font-semibold tracking-[-0.022em]">{tx("One pool, in numbers", "एक pool, अंकों में")}</h3>
              <dl className="mt-6 divide-y divide-white/10">
                {rows.map(([k, v, note]) => (
                  <div key={k} className="flex items-baseline justify-between gap-4 py-3.5">
                    <dt className="text-[14px] text-white/70">
                      {k}
                      {note && <span className="block text-[12px] text-white/45">{note}</span>}
                    </dt>
                    <dd className="tabular shrink-0 text-[18px] font-semibold tracking-[-0.02em]">{v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-5 text-[12.5px] leading-relaxed text-white/50">
                {tx(
                  "Assumed prices and fees for illustration only. In production, rupees sit with a regulated escrow bank and a partner NBFC lends; the chain is the rulebook and audit trail.",
                  "कीमतें और fees सिर्फ़ उदाहरण के लिए हैं। Production में पैसा regulated escrow bank में रहता है और partner NBFC loan देता है; chain नियम-पुस्तिका और audit trail है।",
                )}
              </p>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
