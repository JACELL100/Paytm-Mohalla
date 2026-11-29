"use client";

import { AnimatePresence, motion } from "motion/react";
import { Ban, ChevronDown, Clock, MessageCircle, PackageMinus, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { AnswerTally, IssueCallList, useIssueCalls } from "@/components/calls/IssueCalls";
import { ISSUE_KIND, useWallClock } from "@/components/calls/meta";
import { cn, relTime } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import { stripEmoji } from "@/lib/icons";
import { spring } from "@/components/ui/motion";
import type { Call, Issue, IssueKind } from "@/lib/types";

export const KIND_ICON: Record<IssueKind, LucideIcon> = { delayed: Clock, short_stock: PackageMinus, cannot_deliver: Ban, other: MessageCircle };

export function IssueCard({ issue, i, onOpenCall, defaultOpen, embedded }: { issue: Issue; i: number; onOpenCall: (c: Call) => void; defaultOpen?: boolean; embedded?: boolean }) {
  const [open, setOpen] = useState(!!defaultOpen);
  const { lang, tx } = useLang();
  const calls = useIssueCalls(issue.id);
  const now = useWallClock();
  const Icon = KIND_ICON[issue.kind] ?? MessageCircle;
  const k = ISSUE_KIND[issue.kind] ?? ISSUE_KIND.other;
  const answered = Object.keys(issue.responses ?? {}).length;
  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring, delay: i * 0.04 }}
      className={cn("overflow-hidden", embedded ? "rounded-2xl bg-warn-soft/50 ring-1 ring-warn/15" : "surface-card")}
    >
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className={cn("flex w-full items-center gap-3.5 text-left transition-colors", embedded ? "px-4 py-3 hover:bg-warn-soft/40" : "p-5 hover:bg-surface-2/50")}>
        <span className={cn("grid shrink-0 place-items-center rounded-[14px] bg-warn-soft text-warn", embedded ? "size-9" : "size-11")}>
          <Icon className="size-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 text-[14.5px] font-semibold tracking-[-0.01em] text-ink">
            {lang === "hi" ? k.hi : k.en}
            {!embedded && issue.context?.sku && <span className="font-normal text-ink-2">· {stripEmoji(String(issue.context.sku))}</span>}
            {issue.eta && <span className="text-[12.5px] font-normal text-ink-3">· {tx("new time", "नया समय")} {issue.eta}</span>}
          </p>
          <p className="truncate text-[12.5px] text-ink-3">
            {stripEmoji(issue.note) || tx("No note", "कोई note नहीं")} · {now ? relTime(issue.created_at, now) : ""}
            {answered > 0 && ` · ${answered} ${tx("answered", "जवाब")}`}
          </p>
        </div>
        <AnswerTally calls={calls.data ?? []} className="hidden justify-end md:flex" />
        <ChevronDown className={cn("size-4 shrink-0 text-ink-3 transition-transform duration-300", open && "rotate-180")} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 38 }} className="overflow-hidden">
            <div className={cn(embedded ? "px-2 pb-2" : "border-t border-line px-3 py-2")}>
              <AnswerTally calls={calls.data ?? []} className="px-2 py-2 md:hidden" />
              <IssueCallList calls={calls.data} onOpen={onOpenCall} compact={embedded} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.article>
  );
}
