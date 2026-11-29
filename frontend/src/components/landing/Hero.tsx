"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, ChevronDown } from "lucide-react";
import { spring } from "@/components/ui/motion";
import { useLang } from "@/lib/i18n";
import { MohallaVisual } from "./MohallaVisual";

const rise = (delay: number) => ({
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: { ...spring, delay },
});

export function Hero() {
  const { tx } = useLang();
  const stats: [string, string][] = [
    ["6%", tx("slab discount unlocked", "slab छूट मिलती है")],
    ["₹0", tx("gas paid by merchants", "दुकानदार का gas खर्च")],
    ["≥5", tx("shops per pool, always", "हर pool में कम से कम दुकानें")],
  ];
  return (
    <section className="relative overflow-hidden pb-20 pt-32 sm:pt-36 lg:pb-28 lg:pt-40">
      <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:gap-12">
        <div>
          <motion.p
            {...rise(0)}
            className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1.5 text-[12.5px] font-medium text-ink-2 hairline"
          >
            <span className="size-1.5 rounded-full bg-brand" />
            {tx("Built for Paytm merchants", "Paytm दुकानदारों के लिए")}
          </motion.p>
          <motion.h1 {...rise(0.05)} className="display mt-6 text-[42px] text-ink sm:text-[58px] lg:text-[66px]">
            {tx("One kirana is small.", "एक दुकान छोटी है।")}{" "}
            <span className="text-gradient-brand">
              {tx("Fifty kiranas buy like a supermarket chain.", "पचास दुकानें मिलकर बड़ी चेन की तरह खरीदती हैं।")}
            </span>
          </motion.h1>
          <motion.p {...rise(0.1)} className="mt-6 max-w-xl text-pretty text-[17px] leading-relaxed text-ink-2 sm:text-[19px]">
            {tx(
              "Mohalla is an AI buying co-op for neighbourhood shops. It forecasts what each kirana will need, pools nearby shops into one bulk order to unlock distributor discounts, and holds the money in escrow until delivery — all by voice, in Hindi.",
              "Mohalla मोहल्ले की दुकानों का AI खरीद-समूह है। यह बताता है कि हर दुकान को क्या चाहिए, पास की दुकानों का एक बड़ा order बनाकर distributor की छूट दिलाता है, और delivery तक पैसा escrow में सुरक्षित रखता है — सब कुछ बोलकर, हिंदी में।",
            )}
          </motion.p>
          <motion.div {...rise(0.16)} className="mt-9 flex flex-wrap items-center gap-3">
            <motion.span whileTap={{ scale: 0.97 }} whileHover={{ y: -1 }} transition={spring} className="inline-flex">
              <Link
                href="/login"
                className="group inline-flex h-12 items-center gap-2 rounded-full bg-navy px-6 text-[15px] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_1px_2px_rgba(0,46,110,0.25),0_10px_24px_-12px_rgba(0,46,110,0.6)] transition-colors duration-200 hover:bg-navy-2"
              >
                {tx("Open the live demo", "लाइव डेमो खोलें")}
                <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </motion.span>
            <motion.span whileTap={{ scale: 0.97 }} className="inline-flex">
              <a
                href="#how"
                className="inline-flex h-12 items-center gap-1.5 rounded-full bg-surface px-5 text-[15px] font-medium text-ink shadow-[inset_0_0_0_1px_var(--line-strong)] transition-colors duration-200 hover:bg-surface-2"
              >
                {tx("How it works", "कैसे काम करता है")} <ChevronDown className="size-4 text-ink-3" aria-hidden />
              </a>
            </motion.span>
          </motion.div>
          <motion.dl {...rise(0.22)} className="mt-12 grid max-w-md grid-cols-3 gap-6 border-t border-line pt-6">
            {stats.map(([k, v]) => (
              <div key={k}>
                <dt className="sr-only">{v}</dt>
                <dd className="tabular text-[26px] font-semibold tracking-[-0.035em] text-ink">{k}</dd>
                <dd className="mt-0.5 text-[12.5px] leading-snug text-ink-3">{v}</dd>
              </div>
            ))}
          </motion.dl>
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.985, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ ...spring, delay: 0.12 }}
        >
          <MohallaVisual />
        </motion.div>
      </div>
    </section>
  );
}
