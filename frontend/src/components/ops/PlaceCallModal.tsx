"use client";

import { motion } from "motion/react";
import { AudioLines, Check, PhoneOutgoing, Search, ShieldCheck, Store, Hash } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Sheet";
import { Skeleton } from "@/components/ui/primitives";
import { toast } from "@/components/ui/Toaster";
import { PURPOSE } from "@/components/calls/meta";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/format";
import { normalizeAny } from "@/lib/phone";
import { invalidate, useQuery } from "@/lib/query";
import type { Call, CallContact, CallPurpose, Lang } from "@/lib/types";
import { useGateway } from "./PhoneLinePill";

export interface PlaceCallPrefill {
  purpose?: CallPurpose;
  merchant_id?: string;
  context?: Record<string, unknown>;
  label?: string;
}

const PURPOSES: CallPurpose[] = ["test", "assist", "pool_closing", "delivery", "repayment"];

export function PlaceCallModal({ prefill, onClose, onPlaced }: { prefill: PlaceCallPrefill | null; onClose: () => void; onPlaced: (c: Call) => void }) {
  return (
    <Modal open={!!prefill} onClose={onClose} label="Place a call" className="max-w-[560px]">
      {prefill && <Body prefill={prefill} onClose={onClose} onPlaced={onPlaced} />}
    </Modal>
  );
}

function Seg<T extends string>({ value, options, onChange, id }: { value: T; options: { v: T; label: React.ReactNode }[]; onChange: (v: T) => void; id: string }) {
  return (
    <div role="radiogroup" className="relative inline-grid auto-cols-fr grid-flow-col rounded-full bg-surface-2 p-1 text-[13px] font-medium">
      {options.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)} className={cn("relative z-10 flex h-8 items-center justify-center gap-1.5 rounded-full px-3.5 transition-colors", value === o.v ? "text-ink" : "text-ink-3 hover:text-ink-2")}>
          {value === o.v && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 -z-10 rounded-full bg-surface shadow-[var(--shadow-soft)] hairline" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Body({ prefill, onClose, onPlaced }: { prefill: PlaceCallPrefill; onClose: () => void; onPlaced: (c: Call) => void }) {
  const contacts = useQuery<CallContact[]>("ops:contacts", api.callContacts, { staleMs: 5000 });
  const gw = useGateway();
  const [mode, setMode] = useState<"shop" | "number">("shop");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(prefill.merchant_id ?? null);
  const [num, setNum] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [purpose, setPurpose] = useState<CallPurpose>(prefill.purpose ?? "test");
  const [langPick, setLang] = useState<Lang | null>(null);
  const [busy, setBusy] = useState(false);
  const [webBusy, setWebBusy] = useState(false);

  const list = useMemo(() => {
    const all = contacts.data ?? [];
    const s = q.trim().toLowerCase();
    const f = s ? all.filter((c) => `${c.merchant.name} ${c.merchant.owner_name} ${c.merchant.area_name}`.toLowerCase().includes(s)) : all;
    return [...f].sort((a, b) => Number(b.consent) - Number(a.consent));
  }, [contacts.data, q]);
  const picked = (contacts.data ?? []).find((c) => c.merchant.id === sel && c.consent);
  const lang: Lang = langPick ?? picked?.lang ?? "hi";
  const normalized = normalizeAny(num);
  const ready = mode === "shop" ? !!picked : !!normalized && agreed;
  const lineDown = gw.data && !(gw.data.online && gw.data.phone_connected);

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    try {
      const c = await api.placeCall(
        mode === "shop"
          ? { purpose, merchant_id: picked!.merchant.id, lang, context: prefill.context }
          : { purpose, to_number: normalized!, consent_confirmed: true, lang, context: prefill.context },
      );
      toast(`Calling ${c.merchant?.name ?? c.to_masked}`, { tone: "success", body: lineDown ? "Queued — it rings as soon as the phone line is back." : "Mohalla Saathi is dialling now." });
      void invalidate("ops:calls");
      onPlaced(c);
      onClose();
    } catch (e) {
      toast("Couldn't place the call", { tone: "error", body: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  /** Ring the shop's Mohalla app instead of their phone (works while they have the app open). */
  const ringApp = async () => {
    if (!picked) return;
    setWebBusy(true);
    try {
      const c = await api.placeCall({ purpose, merchant_id: picked.merchant.id, lang, context: prefill.context, channel: "web" });
      toast(`Ringing ${c.merchant?.name ?? "the shop"}'s app`, { tone: "success", body: "Unanswered after 30 s → no answer; then you can try their phone." });
      void invalidate("ops:calls");
      onPlaced(c);
      onClose();
    } catch (e) {
      toast("Couldn't ring the app", { tone: "error", body: errorMessage(e) });
    } finally {
      setWebBusy(false);
    }
  };

  return (
    <div>
      <div className="flex items-center gap-3 pr-8">
        <span className="grid size-11 place-items-center rounded-full bg-[linear-gradient(135deg,#22C6FF,#0A6BD6)] text-white shadow-[0_10px_26px_-10px_rgba(0,186,242,0.9)]">
          <PhoneOutgoing className="size-[18px]" />
        </span>
        <div>
          <p className="text-[19px] font-semibold tracking-[-0.02em] text-ink">Place a call</p>
          <p className="text-[13px] text-ink-3">{prefill.label ?? "Mohalla Saathi dials from the venue phone's SIM."}</p>
        </div>
      </div>

      <div className="mt-5">
        <Seg
          id="mode"
          value={mode}
          onChange={setMode}
          options={[
            { v: "shop", label: <><Store className="size-3.5" /> Shop</> },
            { v: "number", label: <><Hash className="size-3.5" /> Any number</> },
          ]}
        />
      </div>

      {mode === "shop" ? (
        <div className="mt-3">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search shops" aria-label="Search shops" className="h-10 w-full rounded-xl bg-surface-2 pl-10 pr-3 text-[14px] text-ink outline-none hairline placeholder:text-ink-3 focus-visible:ring-2 focus-visible:ring-brand" />
          </label>
          <div className="no-scrollbar mt-2 max-h-[232px] overflow-y-auto rounded-2xl hairline">
            {!contacts.data ? (
              <div className="space-y-1.5 p-2">
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
              </div>
            ) : list.length === 0 ? (
              <p className="px-4 py-8 text-center text-[13px] text-ink-3">{q ? "No shop matches." : "No shop has saved a phone number yet."}</p>
            ) : (
              <ul role="listbox" aria-label="Shops">
                {list.map((c) => {
                  const on = sel === c.merchant.id && c.consent;
                  return (
                    <li key={c.merchant.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={on}
                        disabled={!c.consent}
                        onClick={() => setSel(c.merchant.id)}
                        className={cn("relative flex w-full items-center gap-3 border-b border-line px-3.5 py-2.5 text-left transition-colors last:border-0", c.consent ? "hover:bg-surface-2/70" : "cursor-not-allowed opacity-55")}
                      >
                        {on && <motion.span layoutId="contact-sel" className="absolute inset-0 bg-brand-soft" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
                        <span className="relative grid size-9 shrink-0 place-items-center rounded-full bg-surface-3 text-[13px] font-semibold text-ink-2">{c.merchant.name.charAt(0)}</span>
                        <span className="relative min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-medium text-ink">{c.merchant.name}</span>
                          <span className="block truncate text-[12px] text-ink-3">
                            {c.merchant.owner_name} · <span className="tabular">{c.phone_masked}</span> · {c.lang === "hi" ? "हिन्दी" : "English"}
                          </span>
                        </span>
                        {c.consent ? (
                          on ? (
                            <span className="relative grid size-6 place-items-center rounded-full bg-brand text-[#00213f]"><Check className="size-3.5" strokeWidth={3} /></span>
                          ) : (
                            <span className="relative rounded-full bg-ok-soft px-2 py-0.5 text-[11px] font-semibold text-ok">Consented</span>
                          )
                        ) : (
                          <span className="relative rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-ink-3">No consent</span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <input
            value={num}
            onChange={(e) => setNum(e.target.value)}
            inputMode="tel"
            autoComplete="tel"
            placeholder="+91 98765 43210"
            aria-label="Phone number"
            aria-invalid={!!num && !normalized}
            className={cn("h-11 w-full rounded-xl bg-surface-2 px-4 font-mono text-[15px] text-ink outline-none hairline placeholder:font-sans placeholder:text-ink-3 focus-visible:ring-2 focus-visible:ring-brand", num && !normalized && "ring-1 ring-danger/50")}
          />
          {num && !normalized && <p className="-mt-1.5 text-[12px] text-danger">Enter a 10-digit Indian mobile or a +country number.</p>}
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-surface-2/70 p-3.5">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 size-4 accent-[var(--brand)]" required />
            <span className="text-[13px] text-ink">
              This person agreed to receive this call <span className="text-danger">*</span>
              <span className="mt-0.5 block text-[12px] text-ink-3">Required. We only call people who said yes.</span>
            </span>
          </label>
        </div>
      )}

      <div className="mt-5">
        <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">Purpose</p>
        <div className="flex flex-wrap gap-1.5">
          {PURPOSES.map((p) => (
            <button key={p} type="button" onClick={() => setPurpose(p)} aria-pressed={purpose === p} className={cn("relative h-8 rounded-full px-3.5 text-[13px] font-medium transition-colors", purpose === p ? "text-[#00213f]" : "bg-surface-2 text-ink-2 hover:text-ink")}>
              {purpose === p && <motion.span layoutId="purpose-pill" className="absolute inset-0 rounded-full bg-brand" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
              <span className="relative">{PURPOSE[p].en}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-3">Language</p>
        <Seg id="lang" value={lang} onChange={(v) => setLang(v)} options={[{ v: "hi", label: <span className="lang-hi">हिन्दी</span> }, { v: "en", label: "English" }]} />
      </div>

      <p className="mt-5 flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-3">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ok" />
        {lineDown ? "The phone line is offline — the call waits in the queue until the worker reconnects." : "The agent says it's an AI in its first sentence and never asks for an OTP or PIN."}
      </p>

      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        {mode === "shop" && (
          <Button variant="outline" disabled={!picked || busy} loading={webBusy} onClick={() => void ringApp()}>
            {!webBusy && <AudioLines className="size-4" />} Call in app
          </Button>
        )}
        <Button variant="primary" disabled={!ready || webBusy} loading={busy} onClick={() => void submit()}>
          {!busy && <PhoneOutgoing className="size-4" />} Call now
        </Button>
      </div>
    </div>
  );
}
