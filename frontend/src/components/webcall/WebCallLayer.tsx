"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AudioLines, Mic, MicOff, Phone, PhoneOff, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/Toaster";
import { Waveform } from "@/components/merchant/Waveform";
import { fmtDur, ISSUE_KIND, PURPOSE, useCall, useWallClock } from "@/components/calls/meta";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import { useMerchantLayout } from "@/lib/merchant-view";
import type { Call, IssueKind, Lang } from "@/lib/types";
import { startRingtone } from "@/lib/webcall/client";
import {
  acceptIncoming,
  closeCallScreen,
  declineIncoming,
  hangUp,
  markEnded,
  setIncoming,
  setMuted,
  useWebCall,
  webCallClient,
} from "@/lib/webcall/store";

const POLL_MS = 3000;
type ActiveCall = NonNullable<ReturnType<typeof useWebCall>["active"]>;
const FINAL = ["completed", "no_answer", "failed", "cancelled"];

export const wcT = {
  incoming: { hi: "साथी कॉल कर रही है", en: "Saathi is calling" },
  app_call: { hi: "ऐप कॉल · AI", en: "App call · AI" },
  accept: { hi: "उठाएँ", en: "Accept" },
  decline: { hi: "मना करें", en: "Decline" },
  connecting: { hi: "साथी से जुड़ रहे हैं…", en: "Connecting to Saathi…" },
  speaking: { hi: "साथी बोल रही है", en: "Saathi is speaking" },
  listening: { hi: "सुन रही है — बोलिए", en: "Listening — go ahead" },
  thinking: { hi: "सोच रही है…", en: "Thinking…" },
  ending: { hi: "कॉल ख़त्म हो रही है…", en: "Ending the call…" },
  ended: { hi: "कॉल ख़त्म हुई", en: "Call ended" },
  mute: { hi: "म्यूट", en: "Mute" },
  unmute: { hi: "अनम्यूट", en: "Unmute" },
  end: { hi: "काटें", en: "End" },
  close: { hi: "बंद करें", en: "Close" },
  you: { hi: "आप", en: "You" },
  saathi_ai: { hi: "साथी · AI", en: "Saathi · AI" },
  pickup_failed: { hi: "कॉल नहीं उठ पाई", en: "Couldn't pick up" },
  muted_note: { hi: "माइक बंद है — साथी आपको नहीं सुन रही", en: "Mic is off — Saathi can't hear you" },
  ai_note: { hi: "साथी एक AI है · कभी OTP या PIN नहीं माँगती", en: "Saathi is an AI · never asks for OTP or PIN" },
  err_mic: { hi: "माइक की अनुमति नहीं मिली। ब्राउज़र में माइक चालू करें।", en: "Microphone blocked. Allow the mic in your browser." },
  err_connect: { hi: "साथी से जुड़ नहीं पाए। थोड़ी देर में फिर कोशिश करें।", en: "Couldn't reach Saathi. Try again in a moment." },
  err_dropped: { hi: "कनेक्शन टूट गया।", en: "The connection dropped." },
  err_generic: { hi: "कॉल नहीं चल पाई।", en: "The call couldn't continue." },
} satisfies Record<string, { hi: string; en: string }>;

function purposeLine(c: Call, lang: Lang) {
  const base = PURPOSE[c.purpose]?.[lang] ?? "";
  const sku = (lang === "hi" ? c.context.sku_hi || c.context.sku : c.context.sku) as string | undefined;
  if (c.purpose === "issue") {
    const k = ISSUE_KIND[c.context.issue_kind as IssueKind];
    return [k ? k[lang] : base, sku].filter(Boolean).join(" · ");
  }
  if (c.purpose === "assist") return lang === "hi" ? "आपकी मदद के लिए" : "Here to help";
  return sku ? `${base} · ${sku}` : base;
}

/** Mounted once in the merchant layout: polls for incoming in-app calls and shows the call screens. */
export function WebCallLayer() {
  const st = useWebCall();
  const onCall = !!st.active;

  useEffect(() => {
    if (onCall) return;
    let alive = true;
    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await api.incomingCall();
        if (alive) setIncoming(r.call);
      } catch {
        /* offline / not a merchant: try again next tick */
      }
    };
    void poll();
    const t = setInterval(poll, POLL_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [onCall]);

  return (
    <AnimatePresence>
      {st.active ? (
        <InCallScreen key={`in-${st.active.session.call.id}`} seed={st.active} />
      ) : st.incoming ? (
        <IncomingScreen key={`ring-${st.incoming.id}`} call={st.incoming} busy={st.busy} />
      ) : null}
    </AnimatePresence>
  );
}

/* ---------------------------------------------------------------- shared backdrop */

function Backdrop({ children, tone = "brand" }: { children: React.ReactNode; tone?: "brand" | "ok" }) {
  const desktop = useMerchantLayout() === "desktop";
  const screen = (
    <motion.div
      role="dialog"
      aria-modal="true"
      initial={{ opacity: 0, y: 16, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 16, scale: 0.985, transition: { duration: 0.2 } }}
      transition={{ type: "spring", stiffness: 320, damping: 34 }}
      className={cn(
        "flex flex-col overflow-hidden bg-[linear-gradient(180deg,#0A3D85_0%,#002E6E_48%,#001A40_100%)] text-white",
        desktop
          ? "relative h-[min(760px,calc(100dvh-48px))] w-[392px] max-w-full rounded-[40px] shadow-[var(--shadow-float)] ring-1 ring-white/10"
          : "absolute inset-0 z-[80]",
      )}
    >
      {/* a quiet top light that warms to green while Saathi speaks */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 h-64 transition-opacity duration-700",
          "bg-[radial-gradient(120%_100%_at_50%_0%,rgba(255,255,255,0.10),transparent_70%)]",
        )}
      />
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(120%_100%_at_50%_0%,rgba(47,209,118,0.14),transparent_70%)] transition-opacity duration-700",
          tone === "ok" ? "opacity-100" : "opacity-0",
        )}
      />
      <div className="relative flex min-h-0 flex-1 flex-col px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(3.25rem,env(safe-area-inset-top))]">{children}</div>
    </motion.div>
  );
  if (!desktop) return screen;
  // Desktop website layout: the call screen floats as a phone-sized card over a dimmed viewport.
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.22 } }}
      className="fixed inset-0 z-[80] grid place-items-center bg-[#020611]/50 p-6 backdrop-blur-xl"
    >
      {screen}
    </motion.div>
  );
}

function SaathiOrb({ size = 132, speaking, ringing, level }: { size?: number; speaking?: boolean; ringing?: boolean; level?: number }) {
  const reduce = useReducedMotion();
  return (
    <span className="relative grid place-items-center" style={{ width: size * 1.9, height: size * 1.9 }}>
      {(ringing || speaking) && !reduce && (
        <>
          <span className={cn("absolute rounded-full animate-pulse-ring", ringing ? "bg-white/15" : "bg-[#2fd176]/20")} style={{ width: size, height: size }} />
          <span className={cn("absolute rounded-full animate-pulse-ring [animation-delay:1.2s]", ringing ? "bg-white/10" : "bg-[#2fd176]/12")} style={{ width: size, height: size }} />
        </>
      )}
      <motion.span
        className={cn(
          "relative grid place-items-center rounded-full ring-1 ring-white/25 transition-[background,box-shadow] duration-700",
          speaking ? "bg-[#12A150] shadow-[0_24px_60px_-20px_rgba(47,209,118,0.7)]" : "bg-[#00BAF2] shadow-[0_24px_60px_-20px_rgba(0,186,242,0.7)]",
        )}
        style={{ width: size, height: size }}
        animate={reduce ? undefined : ringing ? { scale: [1, 1.035, 1] } : { scale: 1 + Math.min(0.1, (level ?? 0) * 0.8) }}
        transition={ringing ? { duration: 1.8, repeat: Infinity, ease: "easeInOut" } : { type: "spring", stiffness: 300, damping: 24 }}
      >
        <AudioLines className="text-white" style={{ width: size * 0.36, height: size * 0.36 }} strokeWidth={1.75} />
      </motion.span>
    </span>
  );
}

/* ---------------------------------------------------------------- incoming */

function IncomingScreen({ call, busy }: { call: Call; busy: boolean }) {
  const { lang } = useLang();
  const hi = lang === "hi";
  useEffect(() => startRingtone(), []);

  const accept = async () => {
    try {
      await acceptIncoming(call);
    } catch (e) {
      toast(wcT.pickup_failed[lang], { tone: "error", body: errorMessage(e) });
      setIncoming(null);
    }
  };

  return (
    <Backdrop>
      <div className="text-center">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[12px] font-medium text-white/80">
          <span className="relative flex size-1.5">
            <span className="absolute inset-0 animate-ping rounded-full bg-[#2fd176] opacity-75" />
            <span className="relative size-1.5 rounded-full bg-[#2fd176]" />
          </span>
          <span className={hi ? "lang-hi" : undefined}>{wcT.app_call[lang]}</span>
        </p>
        <h2 className={cn("mt-5 text-[30px] font-semibold leading-tight tracking-[-0.035em] text-balance", hi && "lang-hi")}>{wcT.incoming[lang]}</h2>
        <p className={cn("mt-1.5 text-[15px] text-white/65", hi && "lang-hi")}>Mohalla Saathi · {purposeLine(call, lang)}</p>
      </div>
      <div className="grid flex-1 place-items-center">
        <SaathiOrb ringing />
      </div>
      <p className={cn("mb-7 flex items-center justify-center gap-1.5 text-[12.5px] text-white/60", hi && "lang-hi")}>
        <ShieldCheck className="size-3.5 text-[#2fd176]" /> {wcT.ai_note[lang]}
      </p>
      <div className="flex items-start justify-around">
        <RoundAction label={wcT.decline[lang]} hi={hi} onClick={() => void declineIncoming(call)} disabled={busy} className="bg-[#E5484D] shadow-[0_14px_30px_-14px_rgba(229,72,77,0.9)]">
          <PhoneOff className="size-7" />
        </RoundAction>
        <RoundAction label={wcT.accept[lang]} hi={hi} onClick={() => void accept()} disabled={busy} bounce className="bg-[#12A150] shadow-[0_14px_30px_-14px_rgba(18,161,80,0.95)]">
          <Phone className={cn("size-7", busy && "animate-pulse")} />
        </RoundAction>
      </div>
    </Backdrop>
  );
}

function RoundAction({ children, label, hi, onClick, disabled, className, bounce, pressed }: { children: React.ReactNode; label: string; hi: boolean; onClick: () => void; disabled?: boolean; className?: string; bounce?: boolean; pressed?: boolean }) {
  const reduce = useReducedMotion();
  return (
    <div className="flex flex-col items-center gap-2.5">
      <motion.button
        type="button"
        whileHover={{ scale: 1.04 }}
        whileTap={{ scale: 0.92 }}
        animate={bounce && !reduce ? { scale: [1, 1.05, 1] } : undefined}
        transition={bounce ? { duration: 1.8, repeat: Infinity, ease: "easeInOut" } : { type: "spring", stiffness: 500, damping: 30 }}
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        aria-pressed={pressed}
        className={cn("grid size-[72px] place-items-center rounded-full text-white transition disabled:opacity-60", className)}
      >
        {children}
      </motion.button>
      <span className={cn("text-[13px] font-medium text-white/75", hi && "lang-hi")}>{label}</span>
    </div>
  );
}

/* ---------------------------------------------------------------- in call */

function useAgentActivity(mock: boolean, call: Call | undefined) {
  const [state, set] = useState({ speaking: false, level: 0, out: null as AnalyserNode | null, mic: null as AnalyserNode | null });
  const buf = useRef<Uint8Array<ArrayBuffer> | null>(null);
  useEffect(() => {
    const t = setInterval(() => {
      const c = webCallClient();
      if (mock || !c) {
        const last = call?.turns?.filter((x) => x.role !== "system").at(-1);
        const speaking = !!last && last.role === "agent" && Date.now() - Date.parse(last.at) < Math.min(9000, 1200 + last.text.length * 60);
        set((s) => (s.speaking === speaking ? s : { ...s, speaking, level: speaking ? 0.06 : 0 }));
        return;
      }
      const a = c.outAnalyser;
      let level = 0;
      if (a) {
        if (!buf.current || buf.current.length !== a.fftSize) buf.current = new Uint8Array(a.fftSize);
        a.getByteTimeDomainData(buf.current);
        let sum = 0;
        for (let i = 0; i < buf.current.length; i++) {
          const v = (buf.current[i] - 128) / 128;
          sum += v * v;
        }
        level = Math.sqrt(sum / buf.current.length);
      }
      const speaking = c.agentSpeaking();
      set((s) => (s.speaking === speaking && Math.abs(s.level - level) < 0.01 && s.out === c.outAnalyser && s.mic === c.micAnalyser ? s : { speaking, level, out: c.outAnalyser, mic: c.micAnalyser }));
    }, 120);
    return () => clearInterval(t);
  }, [mock, call]);
  return state;
}

function InCallScreen({ seed }: { seed: ActiveCall }) {
  const { lang } = useLang();
  const hi = lang === "hi";
  const st = useWebCall();
  // while the screen animates out st.active is already null: AnimatePresence keeps the old `seed` prop
  const a = st.active && st.active.session.call.id === seed.session.call.id ? st.active : seed;
  const q = useCall(a.session.call.id, a.session.call);
  const c = q.data ?? a.session.call;
  const now = useWallClock();
  const act = useAgentActivity(a.mock, c);
  const ended = a.ended;

  // mock calls (and calls ended from outside) finish when the server says so
  useEffect(() => {
    if (!ended && FINAL.includes(c.status) && (a.mock || a.phase === "connecting")) markEnded("agent");
  }, [c.status, ended, a.mock, a.phase]);
  // the ended card closes itself
  useEffect(() => {
    if (!ended) return;
    const t = setTimeout(closeCallScreen, ended.reason === "error" ? 9000 : 6000);
    return () => clearTimeout(t);
  }, [ended]);
  useEffect(() => {
    if (ended?.reason === "error" || ended?.reason === "dropped") {
      const msg = ended.detail === "mic-denied" ? wcT.err_mic : ended.detail === "connect-failed" ? wcT.err_connect : ended.reason === "dropped" ? wcT.err_dropped : wcT.err_generic;
      toast(msg[lang], { tone: "error" });
    }
  }, [ended, lang]);

  const liveSince = c.answered_at ? Date.parse(c.answered_at) : a.phase === "live" ? a.startedAt : null;
  const secs = ended && c.duration_seconds != null ? c.duration_seconds : liveSince && now ? Math.max(0, ((ended?.at ?? now) - liveSince) / 1000) : null;
  const turns = (c.turns ?? []).filter((t) => t.role !== "system");
  const lastAgent = [...turns].reverse().find((t) => t.role === "agent");
  const lastCaller = [...turns].reverse().find((t) => t.role === "caller");
  const callerLatest = !!lastCaller && (!lastAgent || Date.parse(lastCaller.at) > Date.parse(lastAgent.at));

  const status = ended
    ? wcT.ended
    : a.phase === "connecting"
      ? wcT.connecting
      : a.phase === "ending"
        ? wcT.ending
        : act.speaking
          ? wcT.speaking
          : callerLatest
            ? wcT.thinking
            : wcT.listening;

  return (
    <Backdrop tone={act.speaking && !ended ? "ok" : "brand"}>
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[12px] font-medium text-white/80">
          <AudioLines className="size-3.5" />
          <span className={hi ? "lang-hi" : undefined}>{wcT.app_call[lang]}</span>
        </span>
        <span className="tabular text-[17px] font-semibold tracking-[-0.02em] text-white/90" aria-label="Call time">
          {secs != null ? fmtDur(secs) : "0:00"}
        </span>
      </div>

      <div className="mt-5 text-center">
        <p className={cn("text-[13px] text-white/55", hi && "lang-hi")}>Mohalla Saathi · {purposeLine(c, lang)}</p>
        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={status.en}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className={cn("mt-1 text-[22px] font-semibold tracking-[-0.025em]", hi && "lang-hi")}
            aria-live="polite"
          >
            {status[lang]}
          </motion.p>
        </AnimatePresence>
      </div>

      <div className="grid place-items-center py-2">
        <SaathiOrb size={112} speaking={act.speaking && !ended} ringing={a.phase === "connecting"} level={act.level} />
        <div className="-mt-6 h-10 w-48">
          <Waveform analyser={act.speaking ? act.out : act.mic} active={!ended && a.phase !== "connecting" && !a.muted} className="h-full w-full opacity-80" />
        </div>
      </div>

      {/* live captions */}
      <div className="flex min-h-0 flex-1 flex-col justify-end gap-2.5 pb-5" aria-live="polite">
        <AnimatePresence initial={false} mode="popLayout">
          {lastAgent && (
            <motion.p
              key={`a-${lastAgent.at}`}
              layout
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: callerLatest ? 0.55 : 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ type: "spring", stiffness: 380, damping: 34 }}
              className={cn("line-clamp-4 rounded-[22px] bg-white/[0.08] px-4 py-3 text-[16px] leading-snug ring-1 ring-white/10", hi && "lang-hi")}
            >
              <span className="mb-0.5 block text-[12px] font-semibold text-[#7fe0ff]">{wcT.saathi_ai[lang]}</span>
              {lastAgent.text}
            </motion.p>
          )}
          {lastCaller && callerLatest && (
            <motion.p
              key={`c-${lastCaller.at}`}
              layout
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ type: "spring", stiffness: 380, damping: 34 }}
              className={cn("ml-auto max-w-[85%] rounded-[22px] bg-[#2fd176]/15 px-4 py-2.5 text-right text-[15px] leading-snug ring-1 ring-[#2fd176]/20", hi && "lang-hi")}
            >
              <span className="mb-0.5 block text-[12px] font-semibold text-[#8ff0b8]">{wcT.you[lang]}</span>
              {lastCaller.text}
            </motion.p>
          )}
        </AnimatePresence>
        {ended && c.outcome.summary && <p className="text-center text-[13px] text-white/70">{c.outcome.summary}</p>}
        {a.muted && !ended && <p className={cn("text-center text-[12.5px] text-[#ffcf70]", hi && "lang-hi")}>{wcT.muted_note[lang]}</p>}
      </div>

      {ended ? (
        <div className="flex justify-center">
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={closeCallScreen}
            className={cn("h-[52px] rounded-full bg-white px-10 text-[16px] font-semibold text-[#002E6E] shadow-[0_10px_30px_-12px_rgba(0,0,0,0.5)] transition-colors hover:bg-white/90", hi && "lang-hi")}
          >
            {wcT.close[lang]}
          </motion.button>
        </div>
      ) : (
        <div className="flex items-start justify-around">
          <RoundAction label={a.muted ? wcT.unmute[lang] : wcT.mute[lang]} hi={hi} pressed={a.muted} onClick={() => setMuted(!a.muted)} disabled={a.mock} className={a.muted ? "bg-white text-[#002E6E]" : "bg-white/12 ring-1 ring-white/15 backdrop-blur"}>
            {a.muted ? <MicOff className="size-7" /> : <Mic className="size-7" />}
          </RoundAction>
          <RoundAction label={wcT.end[lang]} hi={hi} onClick={() => void hangUp()} disabled={a.phase === "ending"} className="bg-[#E5484D] shadow-[0_14px_30px_-14px_rgba(229,72,77,0.9)]">
            <PhoneOff className="size-7" />
          </RoundAction>
        </div>
      )}
    </Backdrop>
  );
}
