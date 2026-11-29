"use client";

import { motion } from "motion/react";
import { ShoppingBag, Layers, HandCoins } from "lucide-react";
import { NumberTicker } from "@/components/ui/primitives";
import { useLang } from "@/lib/i18n";
import { Eyebrow, Reveal, SectionHeading, cardIn } from "./Reveal";

export function Problem() {
  const { tx } = useLang();
  const cards = [
    {
      icon: ShoppingBag,
      value: 46,
      format: (n: number) => `~${Math.round(n)}%`,
      title: tx("Quick commerce is squeezing kiranas", "Quick commerce दुकानों को दबा रहा है"),
      body: tx(
        "Of quick-commerce shoppers say they now buy less from their neighbourhood kirana.",
        "quick-commerce ग्राहक कहते हैं कि वे अब मोहल्ले की दुकान से कम खरीदते हैं।",
      ),
      note: tx("Directional · industry survey", "अनुमानित · उद्योग सर्वे"),
    },
    {
      icon: Layers,
      value: 6,
      format: (n: number) => `${Math.round(n)}%`,
      title: tx("Small lots miss the slab", "छोटे order पर slab नहीं मिलता"),
      body: tx(
        "Distributor schemes reward volume. A shop buying 6 cases never reaches the 40-case slab a chain store gets every week.",
        "Distributor की स्कीम बड़े order पर मिलती है। 6 case खरीदने वाली दुकान 40 case का slab कभी नहीं छू पाती, जो चेन स्टोर को हर हफ़्ते मिलता है।",
      ),
      note: tx("Typical FMCG slab at 40 cases", "आम FMCG slab: 40 case"),
    },
    {
      icon: HandCoins,
      value: 30,
      format: (n: number) => `${Math.round(n)}+ ${tx("days", "दिन")}`,
      title: tx("Distributors fear non-payment", "Distributor को पैसा डूबने का डर"),
      body: tx(
        "Chasing dues from dozens of small shops is costly, so distributors price in the risk and ration credit.",
        "दर्जनों छोटी दुकानों से उधारी वसूलना महँगा है, इसलिए distributor दाम बढ़ाते हैं और उधार कम देते हैं।",
      ),
      note: tx("Directional · typical credit cycle", "अनुमानित · आम उधार चक्र"),
    },
  ];

  return (
    <section id="problem" className="scroll-mt-24 py-24 sm:py-32">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <Reveal className="max-w-2xl">
          <Eyebrow>{tx("The problem", "समस्या")}</Eyebrow>
          <SectionHeading>
            {tx("India’s ~1.3 crore kiranas buy alone.", "भारत की ~1.3 करोड़ दुकानें अकेले खरीदती हैं।")}{" "}
            <span className="text-ink-3">{tx("So they pay more.", "इसलिए ज़्यादा दाम देती हैं।")}</span>
          </SectionHeading>
          <p className="mt-5 text-[17px] leading-relaxed text-ink-2">
            {tx(
              "Ramesh runs a general store in Marol. He orders by gut feel, in small lots, at full price — while the supermarket down the road buys the same cola 6% cheaper.",
              "रमेश Marol में जनरल स्टोर चलाते हैं। वे अंदाज़े से, छोटे-छोटे order में, पूरे दाम पर माल मँगाते हैं — जबकि पास का सुपरमार्केट वही cola 6% सस्ता खरीदता है।",
            )}
          </p>
        </Reveal>

        <div className="mt-14 grid gap-4 md:grid-cols-3">
          {cards.map((c, i) => (
            <motion.article key={i} {...cardIn(i)} className="surface-card lift flex flex-col p-7">
              <span className="grid size-10 place-items-center rounded-[14px] bg-surface-2 text-navy dark:text-brand-ink">
                <c.icon className="size-5" strokeWidth={1.75} aria-hidden />
              </span>
              <p className="mt-8 text-[52px] font-semibold leading-none tracking-[-0.045em] text-ink">
                <NumberTicker value={c.value} from={0} format={c.format} duration={1.4} />
              </p>
              <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.015em] text-ink">{c.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{c.body}</p>
              <p className="mt-auto pt-6 text-[12px] text-ink-3">{c.note}</p>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}
