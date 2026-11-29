"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Check, LayoutDashboard, MapPin, Search, Store, Truck } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { getToken, homeFor } from "@/lib/auth";
import { clearQueries, useQuery } from "@/lib/query";
import { cn } from "@/lib/format";
import { Logo } from "@/components/ui/Logo";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/primitives";
import { Toaster, toast } from "@/components/ui/Toaster";
import { LangToggle } from "@/components/ui/LangToggle";
import { spring } from "@/components/ui/motion";
import { useLang } from "@/lib/i18n";
import { shopIcon, stripEmoji } from "@/lib/icons";
import { useHealth } from "@/components/ui/SimulationBadge";
import { LiveOnboarding } from "@/components/live/LiveOnboarding";
import type { Merchant, Role } from "@/lib/types";

const roles: { role: Role; title: [string, string]; body: [string, string]; icon: typeof Store }[] = [
  { role: "merchant", title: ["I run a shop", "मेरी दुकान है"], body: ["Get demand forecasts, join pools, save on every case.", "मांग का अनुमान पाएँ, pools से जुड़ें, हर पेटी पर बचत करें।"], icon: Store },
  { role: "distributor", title: ["I'm a distributor", "मैं distributor हूँ"], body: ["Receive pooled orders with guaranteed payment.", "पक्के भुगतान के साथ pooled orders पाएँ।"], icon: Truck },
  { role: "ops", title: ["Paytm team", "Paytm टीम"], body: ["See the network, KPIs and run the demo.", "Network, KPIs देखें और demo चलाएँ।"], icon: LayoutDashboard },
];

/** Live mode (DEMO_MODE=false): create a real shop / distributor. Demo mode: claim a seeded shop (unchanged). */
export default function OnboardingPage() {
  const router = useRouter();
  const health = useHealth();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    getToken().then((t) => {
      if (!t) router.replace("/login?next=/onboarding");
      else setReady(true);
    });
  }, [router]);
  if (!ready || !health.data) {
    return (
      <main className="min-h-dvh bg-bg">
        <div className="mx-auto max-w-3xl space-y-3 px-5 pt-24">
          <Skeleton className="h-12 w-80" />
          <Skeleton className="h-44 rounded-[24px]" />
        </div>
      </main>
    );
  }
  return health.data.demo_mode ? <DemoOnboarding /> : <LiveOnboarding />;
}

function DemoOnboarding() {
  const router = useRouter();
  const { tx, lang } = useLang();
  const li = lang === "hi" ? 1 : 0;
  const [role, setRole] = useState<Role | null>(null);
  const [shop, setShop] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    getToken().then((t) => {
      if (!t) router.replace("/login?next=/onboarding");
      else setReady(true);
    });
  }, [router]);

  const shops = useQuery<Merchant[]>(ready && role === "merchant" ? "onboarding-shops" : null, api.onboardingShops);
  const filtered = useMemo(
    () => (shops.data ?? []).filter((s) => s.name.toLowerCase().includes(q.toLowerCase()) || s.owner_name.toLowerCase().includes(q.toLowerCase())),
    [shops.data, q],
  );

  const finish = async () => {
    if (!role) return;
    setSaving(true);
    try {
      const me = await api.onboarding(role, role === "merchant" ? (shop ?? undefined) : undefined);
      clearQueries();
      router.replace(homeFor(me.profile.role));
    } catch (e) {
      setSaving(false);
      toast(tx("Couldn't finish setup", "Setup पूरा नहीं हुआ"), { body: errorMessage(e), tone: "error" });
    }
  };

  const step = role === "merchant" ? 2 : 1;

  return (
    <main className="relative isolate min-h-dvh overflow-hidden bg-bg">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10">
        <img
          src="/art/app-light-bg.webp"
          alt=""
          role="presentation"
          className="h-full w-full object-cover object-left opacity-85 dark:opacity-15"
        />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(245,246,248,0.34)_0%,rgba(245,246,248,0.58)_55%,rgba(245,246,248,0.72)_100%)] dark:bg-[linear-gradient(180deg,rgba(2,6,18,0.88)_0%,var(--bg)_85%)]" />
      </div>
      <Toaster />
      <header className="glass-bar sticky top-0 z-30">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-3 px-5">
          <Logo size={30} paytmPrefix />
          <div className="flex items-center gap-3">
            <span className="tabular text-[13px] text-ink-3">
              {tx("Step", "चरण")} {step} {tx("of", "/")} {role === "merchant" ? 2 : role ? 1 : 2}
            </span>
            <LangToggle />
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-3xl px-5 pb-32">
        <AnimatePresence mode="wait">
          {role !== "merchant" || !role ? (
            <motion.div key="roles" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={spring}>
              <h1 className="display mt-10 text-[34px] text-ink sm:text-[44px]">{tx("How will you use Mohalla?", "आप Mohalla कैसे इस्तेमाल करेंगे?")}</h1>
              <p className="mt-3 text-[15px] text-ink-2">{tx("You can only pick one role per account.", "हर account के लिए एक ही role चुन सकते हैं।")}</p>
              <div className="mt-8 grid gap-3 sm:grid-cols-3">
                {roles.map((r) => {
                  const active = role === r.role;
                  return (
                    <motion.button
                      key={r.role}
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.985 }}
                      transition={{ type: "spring", stiffness: 500, damping: 34 }}
                      onClick={() => setRole(r.role)}
                      className={cn(
                        "relative flex flex-col items-start rounded-[22px] bg-surface p-5 text-left shadow-[inset_0_0_0_1px_var(--line),var(--shadow-card)] transition-shadow duration-300 hover:shadow-[inset_0_0_0_1px_var(--line),var(--shadow-lift)]",
                        active && "shadow-[inset_0_0_0_2px_var(--brand),var(--shadow-lift)] hover:shadow-[inset_0_0_0_2px_var(--brand),var(--shadow-lift)]",
                      )}
                    >
                      <span className={cn("grid size-11 place-items-center rounded-[14px] transition-colors duration-200", active ? "bg-navy text-white" : "bg-surface-2 text-ink-2")}>
                        <r.icon className="size-5" />
                      </span>
                      <span className="mt-5 text-[17px] font-semibold tracking-[-0.02em] text-ink">{r.title[li]}</span>
                      <span className="mt-1.5 text-[13.5px] leading-snug text-ink-2">{r.body[li]}</span>
                      {active && (
                        <motion.span layoutId="role-check" className="absolute right-4 top-4 grid size-6 place-items-center rounded-full bg-brand text-white">
                          <Check className="size-3.5" strokeWidth={3} />
                        </motion.span>
                      )}
                    </motion.button>
                  );
                })}
              </div>
            </motion.div>
          ) : (
            <motion.div key="shops" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={spring}>
              <button onClick={() => setRole(null)} className="press -ml-2 mt-6 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13.5px] text-ink-2 hover:bg-surface-2 hover:text-ink">
                <ArrowLeft className="size-4" /> {tx("Change role", "Role बदलें")}
              </button>
              <h1 className="display mt-4 text-[34px] text-ink sm:text-[44px]">{tx("Find your shop", "अपनी दुकान ढूँढें")}</h1>
              <p className="mt-3 text-[15px] text-ink-2">{tx("We matched these Paytm shops near Marol. Pick yours to claim it.", "मरोल के पास ये Paytm दुकानें मिलीं। अपनी दुकान चुनें।")}</p>
              <label className="mt-6 flex h-12 items-center gap-3 rounded-full bg-surface px-5 shadow-[inset_0_0_0_1px_var(--line-strong)] transition-shadow duration-200 focus-within:shadow-[inset_0_0_0_1px_var(--brand),0_0_0_4px_var(--brand-soft)]">
                <Search className="size-4 text-ink-3" />
                <span className="sr-only">{tx("Search shops", "दुकानें खोजें")}</span>
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx("Search by shop or owner", "दुकान या मालिक का नाम")} className="h-full w-full bg-transparent text-[15px] outline-none placeholder:text-ink-3" />
              </label>
              <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                {shops.loading && Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[72px]" />)}
                {filtered.map((s, i) => {
                  const ShopIcon = shopIcon(s.category);
                  return (
                  <motion.li key={s.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: Math.min(i * 0.025, 0.4) }}>
                    <button
                      onClick={() => setShop(s.id)}
                      className={cn(
                        "press flex w-full items-center gap-3 rounded-[18px] bg-surface p-3.5 text-left",
                        shop === s.id ? "shadow-[inset_0_0_0_2px_var(--brand),var(--shadow-card)]" : "shadow-[inset_0_0_0_1px_var(--line)] hover:shadow-[inset_0_0_0_1px_var(--line),var(--shadow-card)]",
                      )}
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-surface-2 text-brand-ink">
                        <ShopIcon className="size-[18px]" strokeWidth={1.75} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14.5px] font-medium tracking-[-0.01em] text-ink">{stripEmoji(s.name)}</span>
                        <span className="flex items-center gap-1 truncate text-[12.5px] text-ink-3">
                          <MapPin className="size-3" /> {stripEmoji(s.owner_name)} · {s.category}
                        </span>
                      </span>
                      {shop === s.id && <Check className="size-4 text-brand-ink" strokeWidth={3} />}
                    </button>
                  </motion.li>
                  );
                })}
              </ul>
              {shops.data && filtered.length === 0 && <p className="mt-6 text-center text-[14px] text-ink-3">{tx("No shops match", "कोई दुकान नहीं मिली:")} “{q}”.</p>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div className="glass fixed inset-x-0 bottom-0 shadow-[inset_0_1px_0_var(--line)]">
        <div className="mx-auto flex max-w-3xl items-center justify-end gap-3 px-5 py-4">
          <Button size="lg" onClick={finish} loading={saving} disabled={!role || (role === "merchant" && !shop)} className="min-w-40">
            {tx("Continue", "आगे बढ़ें")}
          </Button>
        </div>
      </div>
    </main>
  );
}
