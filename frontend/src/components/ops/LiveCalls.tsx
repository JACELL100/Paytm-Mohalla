"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, AudioLines, Headphones, Phone, PhoneOff, PhoneOutgoing, Radio, Sparkles } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/Toaster";
import { Waveform } from "@/components/merchant/Waveform";
import { CallAvatar, CallResult, CallTimeline, OutcomeCard, StatusPill, Transcript, TypingDots } from "@/components/calls/bits";
import {
  agentThinking,
  callSeconds,
  fmtDur,
  isActive,
  ISSUE_KIND,
  pickLive,
  PURPOSE,
  STATUS,
  useCall,
  useCallsList,
  useWallClock,
} from "@/components/calls/meta";
import { api, errorMessage } from "@/lib/api";
import { cn, relTime } from "@/lib/format";
import { invalidate } from "@/lib/query";
import type { Call, IssueKind } from "@/lib/types";

export interface CallFocus {
  id: string;
  at: number;
}

const REQ: Record<Call["requested_by"], string> = {
  distributor: "Distributor reported an issue",
  ops: "Placed by Paytm Ops",
  merchant: "The shop asked for this call",
  system: "Automatic",
};

function contextLine(c: Call) {
  const x = c.context ?? {};
  const parts: string[] = [];
  if (c.purpose === "issue") parts.push(ISSUE_KIND[x.issue_kind as IssueKind]?.en ?? "Order issue");
  if (x.sku) parts.push(String(x.sku));
  if (typeof x.cases === "number") parts.push(`${x.cases} cases`);
  if (x.eta) parts.push(`new time ${x.eta}`);
  return parts.join(" · ");
}

/** Ring the shop's app (web) or phone (pstn) with the same purpose and context as an earlier call. */
async function redial(c: Call, channel: "web" | "pstn") {
  if (!c.merchant) return;
  const context = Object.fromEntries(Object.entries(c.context ?? {}).filter(([k]) => !["phone_fallback", "accepted_at", "hangup_requested"].includes(k)));
  try {
    const n = await api.placeCall({ purpose: c.purpose, merchant_id: c.merchant.id, lang: c.lang, context, channel });
    toast(channel === "web" ? `Ringing ${c.merchant.name}'s app` : `Calling ${c.merchant.name}`, {
      tone: "success",
      body: channel === "web" ? "Full-screen incoming call in the Mohalla app. Unanswered after 30 s → no answer." : `Phone call queued to ${n.to_masked}.`,
    });
    void invalidate("ops:calls");
  } catch (e) {
    toast(channel === "web" ? "Couldn't ring the app" : "Couldn't place the call", { tone: "error", body: errorMessage(e) });
  }
}

export function ChannelBadge({ call: c, className }: { call: Pick<Call, "channel">; className?: string }) {
  const web = c.channel === "web";
  return (
    <span className={cn("inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[12px] font-medium", web ? "bg-brand-soft text-brand-ink" : "bg-surface text-ink-2 hairline", className)}>
      {web ? <AudioLines className="size-3.5" /> : <Phone className="size-3" />}
      {web ? "In-app" : "Phone"}
    </span>
  );
}

export function useOpsCalls() {
  return useCallsList("ops:calls", () => api.calls({ limit: 25 }), 1200, 4000);
}

export function LiveCalls({ focus, setFocus, onPlace }: { focus: CallFocus | null; setFocus: (f: CallFocus | null) => void; onPlace: () => void }) {
  const list = useOpsCalls();
  const calls = list.data;
  const live = pickLive(calls);
  const queued = (calls ?? []).filter((c) => c.status === "queued" && c.id !== live?.id).length;

  // Follow the live call, unless the operator picked one after that call was created.
  const pinned = focus && (calls ?? []).some((c) => c.id === focus.id) ? focus : null;
  const followLive = live && (!pinned || (pinned.id !== live.id && Date.parse(live.created_at) > pinned.at));
  const idle = calls?.find((c) => c.status === "completed") ?? calls?.[0];
  const focusCall = followLive ? live : pinned ? calls!.find((c) => c.id === pinned.id)! : idle;
  const showBackToLive = !!live && !!focusCall && focusCall.id !== live.id;

  return (
    <section id="live-calls" aria-label="Live calls" className="scroll-mt-24 overflow-hidden rounded-3xl bg-surface hairline shadow-[var(--shadow-soft)]">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pb-4 pt-5">
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-brand-soft text-brand-ink">
            <Headphones className="size-[18px]" />
          </span>
          <div>
            <p className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.01em] text-ink">
              Live calls
              {live && live.status !== "queued" && (
                <span className="inline-flex h-5 items-center gap-1.5 rounded-full bg-danger-soft px-2 text-[10.5px] font-bold uppercase tracking-[0.08em] text-danger">
                  <span className="relative flex size-1.5">
                    <span className="absolute inset-0 animate-ping rounded-full bg-danger opacity-70" />
                    <span className="relative size-1.5 rounded-full bg-danger" />
                  </span>
                  Live
                </span>
              )}
              {queued > 0 && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-ink-2 tabular">+{queued} waiting</span>}
            </p>
            <p className="text-[12.5px] text-ink-3">Mohalla Saathi (AI) on a real SIM or in the app · Hindi &amp; English · always says it&apos;s an AI</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {showBackToLive && (
            <Button size="sm" variant="ghost" onClick={() => setFocus(null)}>
              <ArrowLeft className="size-3.5" /> Back to live call
            </Button>
          )}
          <Button size="sm" variant="brand" onClick={onPlace}>
            <PhoneOutgoing className="size-3.5" /> Place a call
          </Button>
        </div>
      </div>

      {!calls ? (
        <div className="grid gap-4 px-6 pb-6 lg:grid-cols-2">
          <Skeleton className="h-[420px] rounded-3xl" />
          <Skeleton className="h-[420px] rounded-3xl" />
        </div>
      ) : !focusCall ? (
        <EmptyStage onPlace={onPlace} />
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={focusCall.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6, transition: { duration: 0.15 } }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          >
            <Stage seed={focusCall} />
          </motion.div>
        </AnimatePresence>
      )}

      {calls && calls.length > 0 && <RecentCalls calls={calls} focusId={focusCall?.id ?? null} onPick={(id) => setFocus({ id, at: Date.now() })} />}
    </section>
  );
}

function EmptyStage({ onPlace }: { onPlace: () => void }) {
  return (
    <div className="mx-6 mb-6 flex flex-col items-center rounded-3xl border border-dashed border-line-strong px-6 py-14 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-brand-soft text-brand-ink">
        <Radio className="size-7" />
      </span>
      <p className="mt-4 text-[16px] font-semibold text-ink">No calls yet</p>
      <p className="mt-1 max-w-md text-[13.5px] text-ink-2">
        Report an issue on a funded pool, or place a test call. The phone rings for real and the transcript streams in here.
      </p>
      <Button className="mt-5" variant="brand" onClick={onPlace}>
        <PhoneOutgoing className="size-4" /> Place a call
      </Button>
    </div>
  );
}

function Stage({ seed }: { seed: Call }) {
  const reduce = useReducedMotion();
  const q = useCall(seed.id, seed);
  const c = q.data ?? seed;
  const now = useWallClock();
  const [ending, setEnding] = useState(false);
  const [redialing, setRedialing] = useState<"web" | "pstn" | null>(null);
  const active = isActive(c);
  const secs = callSeconds(c, now);
  const name = c.merchant?.name ?? "Direct number";
  const offerPhone = c.channel === "web" && c.status === "no_answer" && c.context.phone_fallback === true;
  const again = async (channel: "web" | "pstn") => {
    setRedialing(channel);
    await redial(c, channel);
    setRedialing(null);
  };
  const owner = c.merchant?.owner_name ?? c.to_masked;
  const ctx = contextLine(c);
  const thinking = agentThinking(c);
  const turns = c.turns ?? [];
  const glow =
    c.status === "in_call"
      ? "bg-[radial-gradient(ellipse_at_top_left,color-mix(in_oklab,var(--ok)_22%,transparent),transparent_60%)]"
      : active
        ? "bg-[radial-gradient(ellipse_at_top_left,color-mix(in_oklab,var(--brand)_22%,transparent),transparent_60%)]"
        : "";

  const end = async () => {
    setEnding(true);
    try {
      await api.cancelCall(c.id);
      toast(c.status === "queued" ? "Call cancelled" : "Hanging up", { tone: "info", body: c.status === "queued" ? undefined : "The agent will end the call politely." });
      void invalidate("ops:calls");
      void invalidate(`call:${c.id}`);
    } catch (e) {
      toast("Couldn't end the call", { tone: "error", body: errorMessage(e) });
    } finally {
      setEnding(false);
    }
  };

  return (
    <div className="grid gap-4 px-6 pb-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {/* stage */}
      <div className="relative flex flex-col overflow-hidden rounded-3xl bg-surface-2/50 p-6 hairline">
        <div aria-hidden className={cn("pointer-events-none absolute inset-0 transition-opacity duration-700", glow)} />
        <div className="relative flex flex-wrap items-center gap-2">
          <StatusPill status={c.status} />
          <span className="inline-flex h-6 items-center rounded-full bg-surface px-2.5 text-[12px] font-medium text-ink-2 hairline">{PURPOSE[c.purpose].en}</span>
          <ChannelBadge call={c} />
          <span className="text-[12px] text-ink-3">{REQ[c.requested_by]}</span>
          <span className="ml-auto text-[12px] text-ink-3 tabular">{now ? relTime(c.created_at, now) : ""}</span>
        </div>

        <div className="relative mt-6 flex items-center gap-4">
          <CallAvatar status={c.status} size={72} />
          <div className="min-w-0">
            <p className="truncate text-[26px] font-semibold leading-tight tracking-[-0.03em] text-ink">{name}</p>
            <p className="mt-0.5 truncate text-[14px] text-ink-2">
              {c.merchant ? `${owner} · ` : ""}
              <span className="text-ink-3 tabular">{c.channel === "web" ? "Mohalla app" : c.to_masked}</span>
              <span className="text-ink-3"> · {c.lang === "hi" ? "हिन्दी" : "English"}</span>
            </p>
          </div>
        </div>
        {ctx && <p className="relative mt-4 rounded-2xl bg-surface/70 px-4 py-2.5 text-[13px] text-ink-2 hairline">{ctx}{c.context.note ? <span className="text-ink-3"> — “{String(c.context.note)}”</span> : null}</p>}

        <div className="relative mt-6 flex items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-3">
              {c.status === "in_call" ? "On the line" : active ? "Status" : c.duration_seconds != null ? "Duration" : "Result"}
            </p>
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={c.status === "in_call" ? "timer" : c.status}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.25 }}
                className="mt-1 text-[44px] font-semibold leading-none tracking-[-0.04em] text-ink tabular"
              >
                {c.status === "in_call" ? fmtDur(secs) : c.status === "queued" ? "In queue" : c.status === "dialing" ? "Dialing…" : c.status === "ringing" ? "Ringing…" : c.duration_seconds != null ? fmtDur(c.duration_seconds) : STATUS[c.status].en}
              </motion.p>
            </AnimatePresence>
          </div>
          {active ? (
            <Button size="sm" variant="danger" loading={ending} onClick={() => void end()}>
              <PhoneOff className="size-3.5" /> {c.status === "queued" ? "Cancel" : "End call"}
            </Button>
          ) : c.merchant ? (
            <div className="flex flex-wrap justify-end gap-2">
              {offerPhone && (
                <Button size="sm" variant="primary" loading={redialing === "pstn"} disabled={!!redialing} onClick={() => void again("pstn")}>
                  <Phone className="size-3.5" /> Call by phone instead
                </Button>
              )}
              <Button size="sm" variant="outline" loading={redialing === "web"} disabled={!!redialing} onClick={() => void again("web")}>
                <AudioLines className="size-3.5" /> Call in app
              </Button>
            </div>
          ) : null}
        </div>

        <div className="relative mt-5 h-12">
          <Waveform analyser={null} active={c.status === "in_call" && !reduce} className={cn("h-full w-full transition-opacity duration-500", c.status === "in_call" ? "opacity-100" : "opacity-40")} />
        </div>

        <CallTimeline status={c.status} className="relative mt-6" />

        <AnimatePresence initial={false}>
          {!active && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }} className="relative overflow-hidden">
              <OutcomeCard call={c} className="mt-6" />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* transcript */}
      <div className="flex min-h-[460px] flex-col rounded-3xl bg-surface-2/30 hairline">
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <p className="flex items-center gap-2 text-[13.5px] font-semibold text-ink">
            <Sparkles className="size-4 text-brand-ink" /> {active ? "Live transcript" : "Transcript"}
          </p>
          <span className="flex items-center gap-2 text-[12px] text-ink-3">
            {thinking && (
              <span className="inline-flex items-center gap-1.5 text-brand-ink">
                <TypingDots dotClass="bg-brand-ink" className="h-3" /> thinking
              </span>
            )}
            <span className="tabular">{turns.filter((t) => t.role !== "system").length} turns</span>
          </span>
        </div>
        <Transcript
          key={c.id}
          turns={turns}
          thinking={thinking}
          lang="en"
          callerName={c.merchant?.owner_name ?? "Caller"}
          startAt={c.answered_at}
          className="h-[440px] flex-1 px-5 py-4"
          empty={<TranscriptEmpty call={c} />}
        />
      </div>
    </div>
  );
}

function TranscriptEmpty({ call: c }: { call: Call }) {
  const active = isActive(c);
  return (
    <div className="grid h-full place-items-center text-center">
      <div>
        {active ? (
          <div className="mx-auto flex h-10 items-end justify-center gap-1" aria-hidden>
            {[0, 1, 2, 3, 4].map((i) => (
              <motion.span key={i} className="w-1.5 rounded-full bg-brand/50" animate={{ height: [8, 22, 8] }} transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.12, ease: "easeInOut" }} />
            ))}
          </div>
        ) : (
          <PhoneOff className="mx-auto size-6 text-ink-3" />
        )}
        <p className="mt-3 text-[14px] font-medium text-ink-2">
          {c.status === "queued"
            ? "Waiting for the phone line"
            : active
              ? `Waiting for ${c.merchant?.owner_name.split(" ")[0] ?? "them"} to pick up${c.channel === "web" ? " in the app" : ""}…`
              : "No conversation recorded"}
        </p>
        <p className="mt-1 text-[12.5px] text-ink-3">
          {active
            ? "Every word appears here the moment it's spoken."
            : c.status === "no_answer"
              ? c.error === "Call declined"
                ? "The shopkeeper declined the call in the app."
                : c.context.phone_fallback === true
                  ? "No answer in the app. They allow phone calls: try their phone."
                  : "The shopkeeper didn't answer."
              : ""}
        </p>
      </div>
    </div>
  );
}

function RecentCalls({ calls, focusId, onPick }: { calls: Call[]; focusId: string | null; onPick: (id: string) => void }) {
  const now = useWallClock();
  return (
    <div className="border-t border-line">
      <div className="flex items-center justify-between px-6 pb-2 pt-4">
        <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">Recent calls</p>
        <span className="text-[12px] text-ink-3 tabular">{calls.length} shown</span>
      </div>
      <div className="overflow-x-auto pb-2">
        <table className="w-full min-w-[860px] text-left">
          <thead>
            <tr className="text-[11.5px] font-medium uppercase tracking-[0.06em] text-ink-3">
              <th className="pb-2 pl-6 pr-3 font-medium">Status</th>
              <th className="px-3 pb-2 font-medium">Shop</th>
              <th className="px-3 pb-2 font-medium">Purpose</th>
              <th className="px-3 pb-2 font-medium">Number</th>
              <th className="px-3 pb-2 font-medium">Started</th>
              <th className="px-3 pb-2 font-medium">Duration</th>
              <th className="pb-2 pl-3 pr-6 font-medium">Outcome</th>
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
              {calls.map((c) => {
                const on = c.id === focusId;
                const secs = callSeconds(c, now);
                return (
                  <motion.tr
                    key={c.id}
                    layout="position"
                    initial={{ opacity: 0, backgroundColor: "var(--brand-soft)" }}
                    animate={{ opacity: 1, backgroundColor: "rgba(0,0,0,0)" }}
                    transition={{ duration: 0.4, backgroundColor: { duration: 2 } }}
                    onClick={() => onPick(c.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onPick(c.id);
                      }
                    }}
                    tabIndex={0}
                    aria-selected={on}
                    className={cn("cursor-pointer border-t border-line outline-none transition-colors hover:bg-surface-2/60 focus-visible:bg-surface-2/60", on && "bg-surface-2/50")}
                  >
                    <td className="relative py-3 pl-6 pr-3">
                      {on && <motion.span layoutId="call-row-sel" className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-brand" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                      <StatusPill status={c.status} />
                    </td>
                    <td className="px-3 py-3">
                      <p className="max-w-[220px] truncate text-[14px] font-medium text-ink">{c.merchant?.name ?? "Direct number"}</p>
                      {c.merchant && <p className="text-[12px] text-ink-3">{c.merchant.owner_name}</p>}
                    </td>
                    <td className="px-3 py-3 text-[13px] text-ink-2">{PURPOSE[c.purpose].en}</td>
                    <td className="px-3 py-3 text-[12.5px] text-ink-3 tabular">{c.channel === "web" ? <ChannelBadge call={c} /> : c.to_masked}</td>
                    <td className="px-3 py-3 text-[13px] text-ink-2 tabular">{now ? relTime(c.created_at, now) : ""}</td>
                    <td className="px-3 py-3 text-[13px] text-ink-2 tabular">{secs != null ? fmtDur(secs) : "—"}</td>
                    <td className="py-3 pl-3 pr-6">{c.status === "completed" && c.outcome.choice ? <CallResult call={c} /> : <span className="text-[13px] text-ink-3">—</span>}</td>
                  </motion.tr>
                );
              })}
            </AnimatePresence>
          </tbody>
        </table>
      </div>
    </div>
  );
}
