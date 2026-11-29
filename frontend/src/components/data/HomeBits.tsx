"use client";

import Link from "next/link";
import { useState } from "react";
import { motion } from "motion/react";
import { BarChart3, ChevronRight, Plus, ReceiptText } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { SPRING } from "@/components/merchant/bits";
import { TopupSheet } from "./TopupSheet";

/** Home: "My sales" and "Scan bill" entry points. */
export function RealDataRow() {
  const { tx } = useLang();
  const items = [
    { href: "/m/sales", icon: BarChart3, title: tx("My sales", "मेरी बिक्री"), sub: tx("Upload Paytm statement", "Paytm स्टेटमेंट अपलोड") },
    { href: "/m/bill", icon: ReceiptText, title: tx("Scan bill", "बिल स्कैन"), sub: tx("Update your stock", "स्टॉक अपडेट करें") },
  ];
  return (
    <div className="grid grid-cols-2 gap-3">
      {items.map(({ href, icon: Icon, title, sub }) => (
        <motion.div key={href} whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }} transition={SPRING}>
          <Link
            href={href}
            className="group flex h-full items-center gap-3 rounded-3xl bg-surface p-3.5 hairline shadow-[var(--shadow-soft)] transition-shadow hover:shadow-[var(--shadow-lift)]"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-ink">
              <Icon className="size-[18px]" strokeWidth={1.9} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold tracking-[-0.01em] text-ink">{title}</span>
              <span className="block truncate text-[12px] text-ink-3">{sub}</span>
            </span>
            <ChevronRight className="hidden size-4 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5 sm:block" aria-hidden />
          </Link>
        </motion.div>
      ))}
    </div>
  );
}

/** Wallet row action: add test money (opens the clearly labelled top-up sheet). */
export function TopupButton() {
  const { tx } = useLang();
  const [open, setOpen] = useState(false);
  return (
    <>
      <motion.button
        whileTap={{ scale: 0.96 }}
        transition={SPRING}
        onClick={() => setOpen(true)}
        className="inline-flex h-8 items-center gap-1 rounded-full bg-surface-2 px-3 text-[12.5px] font-medium text-ink transition-colors hover:bg-surface-3"
      >
        <Plus className="size-3.5" aria-hidden /> {tx("Test money", "टेस्ट पैसे")}
      </motion.button>
      <TopupSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}
