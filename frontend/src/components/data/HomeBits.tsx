"use client";

import Link from "next/link";
import { useState } from "react";
import { BarChart3, Plus, ReceiptText } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/format";
import { TopupSheet } from "./TopupSheet";

/** Home: "मेरी बिक्री" and "बिल स्कैन" entry points. */
export function RealDataRow() {
  const { lang } = useLang();
  const hi = lang === "hi";
  const items = [
    { href: "/m/sales", icon: BarChart3, title: hi ? "मेरी बिक्री" : "My sales", sub: hi ? "Paytm स्टेटमेंट अपलोड" : "Upload Paytm statement" },
    { href: "/m/bill", icon: ReceiptText, title: hi ? "बिल स्कैन" : "Scan bill", sub: hi ? "स्टॉक अपडेट करें" : "Update your stock" },
  ];
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {items.map(({ href, icon: Icon, title, sub }) => (
        <Link key={href} href={href} className="flex items-center gap-2.5 rounded-[22px] bg-surface p-3.5 hairline shadow-[var(--shadow-soft)] transition active:scale-[0.98]">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-ink">
            <Icon className="size-5" />
          </span>
          <span className="min-w-0">
            <span className={cn("block truncate text-[14px] font-semibold text-ink", hi && "lang-hi")}>{title}</span>
            <span className={cn("block truncate text-[11.5px] text-ink-3", hi && "lang-hi")}>{sub}</span>
          </span>
        </Link>
      ))}
    </div>
  );
}

/** Wallet row action: add test money (opens the clearly labelled top-up sheet). */
export function TopupButton() {
  const { lang } = useLang();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={cn("inline-flex h-9 items-center gap-1 rounded-full bg-surface-2 px-3 text-[12.5px] font-semibold text-ink transition active:scale-95", lang === "hi" && "lang-hi")}
      >
        <Plus className="size-3.5" /> {lang === "hi" ? "टेस्ट पैसे" : "Test money"}
      </button>
      <TopupSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}
