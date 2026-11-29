"use client";

import { useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import { invalidate, setQueryData } from "@/lib/query";
import type { Call, WebCallSession } from "@/lib/types";
import { WebCallClient, type EndReason, type WebCallPhase } from "./client";

/**
 * One in-app call at a time, shared by the whole merchant app (the incoming-call screen, the in-call screen
 * and the "Call Saathi" buttons). The audio client lives here, not in a component, so remounts (route
 * changes, React strict mode) never hang up the call.
 */
export interface WebCallState {
  /** ringing in the app right now (from GET /m/incoming-call) */
  incoming: Call | null;
  active: null | {
    session: WebCallSession;
    /** ?mocks=1: no audio, the mock API plays the conversation */
    mock: boolean;
    phase: WebCallPhase;
    muted: boolean;
    startedAt: number;
    ended: null | { reason: EndReason; detail?: string; at: number };
  };
  busy: boolean;
}

let state: WebCallState = { incoming: null, active: null, busy: false };
let client: WebCallClient | null = null;
const subs = new Set<() => void>();
const declined = new Set<string>();

function set(patch: Partial<WebCallState>) {
  state = { ...state, ...patch };
  subs.forEach((s) => s());
}
function patchActive(p: Partial<NonNullable<WebCallState["active"]>>) {
  if (state.active) set({ active: { ...state.active, ...p } });
}

export function useWebCall() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => state,
    () => state,
  );
}
export const webCallClient = () => client;

function begin(session: WebCallSession) {
  const mock = session.ws_url.startsWith("mock:");
  setQueryData(`call:${session.call.id}`, session.call);
  set({ incoming: null, active: { session, mock, phase: mock ? "live" : "connecting", muted: false, startedAt: Date.now(), ended: null } });
  void invalidate("m:calls");
  if (mock) return;
  client?.hangup();
  const c = new WebCallClient(session.ws_url, session.call.id, session.token, {
    onPhase: (phase) => {
      if (client === c) patchActive({ phase });
    },
    onEnd: (reason, detail) => {
      if (client !== c) return;
      patchActive({ phase: "ended", ended: { reason, detail, at: Date.now() } });
      void invalidate("m:calls");
      void invalidate(`call:${session.call.id}`);
    },
  });
  client = c;
  if (process.env.NODE_ENV !== "production") (window as unknown as { __mohallaWebCall?: WebCallClient }).__mohallaWebCall = c;
  void c.start().catch(() => {
    patchActive({ phase: "ended", ended: { reason: "error", detail: "audio-failed", at: Date.now() } });
  });
}

/** "Call Saathi" (in the app). Throws the API error so the caller can toast it. */
export async function startWebCall() {
  if (state.busy || (state.active && !state.active.ended)) return;
  set({ busy: true });
  try {
    begin(await api.webCall());
  } finally {
    set({ busy: false });
  }
}

export async function acceptIncoming(call: Call) {
  set({ busy: true });
  try {
    begin(await api.webAccept(call.id));
  } finally {
    set({ busy: false });
  }
}

export async function declineIncoming(call: Call) {
  declined.add(call.id);
  set({ incoming: null });
  try {
    await api.webDecline(call.id);
  } catch {
    /* it may have timed out already */
  }
  void invalidate("m:calls");
}

export function setMuted(muted: boolean) {
  client?.setMuted(muted);
  patchActive({ muted });
}

export async function hangUp() {
  const a = state.active;
  if (!a || a.ended) return;
  if (a.mock) {
    patchActive({ phase: "ending" });
    try {
      await api.cancelCall(a.session.call.id);
    } catch {
      /* ignore */
    }
    patchActive({ phase: "ended", ended: { reason: "you", at: Date.now() } });
    void invalidate("m:calls");
    return;
  }
  client?.hangup();
}

/** Mock calls end on their own (the scripted conversation finishes). */
export function markEnded(reason: EndReason) {
  if (state.active && !state.active.ended) patchActive({ phase: "ended", ended: { reason, at: Date.now() } });
}

export function closeCallScreen() {
  client = null;
  set({ active: null });
}

export function setIncoming(call: Call | null) {
  if (call && declined.has(call.id)) call = null;
  if (state.active && !state.active.ended) call = null; // already on a call
  if ((state.incoming?.id ?? null) !== (call?.id ?? null)) set({ incoming: call });
}
