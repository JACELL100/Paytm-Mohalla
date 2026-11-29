"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ChevronRight, Phone, PhoneCall, PhoneOff, ShieldCheck, X } from "lucide-react";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { Card, Skeleton } from "@/components/ui/primitives";
import { SectionHeader, SPRING } from "@/components/merchant/bits";
import { toast } from "@/components/ui/Toaster";
import { CallAvatar, CallResult, CallTimeline, OutcomeCard, Transcript } from "@/components/calls/bits";
import { agentThinking, callSeconds, fmtDur, fmtTime, isActive, ISSUE_KIND, PURPOSE, useCall, useCallsList, useWallClock } from "@/components/calls/meta";
import { api, errorMessage } from "@/lib/api";
import { cn, relTime } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import { formatIndian, indianDigits, isValidIndianMobile, toE164 } from "@/lib/phone";
import { CallSaathiButton } from "@/components/webcall/CallSaathiButton";
import { invalidate, setQueryData, useQuery } from "@/lib/query";
import type { Call, Contact, IssueKind, Lang } from "@/lib/types";

const T = {
  settings_title: { hi: "फ़ोन और कॉल", en: "Phone & calls" },
  mobile: { hi: "मोबाइल नंबर", en: "Mobile number" },
  bad_number: { hi: "10 अंकों का सही मोबाइल नंबर डालें", en: "Enter a valid 10-digit mobile number" },
  consent: { hi: "Mohalla Saathi (AI) मुझे ऑर्डर और डिलीवरी के बारे में कॉल कर सकता है", en: "Mohalla Saathi (AI) may call me about my orders and deliveries" },
  consent_sub: { hi: "कभी भी बंद कर सकते हैं", en: "You can turn this off any time" },
  call_lang: { hi: "कॉल की भाषा", en: "Call language" },
  ai_note: {
    hi: "साथी हमेशा बताती है कि वह AI है, और कभी OTP या PIN नहीं माँगती।",
    en: "The assistant always says it's an AI, and never asks for your OTP or PIN.",
  },
  save: { hi: "सेव करें", en: "Save" },
  save_call: { hi: "सेव करें और कॉल करें", en: "Save & call me" },
  saved: { hi: "नंबर सेव हो गया", en: "Number saved" },
  call_me: { hi: "मुझे कॉल करें", en: "Call me" },
  calling_you: { hi: "साथी आपको कॉल कर रही है", en: "Saathi is calling you" },
  calls: { hi: "कॉल", en: "Calls" },
  history: { hi: "पिछली कॉल", en: "Recent calls" },
  no_calls: { hi: "अभी तक कोई कॉल नहीं", en: "No calls yet" },
  no_number: { hi: "नंबर नहीं जोड़ा", en: "No number added" },
  consent_on: { hi: "कॉल की अनुमति दी है", en: "Calls allowed" },
  consent_off: { hi: "सिर्फ़ आपके कहने पर कॉल", en: "Only when you ask" },
  change: { hi: "बदलें", en: "Change" },
  transcript: { hi: "बातचीत देखें", en: "View transcript" },
  hang_up: { hi: "काटें", en: "Hang up" },
  talk_on_phone: { hi: "साथी से फ़ोन पर बात करें", en: "Talk to Saathi on the phone" },
  row_sub: { hi: "AI सहायक · हिंदी या English", en: "AI assistant · English or Hindi" },
  add: { hi: "जोड़ें", en: "Add" },
  saathi_ai: { hi: "साथी · AI", en: "Saathi · AI" },
  talk_on_phone_sub: { hi: "फ़ोन पर कॉल लें, या ऐप में ही बात करें", en: "Get a phone call, or talk right here in the app" },
} satisfies Record<string, { hi: string; en: string }>;

/** What the merchant's own screen says while their phone is being called. */
const LIVE_LINE: Record<Call["status"], { hi: string; en: string }> = {
  queued: { hi: "कॉल लाइन में है…", en: "Call is in the queue…" },
  dialing: { hi: "साथी आपका नंबर मिला रही है…", en: "Saathi is dialling you…" },
  ringing: { hi: "आपका फ़ोन बज रहा है — उठाइए", en: "Your phone is ringing — pick up" },
  in_call: { hi: "बात चल रही है", en: "On call" },
  completed: { hi: "कॉल पूरी हुई", en: "Call completed" },
  no_answer: { hi: "आपने फ़ोन नहीं उठाया", en: "You didn't pick up" },
  failed: { hi: "कॉल नहीं लग पाई", en: "The call didn't go through" },
  cancelled: { hi: "कॉल रद्द हुई", en: "Call cancelled" },
};

/** Same, for an in-app (web) call. */
const WEB_LINE: Partial<Record<Call["status"], { hi: string; en: string }>> = {
  dialing: { hi: "ऐप में साथी से जुड़ रहे हैं…", en: "Connecting in the app…" },
  ringing: { hi: "ऐप में साथी कॉल कर रही है", en: "Saathi is calling you in the app" },
  no_answer: { hi: "ऐप कॉल नहीं उठाई", en: "In-app call not answered" },
  failed: { hi: "ऐप कॉल नहीं जुड़ पाई", en: "The in-app call didn't connect" },
};

export function useMerchantCalls() {
  return useCallsList("m:calls", () => api.calls({ limit: 20 }), 1000, 5000);
}
export function useContact() {
  return useQuery<Contact>("m:contact", api.contact, { staleMs: 10000 });
}

function purposeLine(c: Call, lang: Lang) {
  const base = PURPOSE[c.purpose][lang];
  const sku = (lang === "hi" ? c.context.sku_hi || c.context.sku : c.context.sku) as string | undefined;
  if (c.purpose === "issue") {
    const k = ISSUE_KIND[c.context.issue_kind as IssueKind];
    return [k ? k[lang] : base, sku].filter(Boolean).join(" · ");
  }
  return sku ? `${base} · ${sku}` : base;
}

/* ---------------------------------------------------------------- settings sheet */

export function CallSettingsSheet({ open, onClose, onSaved, forCall }: { open: boolean; onClose: () => void; onSaved?: (c: Contact) => void; forCall?: boolean }) {
  const { lang } = useLang();
  const contact = useContact();
  return (
    <Sheet open={open} onClose={onClose} title={<span className={lang === "hi" ? "lang-hi" : undefined}>{T.settings_title[lang]}</span>}>
      {contact.data || contact.error ? (
        <SettingsForm initial={contact.data} onSaved={onSaved} forCall={forCall} />
      ) : (
        <div className="space-y-3">
          <Skeleton className="h-14" />
          <Skeleton className="h-20" />
          <Skeleton className="h-12" />
        </div>
      )}
    </Sheet>
  );
}

function SettingsForm({ initial, onSaved, forCall }: { initial: Contact | undefined; onSaved?: (c: Contact) => void; forCall?: boolean }) {
  const { lang } = useLang();
  const [digits, setDigits] = useState(() => indianDigits(initial?.phone ?? ""));
  const [consent, setConsent] = useState(initial?.consent ?? true);
  const [callLang, setCallLang] = useState<Lang>(initial?.lang ?? lang);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const valid = isValidIndianMobile(digits);
  const showErr = touched && !valid;

  const save = async () => {
    setTouched(true);
    if (!valid) return;
    setBusy(true);
    try {
      const c = await api.putContact({ phone: toE164(digits), consent, lang: callLang });
      setQueryData("m:contact", c);
      if (!forCall) toast(T.saved[lang], { tone: "success", body: c.phone_masked ?? undefined });
      onSaved?.(c);
    } catch (e) {
      toast(lang === "hi" ? "सेव नहीं हो पाया" : "Couldn't save", { tone: "error", body: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="space-y-4"
    >
      <label className="block">
        <span className="mb-1.5 block px-1 text-[13px] font-medium text-ink-2">{T.mobile[lang]}</span>
        <span className={cn("flex h-14 items-center gap-2 rounded-2xl bg-surface-2 pl-2 pr-4 transition-shadow", showErr ? "ring-2 ring-danger/50" : "focus-within:ring-2 focus-within:ring-brand")}>
          <span className="grid h-10 place-items-center rounded-xl bg-surface px-3 text-[15px] font-semibold text-ink hairline tabular">+91</span>
          <input
            value={formatIndian(digits)}
            onChange={(e) => setDigits(indianDigits(e.target.value))}
            onBlur={() => setTouched(true)}
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="98765 43210"
            aria-invalid={showErr}
            aria-describedby={showErr ? "phone-err" : undefined}
            className="h-full min-w-0 flex-1 bg-transparent text-[19px] font-medium tracking-[0.02em] text-ink outline-none tabular placeholder:text-ink-3"
          />
          {valid && (
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="grid size-6 place-items-center rounded-full bg-ok text-white">
              <ShieldCheck className="size-3.5" />
            </motion.span>
          )}
        </span>
        <AnimatePresence>
          {showErr && (
            <motion.span id="phone-err" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-1.5 block px-1 text-[12.5px] text-danger">
              {T.bad_number[lang]}
            </motion.span>
          )}
        </AnimatePresence>
      </label>

      <button
        type="button"
        role="switch"
        aria-checked={consent}
        onClick={() => setConsent((v) => !v)}
        className="flex w-full items-start gap-3 rounded-2xl bg-surface-2 p-4 text-left transition-colors hover:bg-surface-3/70"
      >
        <span className="min-w-0 flex-1">
          <span className={cn("block text-[14.5px] font-medium leading-snug text-ink", lang === "hi" && "lang-hi")}>{T.consent[lang]}</span>
          <span className={cn("mt-1 block text-[12.5px] leading-snug text-ink-3", lang === "hi" && "lang-hi")}>{T.consent_sub[lang]}</span>
        </span>
        <span className={cn("relative mt-0.5 h-[30px] w-[50px] shrink-0 rounded-full transition-colors duration-300", consent ? "bg-ok" : "bg-surface-3")}>
          <motion.span
            className="absolute top-[3px] size-6 rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.2)]"
            initial={false}
            animate={{ left: consent ? 23 : 3 }}
            transition={{ type: "spring", stiffness: 600, damping: 34 }}
          />
        </span>
      </button>

      <div className="flex items-center justify-between gap-3 px-1">
        <span className="text-[13px] font-medium text-ink-2">{T.call_lang[lang]}</span>
        <div role="radiogroup" aria-label={T.call_lang[lang]} className="grid h-9 grid-cols-2 rounded-full bg-surface-2 p-0.5 text-[13px] font-semibold">
          {(["hi", "en"] as const).map((l) => (
            <button key={l} type="button" role="radio" aria-checked={callLang === l} onClick={() => setCallLang(l)} className={cn("relative z-10 w-[84px] rounded-full transition-colors", callLang === l ? "text-ink" : "text-ink-3")}>
              {callLang === l && <motion.span layoutId="call-lang-pill" className="absolute inset-0 -z-10 rounded-full bg-surface shadow-[var(--shadow-soft)]" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
              <span className={l === "hi" && lang === "hi" ? "lang-hi" : undefined}>{l === "hi" ? (lang === "hi" ? "हिन्दी" : "Hindi") : "English"}</span>
            </button>
          ))}
        </div>
      </div>

      <p className={cn("flex items-start gap-2.5 rounded-2xl bg-ok-soft px-3.5 py-3 text-[13px] leading-snug text-ink-2", lang === "hi" && "lang-hi")}>
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ok" />
        {T.ai_note[lang]}
      </p>

      <Button type="submit" size="xl" className="w-full rounded-full" loading={busy}>
        {!busy && forCall && <Phone className="size-5" />}
        <span className={lang === "hi" ? "lang-hi" : undefined}>{forCall ? T.save_call[lang] : T.save[lang]}</span>
      </Button>
    </form>
  );
}

/* ---------------------------------------------------------------- call me */

/** One tap → POST /m/call-me. Opens the phone settings first when no number is saved. */
export function useCallMe() {
  const { lang } = useLang();
  const contact = useContact();
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [forCall, setForCall] = useState(false);

  const place = useCallback(async () => {
    setBusy(true);
    try {
      const c = await api.callMe();
      toast(T.calling_you[lang], { tone: "success", body: c.to_masked });
      void invalidate("m:calls");
    } catch (e) {
      toast(lang === "hi" ? "कॉल नहीं हो पाई" : "Couldn't place the call", { tone: "error", body: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }, [lang]);

  const request = useCallback(async () => {
    let c = contact.data;
    if (!c) {
      setBusy(true);
      try {
        c = await api.contact();
        setQueryData("m:contact", c);
      } catch (e) {
        toast(lang === "hi" ? "कॉल नहीं हो पाई" : "Couldn't place the call", { tone: "error", body: errorMessage(e) });
        setBusy(false);
        return;
      }
      setBusy(false);
    }
    if (!c.phone) {
      setForCall(true);
      setSheet(true);
      return;
    }
    void place();
  }, [contact.data, lang, place]);

  const element = (
    <CallSettingsSheet
      open={sheet}
      forCall={forCall}
      onClose={() => {
        setForCall(false);
        setSheet(false);
      }}
      onSaved={() => {
        setSheet(false);
        if (forCall) {
          setForCall(false);
          void place();
        }
      }}
    />
  );
  return { request, busy, element };
}

export function CallMeButton({ variant = "pill", className }: { variant?: "pill" | "icon" | "hero"; className?: string }) {
  const { lang } = useLang();
  const cm = useCallMe();
  return (
    <>
      {variant === "icon" ? (
        <motion.button
          whileTap={{ scale: 0.92 }}
          onClick={() => void cm.request()}
          disabled={cm.busy}
          aria-label={T.call_me[lang]}
          className={cn("grid size-8 place-items-center rounded-full bg-ok-soft text-ok transition hover:brightness-95 disabled:opacity-60", className)}
        >
          <Phone className={cn("size-4", cm.busy && "animate-pulse")} />
        </motion.button>
      ) : variant === "hero" ? (
        <Button size="xl" variant="success" className={cn("w-full rounded-full", className)} loading={cm.busy} onClick={() => void cm.request()}>
          {!cm.busy && <PhoneCall className="size-5" />}
          <span className={lang === "hi" ? "lang-hi" : undefined}>{T.call_me[lang]}</span>
        </Button>
      ) : (
        <motion.button
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.96 }}
          transition={{ type: "spring", stiffness: 500, damping: 30 }}
          onClick={() => void cm.request()}
          disabled={cm.busy}
          className={cn("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-ok px-3.5 text-[13.5px] font-semibold text-white shadow-[0_6px_16px_-8px_rgba(18,161,80,0.7)] disabled:opacity-60", className)}
        >
          <Phone className={cn("size-4", cm.busy && "animate-pulse")} />
          <span className={lang === "hi" ? "lang-hi" : undefined}>{T.call_me[lang]}</span>
        </motion.button>
      )}
      {cm.element}
    </>
  );
}

/** Home: a calm secondary action row. */
export function CallMeRow() {
  const { lang } = useLang();
  return (
    <Card className="flex flex-wrap items-center gap-x-3 gap-y-3 p-4">
      <Link href="/m/calls" className="flex min-w-0 flex-1 basis-[200px] items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-ok-soft text-ok">
          <PhoneCall className="size-[18px]" strokeWidth={1.9} />
        </span>
        <span className="min-w-0">
          <span className={cn("block truncate text-[14.5px] font-semibold tracking-[-0.01em] text-ink", lang === "hi" && "lang-hi")}>{T.talk_on_phone[lang]}</span>
          <span className={cn("block truncate text-[12.5px] text-ink-3", lang === "hi" && "lang-hi")}>{T.row_sub[lang]}</span>
        </span>
      </Link>
      <div className="flex shrink-0 items-center gap-2">
        <CallSaathiButton variant="pill" />
        <CallMeButton />
      </div>
    </Card>
  );
}

/* ---------------------------------------------------------------- live card */

const dismissed = new Set<string>();

/** The merchant's current (or just-finished) call: status steps, ringing pulse, elapsed timer. */
export function LiveCallCard({ className }: { className?: string }) {
  const calls = useMerchantCalls();
  const now = useWallClock();
  const [, force] = useState(0);
  const latest = calls.data?.[0];
  const endedAgo = latest?.ended_at ? now - Date.parse(latest.ended_at) : 0;
  const show = !!latest && !dismissed.has(latest.id) && (isActive(latest) || (now > 0 && endedAgo < 120000));
  return (
    <AnimatePresence initial={false}>
      {show && latest && (
        <motion.div
          key={latest.id}
          initial={{ opacity: 0, y: -8, scale: 0.98, height: 0 }}
          animate={{ opacity: 1, y: 0, scale: 1, height: "auto" }}
          exit={{ opacity: 0, scale: 0.98, height: 0, transition: { duration: 0.22 } }}
          transition={SPRING}
          className={cn("overflow-hidden", className)}
        >
          <LiveCallInner
            seed={latest}
            onDismiss={() => {
              dismissed.add(latest.id);
              force((n) => n + 1);
            }}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function LiveCallInner({ seed, onDismiss }: { seed: Call; onDismiss: () => void }) {
  const { lang } = useLang();
  const q = useCall(seed.id, seed);
  const c = q.data ?? seed;
  const now = useWallClock();
  const [open, setOpen] = useState(false);
  const [ending, setEnding] = useState(false);
  const active = isActive(c);
  const secs = callSeconds(c, now);
  const last = c.turns?.filter((t) => t.role !== "system").at(-1);

  const hangUp = async () => {
    setEnding(true);
    try {
      await api.cancelCall(c.id);
      void invalidate("m:calls");
      void invalidate(`call:${c.id}`);
    } catch (e) {
      toast(lang === "hi" ? "कॉल नहीं कटी" : "Couldn't hang up", { tone: "error", body: errorMessage(e) });
    } finally {
      setEnding(false);
    }
  };

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-3xl bg-surface p-5 hairline shadow-[var(--shadow-lift)]",
      )}
    >
      {active && (
        <span aria-hidden className={cn("absolute inset-x-0 top-0 h-[3px] transition-colors duration-700", c.status === "in_call" ? "bg-ok" : "bg-brand")} />
      )}
      <div className="flex items-center gap-3.5">
        <CallAvatar status={c.status} size={50} />
        <div className="min-w-0 flex-1">
          <p className={cn("truncate text-[12px] font-medium text-ink-3", lang === "hi" && "lang-hi")}>
            {T.saathi_ai[lang]} · {purposeLine(c, lang)}
          </p>
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={c.status}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22 }}
              className={cn("truncate text-[16.5px] font-semibold tracking-[-0.02em] text-ink", lang === "hi" && "lang-hi")}
            >
              {((c.channel === "web" && WEB_LINE[c.status]) || LIVE_LINE[c.status])[lang]}
            </motion.p>
          </AnimatePresence>
        </div>
        {secs != null && <span className="tabular text-[17px] font-semibold tracking-[-0.02em] text-ink">{fmtDur(secs)}</span>}
        {active ? (
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={() => void hangUp()}
            disabled={ending}
            aria-label={T.hang_up[lang]}
            className="grid size-10 shrink-0 place-items-center rounded-full bg-danger text-white shadow-[0_8px_18px_-8px_rgba(229,72,77,0.8)] disabled:opacity-60"
          >
            <PhoneOff className="size-[18px]" />
          </motion.button>
        ) : (
          <button onClick={onDismiss} aria-label="Dismiss" className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-ink-3 transition hover:text-ink">
            <X className="size-4" />
          </button>
        )}
      </div>

      <CallTimeline status={c.status} lang={lang} size="sm" className="mt-4" />

      <AnimatePresence initial={false} mode="popLayout">
        {active && last && (
          <motion.p
            key={last.at}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className={cn("mt-4 rounded-2xl bg-surface-2 px-3.5 py-2.5 text-[13px] leading-snug text-ink-2", lang === "hi" && "lang-hi")}
          >
            <span className="line-clamp-2">
              <span className="font-semibold text-ink">{last.role === "agent" ? (lang === "hi" ? "साथी: " : "Saathi: ") : lang === "hi" ? "आप: " : "You: "}</span>
              {last.text}
            </span>
          </motion.p>
        )}
      </AnimatePresence>

      {!active && (
        <div className="mt-3.5 flex items-center gap-2">
          <CallResult call={c} lang={lang} />
          {c.outcome.summary && <p className="min-w-0 flex-1 truncate text-[12.5px] text-ink-2">{c.outcome.summary}</p>}
        </div>
      )}

      {(c.turns?.length ?? 0) > 0 && (
        <button onClick={() => setOpen(true)} className="group mt-3.5 inline-flex items-center gap-0.5 text-[13px] font-semibold text-brand-ink">
          <span className={lang === "hi" ? "lang-hi" : undefined}>{T.transcript[lang]}</span>
          <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" />
        </button>
      )}
      <TranscriptSheet call={open ? c : null} onClose={() => setOpen(false)} />
    </div>
  );
}

/* ---------------------------------------------------------------- transcript sheet */

export function TranscriptSheet({ call, onClose }: { call: Call | null; onClose: () => void }) {
  return (
    <Sheet open={!!call} onClose={onClose}>
      {call && <TranscriptBody seed={call} />}
    </Sheet>
  );
}

function TranscriptBody({ seed }: { seed: Call }) {
  const { lang } = useLang();
  const q = useCall(seed.id, seed);
  const c = q.data ?? seed;
  const now = useWallClock();
  const secs = callSeconds(c, now);
  return (
    <div>
      <div className="flex items-center gap-3">
        <CallAvatar status={c.status} size={44} />
        <div className="min-w-0 flex-1">
          <p className={cn("truncate text-[17px] font-semibold tracking-[-0.02em] text-ink", lang === "hi" && "lang-hi")}>{purposeLine(c, lang)}</p>
          <p className="text-[12.5px] text-ink-3 tabular">
            {fmtTime(c.created_at)} · {c.to_masked}
            {secs != null && ` · ${fmtDur(secs)}`}
          </p>
        </div>
        <CallResult call={c} lang={lang} />
      </div>
      {isActive(c) && <CallTimeline status={c.status} lang={lang} size="sm" className="mt-4" />}
      <Transcript
        turns={c.turns ?? []}
        thinking={agentThinking(c)}
        lang={lang}
        variant="phone"
        callerName={lang === "hi" ? "आप" : "You"}
        startAt={c.answered_at}
        className="mt-5 max-h-[52vh] rounded-2xl bg-surface-2/60 p-3"
        empty={
          <p className={cn("py-10 text-center text-[13.5px] text-ink-3", lang === "hi" && "lang-hi")}>
            {q.data ? (lang === "hi" ? "कोई बातचीत दर्ज नहीं हुई" : "No conversation recorded") : "…"}
          </p>
        }
      />
      {!isActive(c) && <OutcomeCard call={c} lang={lang} className="mt-4" />}
    </div>
  );
}

/* ---------------------------------------------------------------- history */

export function CallHistory() {
  const { lang } = useLang();
  const calls = useMerchantCalls();
  const now = useWallClock();
  const [open, setOpen] = useState<Call | null>(null);
  return (
    <section>
      <SectionHeader title={<span className={lang === "hi" ? "lang-hi" : undefined}>{T.history[lang]}</span>} />
      {!calls.data ? (
        <div className="space-y-2.5">
          <Skeleton className="h-[68px]" />
          <Skeleton className="h-[68px]" />
        </div>
      ) : calls.data.length === 0 ? (
        <Card className="px-5 py-12 text-center">
          <span className="mx-auto grid size-11 place-items-center rounded-2xl bg-surface-2 text-ink-3">
            <Phone className="size-5" strokeWidth={1.75} />
          </span>
          <p className={cn("mt-3 text-[14px] font-medium text-ink-2", lang === "hi" && "lang-hi")}>{T.no_calls[lang]}</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <ul>
          {calls.data.map((c, i) => {
            const secs = callSeconds(c, now);
            return (
              <motion.li key={c.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING, delay: Math.min(i, 10) * 0.035 }} className="border-b border-line last:border-0">
                <button onClick={() => setOpen(c)} className="group flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2/60 active:bg-surface-2">
                  <CallAvatar status={c.status} size={38} />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-[14.5px] font-medium text-ink", lang === "hi" && "lang-hi")}>{purposeLine(c, lang)}</span>
                    <span className="block text-[12px] text-ink-3 tabular">
                      {now ? relTime(c.created_at, now, lang) : fmtTime(c.created_at)}
                      {secs != null && ` · ${fmtDur(secs)}`}
                    </span>
                  </span>
                  <CallResult call={c} lang={lang} />
                  <ChevronRight className="size-4 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" />
                </button>
              </motion.li>
            );
          })}
          </ul>
        </Card>
      )}
      <TranscriptSheet call={open} onClose={() => setOpen(null)} />
    </section>
  );
}

/* ---------------------------------------------------------------- settings summary */

export function PhoneSettingsRow() {
  const { lang } = useLang();
  const contact = useContact();
  const [open, setOpen] = useState(false);
  const c = contact.data;
  return (
    <>
      <motion.button
        whileTap={{ scale: 0.99 }}
        onClick={() => setOpen(true)}
        className="group flex w-full items-center gap-3 rounded-3xl bg-surface p-4 text-left hairline shadow-[var(--shadow-soft)] transition-shadow hover:shadow-[var(--shadow-lift)]"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-ink">
          <Phone className="size-[18px]" strokeWidth={1.9} />
        </span>
        <span className="min-w-0 flex-1">
          {!c ? (
            <Skeleton className="h-9 w-40" />
          ) : (
            <>
              <span className={cn("block text-[15px] font-semibold tracking-[-0.01em] tabular text-ink", !c.phone && lang === "hi" && "lang-hi")}>{c.phone ? `+91 ${formatIndian(c.phone)}` : T.no_number[lang]}</span>
              <span className={cn("mt-0.5 flex items-center gap-1.5 text-[12.5px]", c.consent ? "text-ok" : "text-ink-3", lang === "hi" && "lang-hi")}>
                <span className={cn("size-1.5 rounded-full", c.consent ? "bg-ok" : "bg-ink-3")} />
                {c.phone ? (c.consent ? T.consent_on[lang] : T.consent_off[lang]) : T.settings_title[lang]}
                {c.phone && <span className="text-ink-3">· {c.lang === "hi" ? (lang === "hi" ? "हिन्दी" : "Hindi") : "English"}</span>}
              </span>
            </>
          )}
        </span>
        <span className={cn("inline-flex items-center gap-0.5 text-[13px] font-semibold text-brand-ink", lang === "hi" && "lang-hi")}>
          {c?.phone ? T.change[lang] : T.add[lang]}
          <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </motion.button>
      <CallSettingsSheet open={open} onClose={() => setOpen(false)} onSaved={() => setOpen(false)} />
    </>
  );
}

export const callsT = T;
