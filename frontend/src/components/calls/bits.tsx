"use client";

import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import { Check, Phone, PhoneCall, PhoneMissed, PhoneOff, Sparkles, X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { cn } from "@/lib/format";
import type { Call, CallStatus, CallTurn, Lang } from "@/lib/types";
import { choiceMeta, fmtDur, isActive, STATUS, stepIndex, STEPS, toneClass, toneDot } from "./meta";

/* ---------------------------------------------------------------- status pill */

export function StatusPill({ status, lang = "en", className }: { status: CallStatus; lang?: Lang; className?: string }) {
  const m = STATUS[status];
  const live = isActive({ status }) && status !== "queued";
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium", toneClass[m.tone], className)}>
      <span className="relative flex size-1.5">
        {live && <span className={cn("absolute inset-0 animate-ping rounded-full opacity-60", toneDot[m.tone])} />}
        <span className={cn("relative size-1.5 rounded-full", toneDot[m.tone])} />
      </span>
      <span className={lang === "hi" ? "lang-hi" : undefined}>{m[lang]}</span>
    </span>
  );
}

export function OutcomeChip({ choice, lang = "en", className }: { choice: string | undefined | null; lang?: Lang; className?: string }) {
  const m = choiceMeta(choice);
  if (!m) return null;
  return (
    <span className={cn("inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold", toneClass[m.tone], className)}>
      <span className={lang === "hi" ? "lang-hi" : undefined}>{m[lang]}</span>
    </span>
  );
}

/** Outcome chip when there is one, else the status pill. */
export function CallResult({ call, lang = "en" }: { call: Call; lang?: Lang }) {
  if (call.status === "completed" && call.outcome.choice) return <OutcomeChip choice={call.outcome.choice} lang={lang} />;
  return <StatusPill status={call.status} lang={lang} />;
}

/* ---------------------------------------------------------------- typing dots */

export function TypingDots({ className, dotClass = "bg-ink-3" }: { className?: string; dotClass?: string }) {
  const reduce = useReducedMotion();
  return (
    <span className={cn("flex h-5 items-center gap-1", className)} aria-label="Agent is thinking">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className={cn("size-1.5 rounded-full", dotClass)}
          animate={reduce ? { opacity: 0.7 } : { y: [0, -3.5, 0], opacity: [0.35, 1, 0.35] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15, ease: "easeInOut" }}
        />
      ))}
    </span>
  );
}

/* ---------------------------------------------------------------- avatar */

export function CallAvatar({ status, size = 56, className }: { status: CallStatus; size?: number; className?: string }) {
  const reduce = useReducedMotion();
  const ringing = status === "ringing" || status === "dialing";
  const Icon =
    status === "in_call" ? PhoneCall : status === "completed" ? Check : status === "no_answer" ? PhoneMissed : status === "failed" || status === "cancelled" ? PhoneOff : Phone;
  const bg =
    status === "in_call"
      ? "bg-[linear-gradient(135deg,#2fd176,#12a150)] text-white shadow-[0_10px_30px_-8px_rgba(18,161,80,0.8)]"
      : status === "completed"
        ? "bg-ok-soft text-ok"
        : status === "no_answer"
          ? "bg-warn-soft text-warn"
          : status === "failed"
            ? "bg-danger-soft text-danger"
            : status === "cancelled"
              ? "bg-surface-2 text-ink-3"
              : status === "queued"
                ? "bg-brand-soft text-brand-ink"
              : "bg-[linear-gradient(135deg,#22C6FF,#0A6BD6)] text-white shadow-[0_10px_30px_-8px_rgba(0,186,242,0.85)]";
  return (
    <span className={cn("relative grid shrink-0 place-items-center", className)} style={{ width: size, height: size }}>
      {ringing && !reduce && (
        <>
          <span className="absolute inset-0 animate-pulse-ring rounded-full bg-brand/35" />
          <span className="absolute inset-0 animate-pulse-ring rounded-full bg-brand/25 [animation-delay:0.8s]" />
        </>
      )}
      {status === "in_call" && !reduce && <span className="absolute inset-0 animate-pulse-ring rounded-full bg-ok/25 [animation-duration:3.2s]" />}
      <motion.span
        className={cn("relative grid size-full place-items-center rounded-full transition-colors duration-500", bg)}
        animate={status === "ringing" && !reduce ? { rotate: [0, -14, 12, -10, 8, 0, 0, 0] } : { rotate: 0 }}
        transition={status === "ringing" ? { duration: 1.4, repeat: Infinity, ease: "easeInOut" } : { duration: 0.3 }}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={status} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }} transition={{ type: "spring", stiffness: 500, damping: 28 }}>
            <Icon style={{ width: size * 0.4, height: size * 0.4 }} strokeWidth={2.1} />
          </motion.span>
        </AnimatePresence>
      </motion.span>
    </span>
  );
}

/* ---------------------------------------------------------------- timeline */

/**
 * Queued → Dialing → Ringing → On call → Done. The progress track springs forward and the
 * "current" halo glides between steps (shared layout).
 */
export function CallTimeline({ status, lang = "en", size = "md", className }: { status: CallStatus; lang?: Lang; size?: "sm" | "md"; className?: string }) {
  const uid = useId();
  const reduce = useReducedMotion();
  const idx = stepIndex(status);
  const final = idx === 4;
  const skippedCall = final && status !== "completed"; // never reached "On call"
  const fm = STATUS[status];
  const doneTone = final ? fm.tone : "brand";
  const dot = size === "sm" ? 10 : 12;
  const frac = idx / 4;
  return (
    <LayoutGroup id={uid}>
      <div className={cn("relative", className)}>
        <div className="relative grid grid-cols-5">
          {/* track */}
          <div className="absolute left-[10%] right-[10%] rounded-full bg-surface-3" style={{ top: dot / 2 - 1, height: 2 }} aria-hidden />
          <motion.div
            className={cn("absolute left-[10%] rounded-full", final ? toneDot[doneTone] : "bg-brand")}
            style={{ top: dot / 2 - 1, height: 2 }}
            initial={false}
            animate={{ width: `${frac * 80}%` }}
            transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 140, damping: 22 }}
            aria-hidden
          />
          {STEPS.map((s, i) => {
            const reached = i <= idx;
            const current = i === idx;
            const skipped = skippedCall && i === 3;
            const label = i === 4 && final ? fm[lang] : s[lang];
            const color = final ? toneDot[doneTone] : "bg-brand";
            return (
              <div key={s.key} className="relative flex flex-col items-center">
                <span className="relative grid place-items-center" style={{ width: dot, height: dot }}>
                  {current && (
                    <motion.span
                      layoutId="halo"
                      className={cn("absolute rounded-full", final ? `${toneDot[doneTone]} opacity-25` : "bg-brand/25")}
                      style={{ inset: -6 }}
                      transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 300, damping: 26 }}
                    />
                  )}
                  <motion.span
                    initial={false}
                    animate={{ scale: current ? 1.15 : 1 }}
                    transition={{ type: "spring", stiffness: 500, damping: 24 }}
                    className={cn(
                      "relative size-full rounded-full transition-colors duration-500",
                      skipped ? "border border-dashed border-line-strong bg-transparent" : reached ? color : "bg-surface-3",
                    )}
                  />
                  {current && !final && !reduce && (
                    <span className="absolute inset-0 animate-ping rounded-full bg-brand/50 [animation-duration:1.6s]" />
                  )}
                </span>
                <span
                  className={cn(
                    "mt-2 whitespace-nowrap font-medium transition-colors duration-300",
                    size === "sm" ? "text-[10.5px]" : "text-[11.5px]",
                    current ? (final ? (fm.tone === "ok" ? "text-ok" : fm.tone === "warn" ? "text-warn" : fm.tone === "danger" ? "text-danger" : "text-ink-2") : "text-ink") : reached && !skipped ? "text-ink-2" : "text-ink-3",
                    skipped && "line-through decoration-ink-3/50",
                    lang === "hi" && "lang-hi",
                  )}
                >
                  {label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </LayoutGroup>
  );
}

/* ---------------------------------------------------------------- transcript */

export function Transcript({
  turns,
  thinking,
  lang = "en",
  callerName,
  startAt,
  variant = "console",
  empty,
  className,
}: {
  turns: CallTurn[];
  thinking?: boolean;
  lang?: Lang;
  callerName: string;
  startAt?: string | null;
  variant?: "console" | "phone";
  empty?: React.ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const t0 = startAt ? Date.parse(startAt) : turns[0] ? Date.parse(turns[0].at) : 0;

  useEffect(() => {
    const el = ref.current;
    if (!el || !stick.current) return;
    el.scrollTo({ top: el.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [turns.length, thinking, reduce]);

  const agentName = lang === "hi" ? "साथी · AI" : "Saathi · AI";
  const offset = (at: string) => (t0 ? fmtDur((Date.parse(at) - t0) / 1000) : "");

  return (
    <div
      ref={ref}
      onScroll={(e) => {
        const el = e.currentTarget;
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
      }}
      className={cn("no-scrollbar overflow-y-auto overscroll-contain", className)}
      aria-live="polite"
    >
      {turns.length === 0 && !thinking ? (
        empty ?? null
      ) : (
        <div className="space-y-3 py-1">
          <AnimatePresence initial={false}>
            {turns.map((t, i) =>
              t.role === "system" ? (
                <motion.div key={`${i}-${t.at}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex justify-center">
                  <span className="rounded-full bg-surface-2 px-3 py-1 text-[11.5px] text-ink-3">{t.text}</span>
                </motion.div>
              ) : (
                <motion.div
                  key={`${i}-${t.at}`}
                  layout={reduce ? false : "position"}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.97, filter: "blur(4px)" }}
                  animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
                  transition={{ type: "spring", stiffness: 360, damping: 30 }}
                  className={cn("flex gap-2.5", t.role === "caller" ? "flex-row-reverse" : "flex-row")}
                >
                  {t.role === "agent" ? (
                    <span className="mt-5 grid size-7 shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,#22C6FF,#0A6BD6)] text-white shadow-[0_4px_12px_-4px_rgba(0,186,242,0.8)]">
                      <Sparkles className="size-3.5" />
                    </span>
                  ) : (
                    <span className="mt-5 grid size-7 shrink-0 place-items-center rounded-full bg-surface-3 text-[11.5px] font-semibold text-ink-2">
                      {callerName.charAt(0).toUpperCase() || "?"}
                    </span>
                  )}
                  <div className={cn("flex min-w-0 max-w-[82%] flex-col", t.role === "caller" ? "items-end" : "items-start")}>
                    <span className="mb-1 px-1 text-[11px] text-ink-3">
                      {t.role === "agent" ? agentName : callerName}
                      {offset(t.at) && <span className="tabular"> · {offset(t.at)}</span>}
                    </span>
                    <div
                      className={cn(
                        "lang-hi px-4 py-2.5 leading-relaxed",
                        variant === "phone" ? "text-[14.5px]" : "text-[15px]",
                        t.role === "agent"
                          ? cn("rounded-[20px] rounded-tl-md text-ink", variant === "phone" ? "bg-surface hairline shadow-[var(--shadow-soft)]" : "bg-surface-2")
                          : "rounded-[20px] rounded-tr-md bg-navy text-white shadow-[0_6px_16px_-8px_rgba(0,46,110,0.6)] dark:bg-[#0f4aa0]",
                      )}
                    >
                      {t.text}
                    </div>
                  </div>
                </motion.div>
              ),
            )}
            {thinking && (
              <motion.div key="thinking" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} className="flex gap-2.5">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,#22C6FF,#0A6BD6)] text-white">
                  <Sparkles className="size-3.5" />
                </span>
                <div className={cn("rounded-[20px] rounded-tl-md px-4 py-2.5", variant === "phone" ? "bg-surface hairline" : "bg-surface-2")}>
                  <TypingDots />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- outcome */

export function OutcomeCard({ call, lang = "en", className }: { call: Call; lang?: Lang; className?: string }) {
  const hi = lang === "hi";
  if (call.status === "completed") {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 300, damping: 28 }}
        className={cn("rounded-2xl bg-ok-soft/60 p-4 ring-1 ring-ok/15", className)}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ok">{hi ? "नतीजा" : "Outcome"}</span>
          <OutcomeChip choice={call.outcome.choice} lang={lang} />
          <span className="ml-auto text-[12px] text-ink-3 tabular">{fmtDur(call.duration_seconds)}</span>
        </div>
        {call.outcome.summary && <p className="mt-2 text-[14px] leading-relaxed text-ink">{call.outcome.summary}</p>}
        {call.outcome.note && call.outcome.note !== call.outcome.summary && <p className="mt-1 text-[12.5px] text-ink-2">{call.outcome.note}</p>}
        {!!call.outcome.actions?.length && (
          <ul className="mt-2.5 flex flex-wrap gap-1.5">
            {call.outcome.actions.map((a) => (
              <li key={a} className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-[11.5px] text-ink-2 hairline">
                <Check className="size-3 text-ok" /> {a}
              </li>
            ))}
          </ul>
        )}
      </motion.div>
    );
  }
  const m = STATUS[call.status];
  const text =
    call.status === "no_answer"
      ? hi ? "दुकानदार ने फ़ोन नहीं उठाया।" : `The shopkeeper didn't pick up${call.attempts > 1 ? ` after ${call.attempts} attempts` : ""}.`
      : call.status === "failed"
        ? call.error ?? (hi ? "कॉल नहीं लग पाया।" : "The call couldn't be placed.")
        : hi ? "कॉल रद्द कर दिया गया।" : "The call was cancelled before it connected.";
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className={cn("flex items-start gap-3 rounded-2xl p-4", toneClass[m.tone], className)}>
      {call.status === "no_answer" ? <PhoneMissed className="mt-0.5 size-4 shrink-0" /> : <X className="mt-0.5 size-4 shrink-0" />}
      <div>
        <p className="text-[13.5px] font-semibold">{m[lang]}</p>
        <p className="mt-0.5 text-[13px] text-ink-2">{text}</p>
      </div>
    </motion.div>
  );
}
