"use client";

import { PhoneCall, ShieldCheck } from "lucide-react";
import { MHeader } from "@/components/merchant/MHeader";
import { Rise } from "@/components/merchant/bits";
import { CallHistory, CallMeButton, callsT, LiveCallCard, PhoneSettingsRow } from "@/components/merchant/calls";
import { CallSaathiButton } from "@/components/webcall/CallSaathiButton";
import { Card } from "@/components/ui/primitives";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/format";
import { useMerchantLayout } from "@/lib/merchant-view";

export default function CallsPage() {
  const { lang, tx } = useLang();
  const hi = lang === "hi";
  const desktop = useMerchantLayout() === "desktop";

  const hero = (
    <Card className={cn("p-5", desktop && "p-6")}>
      <span className="grid size-11 place-items-center rounded-2xl bg-navy text-white">
        <PhoneCall className="size-5" strokeWidth={1.9} />
      </span>
      <h2 className={cn("mt-4 text-[21px] font-semibold leading-tight tracking-[-0.025em] text-ink text-balance", hi && "lang-hi")}>{callsT.talk_on_phone[lang]}</h2>
      <p className={cn("mt-1.5 text-[14px] leading-snug text-ink-3", hi && "lang-hi")}>{callsT.talk_on_phone_sub[lang]}</p>
      <div className="mt-5 space-y-2.5">
        <CallMeButton variant="hero" />
        <CallSaathiButton />
      </div>
    </Card>
  );

  const aiNote = (
    <p className={cn("flex items-start gap-2 px-1 text-[12.5px] leading-snug text-ink-3", hi && "lang-hi")}>
      <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ok" strokeWidth={1.9} />
      {callsT.ai_note[lang]}
    </p>
  );

  return (
    <div>
      <MHeader back title={<span className={hi ? "lang-hi" : undefined}>{callsT.calls[lang]}</span>} subtitle={tx("Mohalla Saathi · AI assistant", "Mohalla साथी · AI सहायक")} />
      {desktop ? (
        // Desktop: "talk on the phone" + settings on the left, the live call and history on the right.
        <div className="grid items-start gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
          <div className="space-y-4 lg:sticky lg:top-24">
            <Rise i={0}>{hero}</Rise>
            <Rise i={1}>
              <PhoneSettingsRow />
            </Rise>
            <Rise i={2}>{aiNote}</Rise>
          </div>
          <div className="min-w-0 space-y-6">
            <LiveCallCard />
            <Rise i={1}>
              <CallHistory />
            </Rise>
          </div>
        </div>
      ) : (
        <div className="space-y-5 px-4">
          <LiveCallCard />
          <Rise i={0}>{hero}</Rise>
          <Rise i={1} className="space-y-3">
            <PhoneSettingsRow />
            {aiNote}
          </Rise>
          <Rise i={2}>
            <CallHistory />
          </Rise>
        </div>
      )}
    </div>
  );
}
