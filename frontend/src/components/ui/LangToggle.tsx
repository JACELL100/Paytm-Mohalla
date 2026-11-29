"use client";

import { motion } from "motion/react";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/format";

/** Site-wide language switch (English default). Use this one everywhere; don't build page-local toggles. */
export function LangToggle({ className }: { className?: string }) {
  const { lang, setLang } = useLang();
  return (
    <div role="group" aria-label="Language" className={cn("relative grid h-8 shrink-0 grid-cols-2 rounded-full bg-surface-2 p-[3px] text-[12px] font-semibold shadow-[inset_0_0_0_1px_var(--line)]", className)}>
      {(["en", "hi"] as const).map((l) => (
        <button
          key={l}
          onClick={() => setLang(l)}
          aria-pressed={lang === l}
          className={cn("relative z-10 w-9 rounded-full transition-colors duration-200", lang === l ? "text-ink" : "text-ink-3 hover:text-ink-2")}
        >
          {lang === l && (
            <motion.span layoutId="lang-pill" className="absolute inset-0 -z-10 rounded-full bg-surface shadow-[0_0.5px_1px_hsl(var(--shadow-color)/0.12),0_2px_6px_-2px_hsl(var(--shadow-color)/0.12)] dark:bg-surface-3" transition={{ type: "spring", stiffness: 520, damping: 40 }} />
          )}
          <span className={l === "hi" ? "lang-hi" : ""}>{l === "hi" ? "हिं" : "EN"}</span>
        </button>
      ))}
    </div>
  );
}
