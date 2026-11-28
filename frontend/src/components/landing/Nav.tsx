"use client";

import Link from "next/link";
import { motion, useMotionValueEvent, useScroll } from "motion/react";
import { useState } from "react";
import { ArrowRight, Send } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { TelegramBotModal } from "@/components/ui/TelegramBotModal";
import { cn } from "@/lib/format";

const LINKS = [
  { href: "#problem", label: "Why Mohalla" },
  { href: "#how", label: "7-Step Flow" },
  { href: "#trust", label: "Escrow" },
  { href: "#paytm", label: "For Paytm" },
];

export function Nav() {
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  const [tgOpen, setTgOpen] = useState(false);
  useMotionValueEvent(scrollY, "change", (v) => setScrolled(v > 40));

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-5">
        <nav
          aria-label="Main"
          className={cn(
            "mx-auto flex h-14 max-w-6xl items-center justify-between rounded-2xl px-3 pl-4 transition-all duration-300",
            scrolled
              ? "border border-white/12 bg-[#040B1A]/88 shadow-[0_14px_40px_-14px_rgba(0,0,0,0.65)] backdrop-blur-xl"
              : "border border-white/10 bg-[#040B1A]/50 backdrop-blur-md",
          )}
        >
          <Link href="/" aria-label="Paytm Mohalla home" className="rounded-lg text-white">
            <span className="inline-flex items-center gap-2">
              <Logo size={26} wordmark={false} />
              <span className="font-display text-[17px] font-bold tracking-[-0.02em] text-white">
                Pay<span className="text-[#00BAF2]">tm</span>{" "}
                <span className="font-semibold text-white/90">Mohalla</span>
              </span>
            </span>
          </Link>
          <ul className="hidden items-center gap-1 md:flex">
            {LINKS.map((l) => (
              <li key={l.href}>
                <a
                  href={l.href}
                  className="rounded-full px-3.5 py-1.5 text-[13.5px] font-medium text-[#B8C7E0] transition-colors hover:bg-white/8 hover:text-white"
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
              className="hidden items-center gap-1.5 rounded-full border border-[#00BAF2]/35 bg-[#071A38] px-3 py-1.5 text-[12.5px] font-semibold text-[#7CE0FF] transition hover:border-[#38D9FF] hover:text-white sm:inline-flex"
            >
              <Send className="size-3.5 text-[#38D9FF]" />
              Alerts Bot
            </button>
            <Link
              href="/ops"
              className="hidden rounded-full px-3 py-1.5 text-[13.5px] font-medium text-[#B8C7E0] transition-colors hover:bg-white/8 hover:text-white md:inline-flex"
            >
              Ops
            </Link>
            <motion.span whileTap={{ scale: 0.97 }} className="inline-flex">
              <Link
                href="/login"
                className="group inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#00BAF2] px-4 text-[13px] font-bold text-[#040B1A] shadow-[0_8px_22px_-6px_rgba(0,186,242,0.75)] transition hover:bg-[#38D9FF]"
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
