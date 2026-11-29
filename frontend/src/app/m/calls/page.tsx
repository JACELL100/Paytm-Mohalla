"use client";

import { motion } from "motion/react";
import { PhoneCall, ShieldCheck } from "lucide-react";
import { MHeader } from "@/components/merchant/MHeader";
import { CallHistory, CallMeButton, callsT, LiveCallCard, PhoneSettingsRow } from "@/components/merchant/calls";
import { CallSaathiButton } from "@/components/webcall/CallSaathiButton";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/format";
import { useMerchantLayout } from "@/lib/merchant-view";

export default function CallsPage() {
  const { lang } = useLang();
  const hi = lang === "hi";
  const desktop = useMerchantLayout() === "desktop";

  const hero = (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="relative overflow-hidden rounded-[30px] bg-[linear-gradient(150deg,#0A3D85_0%,#002E6E_100%)] p-5 text-white shadow-[0_24px_50px_-24px_rgba(0,46,110,0.8)]"
    >
      <div aria-hidden className="absolute -right-12 -top-12 size-44 rounded-full bg-[#22C6FF]/25 blur-2xl" />
      <div aria-hidden className="absolute -bottom-16 -left-10 size-40 rounded-full bg-[#2fd176]/15 blur-2xl" />
      <span className="relative grid size-12 place-items-center rounded-2xl bg-white/12 ring-1 ring-white/15">
        <PhoneCall className="size-6" />
      </span>
      <h2 className={cn("relative mt-4 text-[22px] font-semibold leading-tight tracking-[-0.02em]", hi && "lang-hi")}>{callsT.talk_on_phone[lang]}</h2>
      <p className={cn("relative mt-1 text-[14px] text-white/75", hi && "lang-hi")}>{callsT.talk_on_phone_sub[lang]}</p>
      <CallMeButton variant="hero" className="relative mt-5" />
      <CallSaathiButton className="relative mt-2.5" />
    </motion.section>
  );

  const aiNote = (
    <p className={cn("flex items-start gap-2 px-1 text-[12.5px] leading-snug text-ink-3", hi && "lang-hi")}>
      <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ok" />
      {callsT.ai_note[lang]}
    </p>
  );

  return (
    <div>
      <MHeader back title={<span className={hi ? "lang-hi" : undefined}>{callsT.calls[lang]}</span>} subtitle="Mohalla Saathi · AI" />
      {desktop ? (
        // Desktop: "talk on the phone" + settings on the left, the live call and history on the right.
        <div className="grid items-start gap-6 lg:grid-cols-[400px_minmax(0,1fr)]">
          <div className="space-y-5 lg:sticky lg:top-24">
            {hero}
            <PhoneSettingsRow />
            {aiNote}
          </div>
          <div className="min-w-0 space-y-5">
            <LiveCallCard />
            <CallHistory />
          </div>
        </div>
      ) : (
        <div className="space-y-5 px-4">
          <LiveCallCard />

          {hero}

          <PhoneSettingsRow />

          {aiNote}

          <CallHistory />
        </div>
      )}
    </div>
  );
}
