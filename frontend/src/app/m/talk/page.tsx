"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Mic, Volume2 } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { invalidate, useQuery } from "@/lib/query";
import { useLang } from "@/lib/i18n";
import { speak, type SpeakHandle } from "@/lib/speech";
import { cn } from "@/lib/format";
import { LangToggle, MHeader } from "@/components/merchant/MHeader";
import { CallMeButton, LiveCallCard } from "@/components/merchant/calls";
import { Waveform } from "@/components/merchant/Waveform";
import { SPRING } from "@/components/merchant/bits";
import { stripEmoji } from "@/lib/icons";
import { ConfirmCard } from "@/components/merchant/ConfirmCard";
import { toast } from "@/components/ui/Toaster";
import { OverlayPortal } from "@/components/ui/OverlayPortal";
import { useMerchantLayout } from "@/lib/merchant-view";
import type { Health, Lang, PendingAction, Pool } from "@/lib/types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Rec = any;

interface Msg {
  id: number;
  role: "user" | "assistant";
  text: string;
  lang: Lang;
  actions?: PendingAction[];
  pending?: boolean;
}

function getRecognition(): Rec | null {
  if (typeof window === "undefined") return null;
  const C = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  return C ? new C() : null;
}

let seq = 0;

export default function TalkPage() {
  const { lang, t, tx } = useLang();
  const desktop = useMerchantLayout() === "desktop";
  const health = useQuery<Health>("health", api.health, { staleMs: 60000 });
  const [msgs, setMsgs] = useState<Msg[]>(() => [{ id: ++seq, role: "assistant", text: "", lang: "hi" }]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [thinking, setThinking] = useState(false);
  const [speakingId, setSpeakingId] = useState<number | null>(null);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [input, setInput] = useState("");
  const [toggleMode, setToggleMode] = useState(false);
  const [autoConfirm, setAutoConfirm] = useState<Record<string, number>>({});

  const listRef = useRef<HTMLDivElement>(null);
  const media = useRef<{ stream?: MediaStream; ctx?: AudioContext; rec?: MediaRecorder; chunks: Blob[]; sr?: Rec; final: string; downAt: number; toggle: boolean }>({ chunks: [], final: "", downAt: 0, toggle: false });
  const speakH = useRef<SpeakHandle | null>(null);
  const interimRef = useRef("");
  const shownActions = useRef(new Set<string>());
  useEffect(() => {
    interimRef.current = interim;
  }, [interim]);

  const defaultSuggestions =
    lang === "hi"
      ? ["6 केस डाल दो, पैसे बाद में दूँगा", "कितना बचेगा?", "मेरा trust score क्या है?", "कौन से pool खुले हैं?"]
      : ["Add 6 cases, I'll pay later", "How much will I save?", "What's my trust score?", "Which pools are open?"];
  const chips = suggestions.length ? suggestions : defaultSuggestions;

  useEffect(() => {
    // Scroll only the phone scroller (never ancestors), and only while this page is mounted.
    // Desktop website view has no #m-scroll: the window scrolls (skip the first render so the page opens at the top).
    if (!listRef.current) return;
    const sc = document.getElementById("m-scroll");
    if (sc) sc.scrollTo({ top: sc.scrollHeight, behavior: msgs.length > 1 ? "smooth" : "auto" });
    else if (msgs.length > 1 || thinking || interim) window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
  }, [msgs, thinking, interim]);

  useEffect(
    () => () => {
      speakH.current?.stop();
      media.current.stream?.getTracks().forEach((tr) => tr.stop());
      void media.current.ctx?.close();
    },
    [],
  );

  const say = useCallback((id: number, text: string, l: Lang, url: string | null) => {
    speakH.current?.stop();
    setSpeakingId(id);
    speakH.current = speak({ text, lang: l, audioUrl: url, onEnd: () => setSpeakingId((s) => (s === id ? null : s)) });
  }, []);

  const send = useCallback(
    async (payload: { text?: string; audio?: Blob }) => {
      const text = payload.text?.trim();
      if (!text && !payload.audio) return;
      const userId = ++seq;
      setMsgs((m) => [...m, { id: userId, role: "user", text: text ?? "…", lang, pending: !text }]);
      setThinking(true);
      try {
        const r = await api.voiceTurn({ text, audio: payload.audio, lang });
        const aid = ++seq;
        r.pending_actions.forEach((a) => shownActions.current.add(a.id));
        setMsgs((m) => [
          ...m.map((x) => (x.id === userId ? { ...x, text: r.transcript || x.text, pending: false } : x)),
          { id: aid, role: "assistant", text: r.reply_text, lang: r.reply_lang, actions: r.pending_actions },
        ]);
        setSuggestions(r.suggestions);
        say(aid, r.reply_text, r.reply_lang, r.reply_audio_url);
        // "haan" to an open card: the server names the action; money only moves when WE call /actions/{id}/confirm.
        const cid = r.confirm_action_id;
        if (cid) {
          if (shownActions.current.has(cid)) {
            setAutoConfirm((a) => ({ ...a, [cid]: (a[cid] ?? 0) + 1 }));
          } else {
            api
              .confirmAction(cid)
              .then(() => {
                toast(tx("Order confirmed", "Order पक्का हो गया"), { tone: "success" });
                void invalidate("m:");
                void invalidate("pool:");
              })
              .catch((e) => toast(tx("Couldn't confirm", "पक्का नहीं हो पाया"), { body: errorMessage(e), tone: "error" }));
          }
        }
      } catch (e) {
        const voiceNote = tx("Voice message", "आवाज़ संदेश");
        setMsgs((m) => m.map((x) => (x.id === userId ? { ...x, pending: false, text: x.text === "…" ? voiceNote : x.text } : x)));
        toast(tx("Saathi couldn't answer", "साथी जवाब नहीं दे पाया"), { body: errorMessage(e), tone: "error" });
      } finally {
        setThinking(false);
      }
    },
    [lang, say, tx],
  );

  const startListening = async () => {
    if (listening) return;
    speakH.current?.stop();
    setSpeakingId(null);
    const useStt = !!health.data?.stt;
    const sr = useStt ? null : getRecognition();
    if (!useStt && !sr) {
      toast(t("speech_unsupported"), { tone: "info" });
      return;
    }
    const m = media.current;
    m.chunks = [];
    m.final = "";
    setInterim("");
    try {
      m.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(m.stream);
      const an = ctx.createAnalyser();
      an.fftSize = 256;
      an.smoothingTimeConstant = 0.7;
      src.connect(an);
      m.ctx = ctx;
      setAnalyser(an);
    } catch {
      if (useStt) {
        toast(t("mic_denied"), { tone: "error" });
        return;
      }
    }
    if (useStt && m.stream) {
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "";
      const rec = new MediaRecorder(m.stream, mime ? { mimeType: mime } : undefined);
      rec.ondataavailable = (e) => e.data.size && m.chunks.push(e.data);
      rec.start();
      m.rec = rec;
    } else if (sr) {
      sr.lang = lang === "hi" ? "hi-IN" : "en-IN";
      sr.interimResults = true;
      sr.continuous = true;
      sr.onresult = (e: any) => {
        let fin = "";
        let mid = "";
        for (let i = 0; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) fin += r[0].transcript;
          else mid += r[0].transcript;
        }
        m.final = fin;
        setInterim((fin + " " + mid).trim());
      };
      sr.onerror = (e: any) => {
        if (e.error === "not-allowed") toast(t("mic_denied"), { tone: "error" });
      };
      try {
        sr.start();
      } catch {
        /* already started */
      }
      m.sr = sr;
    }
    if ("vibrate" in navigator) navigator.vibrate?.(12);
    setListening(true);
  };

  const stopListening = async () => {
    if (!listening) return;
    const m = media.current;
    setListening(false);
    setAnalyser(null);
    const cleanup = () => {
      m.stream?.getTracks().forEach((tr) => tr.stop());
      void m.ctx?.close();
      m.stream = undefined;
      m.ctx = undefined;
    };
    if (m.rec) {
      const rec = m.rec;
      m.rec = undefined;
      await new Promise<void>((res) => {
        rec.onstop = () => res();
        rec.stop();
      });
      cleanup();
      const blob = new Blob(m.chunks, { type: rec.mimeType || "audio/webm" });
      setInterim("");
      if (blob.size > 1200) void send({ audio: blob });
      return;
    }
    if (m.sr) {
      const sr = m.sr;
      m.sr = undefined;
      await new Promise<void>((res) => {
        const done = setTimeout(res, 900);
        sr.onend = () => {
          clearTimeout(done);
          res();
        };
        try {
          sr.stop();
        } catch {
          res();
        }
      });
      cleanup();
      const text = (m.final || interimRef.current).trim();
      setInterim("");
      if (text) void send({ text });
      else toast(tx("Didn't catch that. Try again.", "कुछ सुनाई नहीं दिया। फिर से बोलें।"), { tone: "info" });
    }
  };

  const onDown = (e: React.PointerEvent) => {
    e.preventDefault();
    const m = media.current;
    if (listening && m.toggle) {
      m.toggle = false;
      setToggleMode(false);
      void stopListening();
      return;
    }
    m.downAt = performance.now();
    void startListening();
  };
  const onUp = () => {
    const m = media.current;
    if (!listening && performance.now() - m.downAt > 0) {
      // start may still be pending; treat as toggle
    }
    if (performance.now() - m.downAt < 350) {
      m.toggle = true; // quick tap → keep listening until next tap
      setToggleMode(true);
      return;
    }
    void stopListening();
  };

  const intro = t("saathi_intro");

  const composer = (
    <div
      className={
        desktop
          ? "sticky bottom-0 z-30 bg-[linear-gradient(180deg,transparent,var(--bg)_22%)] pb-5 pt-6"
          : "pointer-events-auto mx-3 rounded-[28px] bg-[linear-gradient(180deg,transparent,var(--bg)_22%)] px-1 pt-6"
      }
    >
      <p className={cn("mb-2 text-[12px] font-medium text-ink-3", desktop ? "px-1" : "px-2")}>{tx("Try saying", "ऐसे बोलें")}</p>
      <div className={desktop ? "mb-3 flex flex-wrap gap-2" : "no-scrollbar -mx-1 mb-3 flex gap-2 overflow-x-auto px-1"}>
        {chips.map((c, i) => (
          <motion.button
            key={c}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING, delay: Math.min(i, 6) * 0.04 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => void send({ text: c })}
            className="h-9 shrink-0 rounded-full bg-surface px-3.5 text-[13px] font-medium text-ink-2 hairline shadow-[var(--shadow-soft)] transition-colors hover:bg-surface-2 hover:text-ink"
          >
            {c}
          </motion.button>
        ))}
      </div>
      <div className="glass flex items-center gap-3 rounded-full p-2 pl-5 hairline shadow-[var(--shadow-lift)]">
        <div className="relative flex-1">
          <AnimatePresence mode="wait">
            {listening ? (
              <motion.div key="wave" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex h-14 flex-col justify-center">
                <Waveform analyser={analyser} active className="h-8 w-full" />
                <p className="mt-0.5 truncate text-[12px] text-ink-2">{interim || t("listening")}</p>
              </motion.div>
            ) : (
              <motion.form
                key="input"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = input;
                  setInput("");
                  void send({ text: v });
                }}
                className="flex h-14 items-center gap-2"
              >
                <label className="sr-only" htmlFor="saathi-input">
                  {t("type_message")}
                </label>
                <input
                  id="saathi-input"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={thinking ? t("thinking") : t("type_message")}
                  className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-3"
                />
                {input.trim() && (
                  <motion.button
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={SPRING}
                    whileTap={{ scale: 0.92 }}
                    type="submit"
                    aria-label={tx("Send", "भेजें")}
                    className="grid size-9 place-items-center rounded-full bg-navy text-white dark:bg-brand dark:text-[#00142e]"
                  >
                    <ArrowUp className="size-4" />
                  </motion.button>
                )}
              </motion.form>
            )}
          </AnimatePresence>
        </div>
        <div className="relative">
          {listening && (
            <>
              <span className="absolute inset-0 animate-pulse-ring rounded-full bg-brand/25" />
              <span className="absolute inset-0 animate-pulse-ring rounded-full bg-brand/15 [animation-delay:0.8s]" />
            </>
          )}
          <motion.button
            onPointerDown={onDown}
            onPointerUp={onUp}
            onPointerLeave={() => listening && !media.current.toggle && void stopListening()}
            onContextMenu={(e) => e.preventDefault()}
            animate={{ scale: listening ? 1.08 : 1 }}
            whileHover={{ scale: listening ? 1.08 : 1.03 }}
            whileTap={{ scale: 0.94 }}
            transition={{ type: "spring", stiffness: 500, damping: 30 }}
            aria-label={listening ? t("listening") : t("hold_to_talk")}
            aria-pressed={listening}
            className={cn(
              "relative grid size-14 touch-none select-none place-items-center rounded-full text-white transition-colors duration-300",
              listening ? "bg-brand shadow-[0_8px_24px_-8px_rgba(0,186,242,0.7)]" : "bg-navy shadow-[0_8px_20px_-10px_rgba(0,46,110,0.7)]",
            )}
          >
            <Mic className="size-[22px]" strokeWidth={2} />
          </motion.button>
        </div>
      </div>
      <p className="mt-2 text-center text-[11.5px] text-ink-3">
        {listening ? (toggleMode ? tx("Tap again to stop", "रोकने के लिए फिर टैप करें") : tx("Release to send", "छोड़ें तो भेज दूँगा")) : t("hold_to_talk")}
      </p>
    </div>
  );

  return (
    <div className={desktop ? "mx-auto flex w-full max-w-[720px] flex-col" : "flex min-h-full flex-col"}>
      <MHeader
        title={t("saathi")}
        subtitle={tx("Voice assistant · English, Hindi or Hinglish", "आवाज़ सहायक · हिंदी, English या Hinglish")}
        right={
          desktop ? (
            // The desktop top bar already has the language toggle.
            <CallMeButton variant="icon" />
          ) : (
            <>
              <CallMeButton variant="icon" />
              <LangToggle />
            </>
          )
        }
      />

      <div className={desktop ? "min-h-[45vh] flex-1 space-y-3 pb-4" : "flex-1 space-y-3 px-4 pb-[200px]"}>
        <LiveCallCard className="mb-1" />
        <AnimatePresence initial={false}>
          {msgs.map((m, i) => (
            <motion.div
              key={m.id}
              layout="position"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={SPRING}
              className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}
            >
              {m.role === "user" ? (
                <div
                  className={cn(
                    "max-w-[82%] rounded-[22px] rounded-br-md bg-navy px-4 py-2.5 text-[15px] leading-snug text-white shadow-[0_4px_14px_-8px_rgba(0,46,110,0.55)]",
                    m.pending && "opacity-70",
                  )}
                >
                  {m.pending ? <Dots light /> : stripEmoji(m.text) || m.text}
                </div>
              ) : (
                <div className="max-w-[92%]">
                  <div className="rounded-[22px] rounded-bl-md bg-surface px-4 py-3 text-[15px] leading-relaxed text-ink hairline shadow-[var(--shadow-soft)]">
                    <div className="flex items-start gap-2.5">
                      <span className="flex-1">{i === 0 ? intro : stripEmoji(m.text)}</span>
                      {i > 0 && (
                        <button
                          aria-label={tx("Play reply", "जवाब सुनें")}
                          onClick={() => say(m.id, m.text, m.lang, null)}
                          className={cn(
                            "mt-0.5 grid size-7 shrink-0 place-items-center rounded-full transition-colors",
                            speakingId === m.id ? "bg-brand text-white" : "bg-surface-2 text-ink-3 hover:bg-surface-3 hover:text-ink",
                          )}
                        >
                          <Volume2 className={cn("size-3.5", speakingId === m.id && "animate-pulse")} />
                        </button>
                      )}
                    </div>
                  </div>
                  {m.actions?.map((a) => (
                    <ActionBubble
                      key={a.id}
                      action={a}
                      autoConfirm={autoConfirm[a.id] ?? 0}
                      onSettled={() => {}}
                      onConfirmed={() => {
                        const id = ++seq;
                        const text = tx("Done, Ramesh ji! Your order is in the pool and being recorded on-chain.", "हो गया रमेश जी! आपका order pool में जुड़ गया। Chain पर दर्ज हो रहा है।");
                        setMsgs((ms) => [...ms, { id, role: "assistant", text, lang }]);
                        setSuggestions([]);
                        say(id, text, lang, null);
                      }}
                    />
                  ))}
                </div>
              )}
            </motion.div>
          ))}
          {thinking && (
            <motion.div key="thinking" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={SPRING} className="flex">
              <div className="rounded-[22px] rounded-bl-md bg-surface px-4 py-3 hairline shadow-[var(--shadow-soft)]">
                <Dots />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <div ref={listRef} />
      </div>

      {desktop ? (
        // Desktop: the composer sits inline under the chat and sticks to the bottom of the window.
        composer
      ) : (
        <>
          {/* composer (pinned in the phone overlay layer) */}
          <OverlayPortal>
            <div className="pointer-events-none absolute inset-x-0 bottom-[84px] z-30 md:bottom-[92px]">{composer}</div>
          </OverlayPortal>
        </>
      )}
    </div>
  );
}

function ActionBubble({ action, autoConfirm, onSettled, onConfirmed }: { action: PendingAction; autoConfirm: number; onSettled: () => void; onConfirmed: () => void }) {
  const pool = useQuery<Pool>(`pool:${action.payload.pool_id}`, () => api.pool(action.payload.pool_id), { staleMs: 5000 });
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...SPRING, delay: 0.2 }}
      className="mt-2 rounded-3xl bg-surface p-4 hairline shadow-[var(--shadow-lift)]"
    >
      <ConfirmCard
        compact
        action={action}
        sku={pool.data?.sku}
        autoConfirm={autoConfirm}
        onDone={() => {
          onSettled();
          onConfirmed();
        }}
        onCancel={onSettled}
      />
    </motion.div>
  );
}

function Dots({ light }: { light?: boolean }) {
  return (
    <span className="flex h-5 items-center gap-1" aria-label="…">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className={cn("size-1.5 rounded-full", light ? "bg-white" : "bg-ink-3")}
          animate={{ y: [0, -4, 0], opacity: [0.4, 1, 0.4] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }}
        />
      ))}
    </span>
  );
}
