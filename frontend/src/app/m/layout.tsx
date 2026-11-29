"use client";

import { useCallback, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { RoleGate, useMe } from "@/components/RoleGate";
import { PhoneFrame } from "@/components/merchant/PhoneFrame";
import { DesktopShell, DesktopLoading } from "@/components/merchant/DesktopShell";
import { TabBar } from "@/components/merchant/TabBar";
import { Toaster } from "@/components/ui/Toaster";
import { WebCallLayer } from "@/components/webcall/WebCallLayer";
import { Skeleton } from "@/components/ui/primitives";
import { LangProvider, readStoredLang } from "@/lib/i18n";
import { useMerchantLayout } from "@/lib/merchant-view";
import { api } from "@/lib/api";
import type { Lang } from "@/lib/types";

/** Language for the whole merchant area; stays mounted when switching between desktop and phone view. */
function MerchantLang({ children }: { children: React.ReactNode }) {
  const me = useMe();
  const onLang = useCallback((l: Lang) => {
    api.patchMe(l).catch(() => {});
  }, []);
  const initial: Lang = readStoredLang() ?? me?.profile.lang ?? "hi";
  return (
    <LangProvider initial={initial} onChange={onLang}>
      {children}
    </LangProvider>
  );
}

/** Phone layout: the 390px app with its own scroller, tab bar and overlay layer (inside PhoneFrame on md+). */
function MerchantShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [pathname]);
  return (
    <>
      <div ref={scroller} id="m-scroll" className="no-scrollbar absolute inset-0 overflow-y-auto overscroll-contain pb-32 pt-[env(safe-area-inset-top)] md:pt-11">
        {children}
      </div>
      <TabBar />
      <div id="m-overlay" className="pointer-events-none absolute inset-0 z-[60]" />
      <WebCallLayer />
      <Toaster contained />
    </>
  );
}

function PhoneLoading() {
  return (
    <div className="space-y-4 px-5 pt-16">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-56 rounded-[28px]" />
      <Skeleton className="h-28" />
      <Skeleton className="h-40" />
    </div>
  );
}

export default function MerchantLayout({ children }: { children: React.ReactNode }) {
  // Server snapshot is "desktop", so SSR and the first client render agree; phone users switch right after.
  const layout = useMerchantLayout();
  const fallback =
    layout === "desktop" ? (
      <>
        {/* SSR can't know the screen size: let CSS pick, so real phones never flash the desktop skeleton */}
        <div className="hidden md:block">
          <DesktopLoading />
        </div>
        <div className="md:hidden">
          <PhoneFrame>
            <PhoneLoading />
          </PhoneFrame>
        </div>
      </>
    ) : (
      <PhoneFrame>
        <PhoneLoading />
      </PhoneFrame>
    );
  return (
    <RoleGate role="merchant" fallback={fallback}>
      <MerchantLang>
        {layout === "desktop" ? (
          <DesktopShell>{children}</DesktopShell>
        ) : (
          <PhoneFrame>
            <MerchantShell>{children}</MerchantShell>
          </PhoneFrame>
        )}
      </MerchantLang>
    </RoleGate>
  );
}
