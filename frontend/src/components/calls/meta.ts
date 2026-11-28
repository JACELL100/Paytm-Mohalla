"use client";

import { useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/query";
import type { Call, CallPurpose, CallStatus, IssueKind, Lang } from "@/lib/types";

export const ACTIVE_STATUSES: CallStatus[] = ["queued", "dialing", "ringing", "in_call"];
export const isActive = (c: Pick<Call, "status"> | null | undefined) => !!c && ACTIVE_STATUSES.includes(c.status);
export const isLive = (c: Pick<Call, "status"> | null | undefined) => !!c && (c.status === "dialing" || c.status === "ringing" || c.status === "in_call");

type Bi = { en: string; hi: string };
export type Tone = "neutral" | "brand" | "ok" | "warn" | "danger";

export const STATUS: Record<CallStatus, Bi & { tone: Tone }> = {
  queued: { en: "Queued", hi: "कतार में", tone: "neutral" },
  dialing: { en: "Dialing", hi: "नंबर मिला रहे हैं", tone: "brand" },
  ringing: { en: "Ringing", hi: "घंटी बज रही है", tone: "brand" },
  in_call: { en: "On call", hi: "बात चल रही है", tone: "ok" },
  completed: { en: "Completed", hi: "पूरा हुआ", tone: "ok" },
  no_answer: { en: "No answer", hi: "जवाब नहीं मिला", tone: "warn" },
  failed: { en: "Failed", hi: "कॉल नहीं लगा", tone: "danger" },
  cancelled: { en: "Cancelled", hi: "रद्द", tone: "neutral" },
};

/** Short step labels for the timeline. */
export const STEPS: { key: "queued" | "dialing" | "ringing" | "in_call" | "done"; en: string; hi: string }[] = [
  { key: "queued", en: "Queued", hi: "कतार" },
  { key: "dialing", en: "Dialing", hi: "डायल" },
  { key: "ringing", en: "Ringing", hi: "घंटी" },
  { key: "in_call", en: "On call", hi: "बात" },
  { key: "done", en: "Done", hi: "पूरा" },
];

export function stepIndex(s: CallStatus) {
  return s === "queued" ? 0 : s === "dialing" ? 1 : s === "ringing" ? 2 : s === "in_call" ? 3 : 4;
}

export const PURPOSE: Record<CallPurpose, Bi> = {
  issue: { en: "Order issue", hi: "ऑर्डर में समस्या" },
  pool_closing: { en: "Pool closing", hi: "Pool बंद हो रहा है" },
  delivery: { en: "Delivery", hi: "Delivery" },
  repayment: { en: "Repayment", hi: "किस्त" },
  assist: { en: "Help call", hi: "मदद कॉल" },
  test: { en: "Test call", hi: "टेस्ट कॉल" },
};

export const CHOICE: Record<string, Bi & { tone: Tone }> = {
  wait: { en: "Will wait", hi: "इंतज़ार करेंगे", tone: "brand" },
  refund: { en: "Wants refund", hi: "पैसे वापस", tone: "warn" },
  callback: { en: "Call back", hi: "बाद में कॉल", tone: "neutral" },
  joined: { en: "Joining", hi: "जुड़ेंगे", tone: "ok" },
  declined: { en: "Declined", hi: "मना किया", tone: "danger" },
  ok: { en: "All good", hi: "ठीक है", tone: "ok" },
};

export function choiceMeta(choice: string | undefined | null) {
  if (!choice) return null;
  return CHOICE[choice] ?? { en: choice.charAt(0).toUpperCase() + choice.slice(1).replace(/_/g, " "), hi: choice, tone: "neutral" as Tone };
}

export const ISSUE_KIND: Record<IssueKind, Bi & { sub: string }> = {
  delayed: { en: "Delayed", hi: "देरी", sub: "Delivery will be late" },
  short_stock: { en: "Short on stock", hi: "माल कम", sub: "Can't send the full quantity" },
  cannot_deliver: { en: "Can't deliver", hi: "डिलीवरी नहीं", sub: "This order won't be delivered" },
  other: { en: "Other", hi: "अन्य", sub: "Something else shops should know" },
};

export const L = (b: Bi, lang: Lang) => b[lang];

export const toneClass: Record<Tone, string> = {
  neutral: "bg-surface-2 text-ink-2",
  brand: "bg-brand-soft text-brand-ink",
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger",
};
export const toneDot: Record<Tone, string> = {
  neutral: "bg-ink-3",
  brand: "bg-brand",
  ok: "bg-ok",
  warn: "bg-warn",
  danger: "bg-danger",
};

/** "1:24" from seconds. */
export function fmtDur(sec: number | null | undefined) {
  if (sec == null || !isFinite(sec)) return "—";
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

/** Wall-clock time in IST, e.g. "4:05 pm". */
export function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
}

/** Seconds on the line so far (live) or the final duration. */
export function callSeconds(c: Call, now: number) {
  if (c.duration_seconds != null) return c.duration_seconds;
  if (c.answered_at && c.status === "in_call") return Math.max(0, (now - Date.parse(c.answered_at)) / 1000);
  return null;
}

/** The agent is "thinking" when the shopkeeper spoke last (or nobody yet) and the call is live. */
export function agentThinking(c: Call | undefined) {
  if (!c || c.status !== "in_call") return false;
  const last = c.turns?.filter((t) => t.role !== "system").at(-1);
  return !last || last.role === "caller";
}

/** "Name: Name hasn't added a phone number yet" → { name, reason: "hasn't added a phone number yet" } */
export function parseSkipped(s: string) {
  const i = s.indexOf(": ");
  if (i < 0) return { name: "", reason: s };
  const name = s.slice(0, i);
  let reason = s.slice(i + 2);
  if (reason.startsWith(name)) reason = reason.slice(name.length).trim();
  return { name, reason };
}

/** Group skipped reasons: [{reason, names}] */
export function groupSkipped(list: string[]) {
  const map = new Map<string, string[]>();
  list.forEach((s) => {
    const { name, reason } = parseSkipped(s);
    map.set(reason, [...(map.get(reason) ?? []), name]);
  });
  return [...map.entries()].map(([reason, names]) => ({ reason, names }));
}

/* ---------------------------------------------------------------- wall clock (calls use real time) */

let wallNow = 0;
let wallTimer: ReturnType<typeof setInterval> | null = null;
const wallSubs = new Set<() => void>();
function wallSubscribe(cb: () => void) {
  wallSubs.add(cb);
  if (!wallTimer) {
    wallNow = Date.now();
    wallTimer = setInterval(() => {
      wallNow = Date.now();
      wallSubs.forEach((s) => s());
    }, 500);
  }
  return () => {
    wallSubs.delete(cb);
    if (!wallSubs.size && wallTimer) {
      clearInterval(wallTimer);
      wallTimer = null;
    }
  };
}
/** Real wall-clock ms, ticking twice a second (0 during SSR). */
export function useWallClock() {
  return useSyncExternalStore(
    wallSubscribe,
    () => wallNow || (wallNow = Date.now()),
    () => 0,
  );
}

/* ---------------------------------------------------------------- queries */

/** A list of calls, polled fast while any of them is active. */
export function useCallsList(key: string | null, fn: () => Promise<Call[]>, fast = 1200, slow = 4000) {
  const peek = useQuery<Call[]>(key, fn, { staleMs: 1000 });
  const active = peek.data?.some(isActive) ?? false;
  return useQuery<Call[]>(key, fn, { interval: active ? fast : slow, staleMs: 1000 });
}

/** The call actually on the line: in_call > ringing > dialing > queued; oldest first within a status. */
export function pickLive(calls: Call[] | undefined) {
  const rank: Partial<Record<CallStatus, number>> = { in_call: 0, ringing: 1, dialing: 2, queued: 3 };
  return (calls ?? [])
    .filter(isActive)
    .sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || Date.parse(a.created_at) - Date.parse(b.created_at))[0];
}

/** A single call with its transcript; polls every second while the call is active. */
export function useCall(id: string | null | undefined, seed?: Call) {
  const key = id ? `call:${id}` : null;
  const peek = useQuery<Call>(key, () => api.call(id!), { staleMs: 800 });
  const status = peek.data?.status ?? seed?.status;
  const active = status ? ACTIVE_STATUSES.includes(status) : true;
  const q = useQuery<Call>(key, () => api.call(id!), { interval: active ? 1000 : undefined, staleMs: 800 });
  return { ...q, data: q.data ?? (seed && seed.id === id ? seed : undefined) };
}
