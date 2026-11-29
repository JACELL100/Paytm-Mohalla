"use client";

import { AnimatePresence, motion } from "motion/react";
import { ChevronRight, PhoneOff } from "lucide-react";
import { useState } from "react";
import { Modal } from "@/components/ui/Sheet";
import { Skeleton } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { cn } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import { stripEmoji } from "@/lib/icons";
import type { Call } from "@/lib/types";
import { CallAvatar, CallResult, CallTimeline, OutcomeCard, StatusPill, Transcript } from "./bits";
import { agentThinking, callSeconds, choiceMeta, fmtDur, groupSkipped, isActive, PURPOSE, toneClass, useCall, useCallsList, useWallClock } from "./meta";

/** Calls for one issue, polled live while any is active. */
export function useIssueCalls(issueId: string | null, seed?: Call[]) {
  const q = useCallsList(issueId ? `issue-calls:${issueId}` : null, () => api.calls({ issue_id: issueId!, limit: 100 }), 1200, 6000);
  return { ...q, data: q.data ?? seed };
}

export function AnswerTally({ calls, className }: { calls: Call[]; className?: string }) {
  const counts = new Map<string, number>();
  calls.forEach((c) => {
    if (c.status === "completed" && c.outcome.choice) counts.set(c.outcome.choice, (counts.get(c.outcome.choice) ?? 0) + 1);
    else if (c.status === "no_answer") counts.set("__no_answer", (counts.get("__no_answer") ?? 0) + 1);
  });
  const live = calls.filter(isActive).length;
  const { lang, tx } = useLang();
  if (!counts.size && !live) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {[...counts.entries()].map(([k, n]) => {
        const m = k === "__no_answer" ? { en: "No answer", hi: "जवाब नहीं मिला", tone: "warn" as const } : choiceMeta(k)!;
        return (
          <motion.span key={k} layout initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className={cn("inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold", toneClass[m.tone])}>
            <span className="tabular">{n}</span> {lang === "hi" ? m.hi : m.en.toLowerCase()}
          </motion.span>
        );
      })}
      {live > 0 && <span className="inline-flex h-6 items-center rounded-full bg-brand-soft px-2.5 text-[12px] font-medium text-brand-ink tabular">{live} {tx("in progress", "चल रहे")}</span>}
    </div>
  );
}

export function SkippedList({ skipped }: { skipped: string[] }) {
  const [open, setOpen] = useState(false);
  const { tx } = useLang();
  if (!skipped.length) return null;
  const groups = groupSkipped(skipped);
  return (
    <div className="rounded-2xl bg-surface-2/70 p-3.5">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-start gap-2.5 text-left">
        <PhoneOff className="mt-0.5 size-4 shrink-0 text-ink-3" />
        <span className="min-w-0 flex-1 text-[13px] text-ink-2">
          <span className="font-medium text-ink">{tx("Not called: ", "कॉल नहीं हुआ: ")}</span>
          {groups.map((g, i) => (
            <span key={g.reason}>
              {i > 0 && " · "}
              <span className="tabular">{g.names.length}</span> {g.names.length === 1 ? tx("shop", "दुकान") : tx("shops", "दुकानें")} {g.reason.replace(/^hasn't/, g.names.length === 1 ? "hasn't" : "haven't")}
            </span>
          ))}
        </span>
        <ChevronRight className={cn("mt-0.5 size-4 shrink-0 text-ink-3 transition-transform", open && "rotate-90")} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden pl-[26px]">
            {groups.flatMap((g) =>
              g.names.map((n) => (
                <li key={g.reason + n} className="mt-1.5 text-[12.5px] text-ink-3">
                  <span className="text-ink-2">{stripEmoji(n)}</span> · {g.reason}
                </li>
              )),
            )}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Per-shop call rows for an issue with live status and each shop's answer. */
export function IssueCallList({ calls, onOpen, compact }: { calls: Call[] | undefined; onOpen: (c: Call) => void; compact?: boolean }) {
  const now = useWallClock();
  const { lang, tx } = useLang();
  if (!calls) return <Skeleton className="h-16" />;
  if (!calls.length) return <p className="py-3 text-[13px] text-ink-3">{tx("No calls were placed for this issue.", "इस समस्या के लिए कोई कॉल नहीं हुआ।")}</p>;
  // the call on the line first, then queued, then finished
  const rank = (c: Call) => (c.status === "in_call" || c.status === "ringing" || c.status === "dialing" ? 0 : c.status === "queued" ? 1 : 2);
  const rows = [...calls].sort((a, b) => rank(a) - rank(b) || Date.parse(a.created_at) - Date.parse(b.created_at));
  return (
    <ul className="divide-y divide-line">
      {rows.map((c) => {
        const secs = callSeconds(c, now);
        return (
          <motion.li key={c.id} layout transition={{ type: "spring", stiffness: 380, damping: 36 }}>
            <button onClick={() => onOpen(c)} className={cn("group flex w-full items-center gap-3 rounded-xl px-2 text-left transition-colors hover:bg-surface-2/70", compact ? "py-2" : "py-2.5")}>
              <CallAvatar status={c.status} size={compact ? 30 : 34} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-medium tracking-[-0.01em] text-ink">{c.merchant?.name ? stripEmoji(c.merchant.name) : c.to_masked}</p>
                <p className="truncate text-[12px] text-ink-3">
                  <span className="tabular">{c.to_masked}</span>
                  {c.status === "completed" && c.outcome.summary ? <span> · {stripEmoji(c.outcome.summary)}</span> : null}
                </p>
              </div>
              {secs != null && <span className="text-[12px] tabular text-ink-3">{fmtDur(secs)}</span>}
              <CallResult call={c} lang={lang} />
              <ChevronRight className="size-4 shrink-0 text-ink-3 opacity-0 transition group-hover:opacity-100" />
            </button>
          </motion.li>
        );
      })}
    </ul>
  );
}

/** Desktop modal: one call's live status, timeline, transcript and outcome. */
export function CallDetailModal({ call, onClose }: { call: Call | null; onClose: () => void }) {
  const { tx } = useLang();
  return (
    <Modal open={!!call} onClose={onClose} label={tx("Call transcript", "कॉल की बातचीत")} className="max-w-xl">
      {call && <CallDetail seed={call} />}
    </Modal>
  );
}

export function CallDetail({ seed }: { seed: Call }) {
  const q = useCall(seed.id, seed);
  const c = q.data ?? seed;
  const now = useWallClock();
  const secs = callSeconds(c, now);
  const name = c.merchant?.name ? stripEmoji(c.merchant.name) : c.to_masked;
  const { lang, tx } = useLang();
  return (
    <div>
      <div className="flex items-center gap-3.5 pr-8">
        <CallAvatar status={c.status} size={48} />
        <div className="min-w-0">
          <p className="truncate text-[18px] font-semibold tracking-[-0.02em] text-ink">{name}</p>
          <p className="truncate text-[13px] text-ink-3">
            {PURPOSE[c.purpose][lang]} · <span className="tabular">{c.to_masked}</span>
            {secs != null && <span className="tabular"> · {fmtDur(secs)}</span>}
          </p>
        </div>
        <StatusPill status={c.status} lang={lang} className="ml-auto" />
      </div>
      <CallTimeline status={c.status} lang={lang} className="mt-5" />
      <div className="mt-5 rounded-2xl bg-surface-2/40 p-3 hairline">
        <Transcript
          key={c.id}
          turns={c.turns ?? []}
          thinking={agentThinking(c)}
          lang={lang}
          callerName={c.merchant?.owner_name ?? name}
          startAt={c.answered_at}
          className="h-[340px] px-1"
          empty={
            <div className="grid h-full place-items-center text-center text-[13px] text-ink-3">
              {isActive(c)
                ? tx("The transcript appears when the shopkeeper picks up.", "दुकानदार के फ़ोन उठाते ही बातचीत यहाँ दिखेगी।")
                : tx("No conversation was recorded.", "कोई बातचीत दर्ज नहीं हुई।")}
            </div>
          }
        />
      </div>
      {!isActive(c) && <OutcomeCard call={c} lang={lang} className="mt-4" />}
    </div>
  );
}
