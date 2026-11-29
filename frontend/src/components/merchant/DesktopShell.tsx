"use client";

import Link from "next/link";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import { BarChart3, Home, LogOut, Mic, PhoneCall, ScanLine, ShieldCheck, Smartphone, type LucideIcon } from "lucide-react";
import { useMe } from "@/components/RoleGate";
import { LangToggle } from "@/components/merchant/MHeader";
import { Button } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { Badge, Skeleton } from "@/components/ui/primitives";
import { Toaster } from "@/components/ui/Toaster";
import { WebCallLayer } from "@/components/webcall/WebCallLayer";
import { signOut } from "@/lib/auth";
import { cn } from "@/lib/format";
import { useLang, type TKey } from "@/lib/i18n";
import { setMerchantView } from "@/lib/merchant-view";
import { clearQueries } from "@/lib/query";
import type { Lang } from "@/lib/types";

/** Copy that isn't in the shared dictionary (TabBar's home/talk/scan/trust labels are reused via `t`). */
const DT = {
  sales: { hi: "बिक्री", en: "Sales" },
  calls: { hi: "कॉल", en: "Calls" },
  merchant: { hi: "दुकानदार", en: "Merchant" },
  phone_view: { hi: "फ़ोन व्यू", en: "Phone view" },
  sign_out: { hi: "साइन आउट", en: "Sign out" },
  sections: { hi: "दुकान के सेक्शन", en: "Shop sections" },
} satisfies Record<string, Record<Lang, string>>;

type NavItem = { href: string; icon: LucideIcon } & ({ key: TKey } | { label: keyof typeof DT });

const NAV: NavItem[] = [
  { href: "/m", key: "home", icon: Home },
  { href: "/m/talk", key: "talk", icon: Mic },
  { href: "/m/scan", key: "scan", icon: ScanLine },
  { href: "/m/sales", label: "sales", icon: BarChart3 },
  { href: "/m/trust", key: "trust", icon: ShieldCheck },
  { href: "/m/calls", label: "calls", icon: PhoneCall },
];

function isOn(href: string, pathname: string) {
  if (href === "/m") return pathname === "/m" || pathname.startsWith("/m/pools");
  if (href === "/m/sales") return pathname.startsWith("/m/sales") || pathname.startsWith("/m/bill");
  return pathname.startsWith(href);
}

function Nav() {
  const pathname = usePathname();
  const { lang, t } = useLang();
  return (
    <nav
      aria-label={DT.sections[lang]}
      className="no-scrollbar order-last -mx-1 flex w-full justify-center overflow-x-auto lg:order-none lg:mx-0 lg:w-auto"
    >
      <ul className="relative flex items-center gap-1 rounded-full bg-surface-2 p-1 text-[13px] font-medium">
        {NAV.map((item) => {
          const on = isOn(item.href, pathname);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "relative z-10 flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 transition-colors",
                  on ? "text-ink" : "text-ink-3 hover:text-ink-2",
                )}
              >
                {on && (
                  <motion.span
                    layoutId="m-desk-tab"
                    className="absolute inset-0 -z-10 rounded-full bg-surface shadow-[var(--shadow-soft)]"
                    transition={{ type: "spring", stiffness: 500, damping: 36 }}
                  />
                )}
                <Icon className="size-3.5" strokeWidth={on ? 2.3 : 2} aria-hidden />
                {"key" in item ? t(item.key) : DT[item.label][lang]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Header() {
  const me = useMe();
  const router = useRouter();
  const { lang } = useLang();
  const hi = lang === "hi";
  return (
    <header className="glass sticky top-0 z-[60] border-b border-line">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-6 py-3 lg:h-16 lg:flex-nowrap lg:py-0">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/m" aria-label="Mohalla home" className="shrink-0">
            <Logo size={28} />
          </Link>
          <span className="hidden h-5 w-px bg-line-strong lg:block" />
          <span className="hidden max-w-[220px] truncate text-[14px] font-medium tracking-[-0.01em] text-ink lg:inline">{me?.merchant?.name ?? me?.profile.display_name}</span>
          <Badge tone="brand" className={cn("hidden xl:inline-flex", hi && "lang-hi")}>
            {DT.merchant[lang]}
          </Badge>
        </div>
        <Nav />
        <div className="flex shrink-0 items-center gap-2">
          <LangToggle />
          <Button variant="secondary" size="sm" onClick={() => setMerchantView("phone")} title={lang === "hi" ? "फ़ोन जैसा दिखाएँ" : "Show the app in a phone frame"}>
            <Smartphone className="size-3.5" aria-hidden />
            <span className={hi ? "lang-hi" : undefined}>{DT.phone_view[lang]}</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await signOut("merchant");
              clearQueries();
              router.push("/login");
            }}
          >
            <LogOut className="size-3.5" aria-hidden />
            <span className={hi ? "lang-hi" : undefined}>{DT.sign_out[lang]}</span>
          </Button>
        </div>
      </div>
    </header>
  );
}

/**
 * Desktop website layout for the merchant area (md+ screens, unless the shop picked the phone mockup).
 * The window scrolls; there is deliberately no `#m-scroll` here, and no tab bar.
 */
export function DesktopShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);
  return (
    <div className="relative isolate min-h-dvh bg-bg">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <img
          src="/art/app-light-bg.webp"
          alt=""
          role="presentation"
          className="h-full w-full object-cover object-left opacity-85 dark:opacity-15"
        />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(245,246,248,0.28)_0%,rgba(245,246,248,0.52)_48%,rgba(245,246,248,0.72)_100%)] dark:bg-[linear-gradient(180deg,rgba(2,6,18,0.88)_0%,var(--bg)_65%)]" />
      </div>
      <Header />
      <main className="mx-auto max-w-[1240px] px-6 pb-20 pt-10">{children}</main>
      {/* full-viewport layer for OverlayPortal sheets/docks */}
      <div id="m-overlay" className="pointer-events-none fixed inset-0 z-[70]" />
      <WebCallLayer />
      <Toaster />
    </div>
  );
}

/** Shown while the profile loads (no `useMe` yet). */
export function DesktopLoading() {
  return (
    <div className="min-h-dvh bg-bg">
      <header className="glass sticky top-0 z-[60] border-b border-line">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-3 px-6">
          <Logo size={28} />
          <Skeleton className="hidden h-9 w-[420px] rounded-full lg:block" />
          <Skeleton className="h-8 w-40 rounded-full" />
        </div>
      </header>
      <main className="mx-auto max-w-[1240px] px-6 pb-20 pt-10">
        <Skeleton className="h-10 w-80" />
        <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[138px] rounded-[22px]" />
          ))}
        </div>
        <div className="mt-10 grid grid-cols-12 gap-6">
          <Skeleton className="col-span-12 h-72 rounded-[22px] lg:col-span-8" />
          <Skeleton className="col-span-12 h-72 rounded-[22px] lg:col-span-4" />
        </div>
      </main>
    </div>
  );
}
