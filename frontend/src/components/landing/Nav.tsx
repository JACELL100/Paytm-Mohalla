"use client";

import Link from "next/link";
import { motion, useMotionValueEvent, useScroll } from "motion/react";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { LangToggle } from "@/components/ui/LangToggle";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/format";

export function Nav() {
  const { tx } = useLang();
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  useMotionValueEvent(scrollY, "change", (v) => setScrolled(v > 12));

  const links = [
    { href: "#problem", label: tx("Problem", "समस्या") },
    { href: "#how", label: tx("How it works", "कैसे काम करता है") },
    { href: "#trust", label: tx("Trust", "भरोसा") },
    { href: "#paytm", label: tx("For Paytm", "Paytm के लिए") },
  ];

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-[background-color,box-shadow,backdrop-filter] duration-500",
        scrolled ? "glass-bar" : "bg-transparent",
      )}
    >
      <nav aria-label="Main" className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-5 sm:px-8">
        <Link href="/" aria-label="Mohalla home" className="rounded-lg">
          <Logo size={28} />
        </Link>
        <ul className="hidden items-center gap-0.5 md:flex">
          {links.map((l) => (
            <li key={l.href}>
              <a
                href={l.href}
                className="rounded-full px-3.5 py-2 text-[14px] text-ink-2 transition-colors duration-200 hover:text-ink"
              >
                {l.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2">
          <LangToggle />
          <Link
            href="/ops"
            className="hidden rounded-full px-3 py-2 text-[14px] text-ink-2 transition-colors duration-200 hover:text-ink lg:inline-flex"
          >
            {tx("Ops console", "Ops कंसोल")}
          </Link>
          <motion.span whileTap={{ scale: 0.97 }} className="inline-flex">
            <Link
              href="/login"
              className="group inline-flex h-9 items-center gap-1.5 rounded-full bg-navy px-4 text-[13.5px] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_1px_2px_rgba(0,46,110,0.25)] transition-colors duration-200 hover:bg-navy-2"
            >
              <span className="hidden sm:inline">{tx("Open the live demo", "लाइव डेमो खोलें")}</span>
              <span className="sm:hidden">{tx("Demo", "डेमो")}</span>
              <ArrowRight className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </motion.span>
        </div>
      </nav>
    </header>
  );
}
