"use client";

import Link from "next/link";
import { motion, useMotionValueEvent, useScroll } from "motion/react";
import { useState } from "react";
import { ArrowRight, Send } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { TelegramBotModal } from "@/components/ui/TelegramBotModal";
import { cn } from "@/lib/format";

const LINKS = [
  { href: "#problem", label: "Problem" },
  { href: "#how", label: "7-Step Protocol" },
  { href: "#trust", label: "Escrow" },
  { href: "#paytm", label: "For Paytm" },
];

export function Nav() {
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  const [tgOpen, setTgOpen] = useState(false);
  useMotionValueEvent(scrollY, "change", (v) => setScrolled(v > 12));

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-5">
        <nav
          aria-label="Main"
          className={cn(
            "mx-auto flex h-14 max-w-6xl items-center justify-between rounded-2xl px-3 pl-4 transition-[background-color,box-shadow,border-color,backdrop-filter] duration-300",
            scrolled
              ? "border border-[#00BAF2]/25 bg-[#040B1E]/88 shadow-[0_16px_40px_-14px_rgba(0,0,0,0.85)] backdrop-blur-xl"
              : "border border-white/10 bg-[#040B1E]/55 backdrop-blur-md",
          )}
        >
          <Link href="/" aria-label="Paytm Mohalla home" className="rounded-lg">
            <Logo size={28} paytmPrefix />
          </Link>
          <ul className="hidden items-center gap-1 md:flex">
            {LINKS.map((l) => (
              <li key={l.href}>
                <a
                  href={l.href}
                  className="rounded-full px-3.5 py-1.5 text-[13.5px] font-medium text-[#9DB0D1] transition-colors hover:bg-white/6 hover:text-white"
                >
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTgOpen(true)}
              className="hidden items-center gap-1.5 rounded-full border border-[#229ED9]/35 bg-[#071A38] px-3 py-1.5 text-[12.5px] font-semibold text-[#66D9FF] transition hover:border-[#38D9FF] hover:text-white sm:inline-flex"
            >
              <Send className="size-3.5 text-[#229ED9]" />
              Alerts Bot
            </button>
            <Link
              href="/ops"
              className="hidden rounded-full px-3 py-1.5 text-[13.5px] font-medium text-[#9DB0D1] transition-colors hover:bg-white/6 hover:text-white md:inline-flex"
            >
              Ops
            </Link>
            <motion.span whileTap={{ scale: 0.97 }} className="inline-flex">
              <Link
                href="/login"
                className="group inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00BAF2] to-[#38D9FF] px-4 text-[13px] font-bold text-[#020612] shadow-[0_8px_24px_-6px_rgba(0,186,242,0.75)] transition hover:brightness-110"
              >
                <span className="hidden sm:inline">Live Demo</span>
                <span className="sm:hidden">Demo</span>
                <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </motion.span>
          </div>
        </nav>
      </header>
      <TelegramBotModal open={tgOpen} onClose={() => setTgOpen(false)} />
    </>
  );
}
