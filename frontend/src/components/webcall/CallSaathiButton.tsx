"use client";

import { motion } from "motion/react";
import { AudioLines } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toaster";
import { errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import { webCallSupported } from "@/lib/webcall/client";
import { startWebCall, useWebCall } from "@/lib/webcall/store";

const T = {
  label: { hi: "ऐप में बात करें", en: "Talk in the app" },
  short: { hi: "ऐप कॉल", en: "Web call" },
  failed: { hi: "कॉल शुरू नहीं हो पाई", en: "Couldn't start the call" },
  unsupported: { hi: "यह ब्राउज़र ऐप कॉल नहीं कर सकता", en: "This browser can't make app calls" },
};

/** Start an in-app voice call with Saathi (mic + speaker, no phone number needed). */
export function CallSaathiButton({ variant = "hero", className }: { variant?: "hero" | "pill"; className?: string }) {
  const { lang } = useLang();
  const hi = lang === "hi";
  const st = useWebCall();
  const busy = st.busy;

  const go = async () => {
    if (!webCallSupported()) {
      toast(T.unsupported[lang], { tone: "error" });
      return;
    }
    try {
      await startWebCall();
    } catch (e) {
      toast(T.failed[lang], { tone: "error", body: errorMessage(e) });
    }
  };

  if (variant === "pill")
    return (
      <motion.button
        whileHover={{ y: -1 }}
        whileTap={{ scale: 0.96 }}
        transition={{ type: "spring", stiffness: 500, damping: 30 }}
        onClick={() => void go()}
        disabled={busy}
        aria-label={T.label[lang]}
        className={cn(
          "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 text-[13.5px] font-semibold text-ink transition-colors hover:bg-surface-3 disabled:opacity-60",
          className,
        )}
      >
        <AudioLines className={cn("size-4 text-brand-ink", busy && "animate-pulse")} strokeWidth={2} />
        <span className={hi ? "lang-hi" : undefined}>{T.short[lang]}</span>
      </motion.button>
    );
  return (
    <Button size="xl" variant="secondary" className={cn("w-full rounded-full", className)} loading={busy} onClick={() => void go()}>
      {!busy && <AudioLines className="size-5 text-brand-ink" strokeWidth={2} />}
      <span className={hi ? "lang-hi" : undefined}>{T.label[lang]}</span>
    </Button>
  );
}
