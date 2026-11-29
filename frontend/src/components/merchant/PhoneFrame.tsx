"use client";

import { BatteryFull, MapPin, Monitor, Signal, Wifi } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useMe } from "@/components/RoleGate";
import { Logo } from "@/components/ui/Logo";
import { Skeleton } from "@/components/ui/primitives";
import { LangToggle } from "@/components/ui/LangToggle";
import { useDemoNow } from "@/lib/clock";
import { mocksEnabled } from "@/lib/config";
import { useLang } from "@/lib/i18n";
import { setMerchantView } from "@/lib/merchant-view";

function StatusBar() {
  const now = useDemoNow();
  const time = now
    ? new Date(now).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" })
    : "9:00";
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-50 hidden h-12 items-center justify-between bg-[linear-gradient(to_bottom,var(--bg)_55%,transparent)] px-8 pt-1 text-[15px] font-semibold text-ink md:flex">
      <span className="tabular w-14">{time}</span>
      <span className="h-[30px] w-[110px] rounded-full bg-black" aria-hidden />
      <span className="flex w-14 items-center justify-end gap-1">
        <Signal className="size-4" strokeWidth={2.5} />
        <Wifi className="size-4" strokeWidth={2.5} />
        <BatteryFull className="size-5" strokeWidth={2} />
      </span>
    </div>
  );
}

/**
 * Phone view: on md+ the merchant app sits in a refined phone frame on an ambient background (great on a
 * projector), next to the signed-in shop's name and a switch back to the desktop dashboard. On real phones it is
 * full-screen with no extras.
 */
export function PhoneFrame({ children }: { children: React.ReactNode }) {
  const mocks = useSyncExternalStore(
    () => () => {},
    mocksEnabled,
    () => false,
  );
  const me = useMe();
  const { tx } = useLang();
  const m = me?.merchant ?? null;
  const area = m?.area_name?.trim();
  return (
    <div className="relative min-h-dvh md:flex md:h-dvh md:items-center md:justify-center md:gap-16 md:overflow-clip md:bg-[#dde5ef] md:p-6 dark:md:bg-bg">
      {/* Visible architectural street studio backdrop */}
      <div aria-hidden className="pointer-events-none absolute inset-0 hidden md:block">
        <img
          src="/art/app-light-bg.webp"
          alt=""
          role="presentation"
          className="h-full w-full object-cover object-left opacity-95 dark:opacity-15"
        />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(236,242,249,0.82)_0%,rgba(236,242,249,0.52)_42%,rgba(236,242,249,0.28)_100%)] dark:bg-[radial-gradient(ellipse_at_50%_40%,rgba(255,255,255,0.04),transparent_70%)]" />
      </div>

      <aside className="relative z-10 hidden max-w-[300px] lg:block">
        <Logo size={34} paytmPrefix />
        <p className="mt-10 text-[13px] font-medium text-ink-3">{tx("Your shop", "आपकी दुकान")}</p>
        {m ? (
          <>
            <h2 className="mt-1.5 text-[30px] font-semibold leading-[1.08] tracking-[-0.04em] text-ink">{m.name}</h2>
            {area && (
              <p className="mt-2 inline-flex items-center gap-1.5 text-[14px] font-medium text-ink-2">
                <MapPin className="size-4 text-ink-3" aria-hidden /> {area}
              </p>
            )}
          </>
        ) : (
          <div className="mt-3 space-y-2" aria-hidden>
            <Skeleton className="h-8 w-56" />
            <Skeleton className="h-4 w-32" />
          </div>
        )}
        <p className="mt-4 text-[15px] leading-relaxed text-ink-2">
          {tx(
            "Your Mohalla app as it looks on a phone: order by voice and save by pooling with shops nearby.",
            "आपका Mohalla ऐप, फ़ोन जैसा: बोलकर order करें, पास की दुकानों के साथ pool में बचत करें।",
          )}
        </p>
        <div className="mt-8 flex items-center justify-between rounded-2xl bg-surface px-4 py-2.5 shadow-[inset_0_0_0_1px_var(--line),var(--shadow-soft)]">
          <span className="text-[14px] font-medium text-ink">{tx("Language", "भाषा")}</span>
          <LangToggle />
        </div>
        <button
          onClick={() => setMerchantView("desktop")}
          className="mt-3 flex w-full items-center justify-between rounded-2xl bg-surface px-4 py-3 text-[14px] font-medium text-ink shadow-[inset_0_0_0_1px_var(--line),var(--shadow-soft)] transition hover:shadow-[inset_0_0_0_1px_var(--line),var(--shadow-lift)] active:scale-[0.99]"
        >
          <span>{tx("Desktop view", "डेस्कटॉप व्यू")}</span>
          <Monitor className="size-4 text-ink-3" aria-hidden />
        </button>
        {mocks && <p className="mt-6 inline-flex rounded-full bg-surface-2 px-3 py-1 text-[12px] font-medium text-ink-2">{tx("Running on mock data", "Mock data पर चल रहा है")}</p>}
      </aside>

      {/* md..lg: the aside is hidden, so offer the switch as a floating pill */}
      <button
        onClick={() => setMerchantView("desktop")}
        className="glass absolute right-5 top-5 z-20 hidden h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium text-ink shadow-[var(--shadow-soft)] hairline transition hover:text-ink-2 md:inline-flex lg:hidden"
      >
        <Monitor className="size-3.5" aria-hidden />
        <span>{tx("Desktop view", "डेस्कटॉप व्यू")}</span>
      </button>

      <div className="relative z-10 md:shrink-0">
        <div
          className="relative h-dvh w-full overflow-clip bg-bg md:h-[min(844px,calc(100dvh-48px))] md:w-[390px] md:rounded-[54px] md:shadow-[0_0_0_11px_#0d1017,0_0_0_12.5px_#3a3f4b,0_50px_120px_-30px_rgba(0,20,60,0.55)]"
          style={{ isolation: "isolate" }}
        >
          <StatusBar />
          {children}
        </div>
      </div>
    </div>
  );
}
