"use client";

import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Cpu, LogOut, Moon, Sprout, Sun } from "lucide-react";
import { RoleGate } from "@/components/RoleGate";
import { LangToggle } from "@/components/ui/LangToggle";
import { Logo } from "@/components/ui/Logo";
import { useLang } from "@/lib/i18n";
import { stripEmoji } from "@/lib/icons";
import { Skeleton } from "@/components/ui/primitives";
import { TelegramAlertCard } from "@/components/ui/TelegramAlertCard";
import { Toaster } from "@/components/ui/Toaster";
import { api } from "@/lib/api";
import { signOut } from "@/lib/auth";
import { useDemoNow } from "@/lib/clock";
import { mocksEnabled } from "@/lib/config";
import { cn, fmtDemoTime } from "@/lib/format";
import { useQuery } from "@/lib/query";
import type { Health } from "@/lib/types";
import { useLiveMode } from "@/components/ui/SimulationBadge";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toaster";
import { errorMessage } from "@/lib/api";
import { liveApi } from "@/lib/live";
import { invalidate } from "@/lib/query";
import { DemoDirector } from "./DemoDirector";
import { GmvChart } from "./GmvChart";
import { HexMap } from "./HexMap";
import { KpiTiles } from "./KpiTiles";
import { PoolsTable } from "./PoolsTable";
import { OpsDeliveryProofs } from "@/components/delivery/OpsDeliveryProofs";
import { TxFeed } from "./TxFeed";
import { LiveCalls, type CallFocus } from "./LiveCalls";
import { PhoneLinePill } from "./PhoneLinePill";
import { PlaceCallModal, type PlaceCallPrefill } from "./PlaceCallModal";
import { ReportIssueModal } from "@/components/calls/ReportIssueModal";
import type { Pool } from "@/lib/types";

const THEME_KEY = "mohalla.ops.theme";

function useOpsTheme() {
  const [dark, setDark] = useState(true);
  useEffect(() => {
    try {
      const v = window.localStorage.getItem(THEME_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read persisted preference after hydration
      if (v === "light") setDark(false);
    } catch {
      /* ignore */
    }
  }, []);
  const toggle = () =>
    setDark((d) => {
      try {
        window.localStorage.setItem(THEME_KEY, d ? "light" : "dark");
      } catch {
        /* ignore */
      }
      return !d;
    });
  return { dark, toggle };
}

function ChainPill({ health }: { health: Health | undefined }) {
  const [mocks, setMocks] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage flag is client-only
    setMocks(mocksEnabled());
  }, []);
  const { tx } = useLang();
  if (!health) return <Skeleton className="h-8 w-28 rounded-full" />;
  const label =
    health.chain_mode === "sepolia" ? "Sepolia" : health.chain_mode === "local" ? tx("Local chain", "लोकल chain") : tx("Chain off", "Chain बंद");
  return (
    <span className="inline-flex h-8 shrink-0 items-center gap-2 rounded-full bg-surface-2 px-3 text-[12.5px] font-medium text-ink-2 hairline">
      <span className={cn("size-1.5 rounded-full", health.chain_mode === "off" ? "bg-ink-3" : "bg-ok")} />
      {label}
      {mocks && <span className="rounded-full bg-warn-soft px-1.5 py-px text-[11px] font-medium text-warn">Mock</span>}
    </span>
  );
}

function Header({ dark, toggle }: { dark: boolean; toggle: () => void }) {
  const router = useRouter();
  const now = useDemoNow();
  const health = useQuery<Health>("health", api.health, { staleMs: 60000 });
  const { tx } = useLang();
  const isLive = health.data && !health.data.demo_mode;
  return (
    <header className="glass-bar sticky top-0 z-[60]">
      <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-4 px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Logo size={28} />
          <span className="h-5 w-px bg-line-strong" aria-hidden />
          <span className="rounded-full bg-brand-soft px-2.5 py-1 text-[11.5px] font-semibold tracking-wide text-brand-ink">{tx("OPS", "ऑप्स")}</span>
          <span className="hidden truncate text-[13px] text-ink-3 xl:inline">
            {isLive ? tx("Live · real shops only", "Live · सिर्फ़ असली दुकानें") : tx("Built for Paytm merchants · Marol cluster", "Paytm merchants के लिए · Marol cluster")}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden h-8 items-center gap-2 rounded-full bg-surface-2 pl-3 pr-3.5 hairline lg:flex" aria-live="off">
            <span className="relative flex size-1.5">
              <span className="absolute inset-0 animate-ping rounded-full bg-ok opacity-50 [animation-duration:2s]" />
              <span className="relative size-1.5 rounded-full bg-ok" />
            </span>
            <span className="text-[12px] font-medium text-ink-3">{isLive ? tx("India time", "भारत समय") : tx("Demo time", "डेमो समय")}</span>
            <span className="text-[13px] font-medium text-ink tabular">{now ? fmtDemoTime(new Date(now).toISOString()) : "—"}</span>
          </div>
          <PhoneLinePill />
          <ChainPill health={health.data} />
          <LangToggle />
          <button
            onClick={toggle}
            aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
            className="press grid size-9 place-items-center rounded-full text-ink-2 hover:bg-surface-2 hover:text-ink"
          >
            {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
          <button
            onClick={async () => {
              await signOut("ops");
              router.push("/login");
            }}
            aria-label="Sign out"
            className="press grid size-9 place-items-center rounded-full text-ink-2 hover:bg-surface-2 hover:text-ink"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </header>
  );
}

function Console({ dark }: { dark: boolean }) {
  const now = useDemoNow();
  const live = useLiveMode();
  const kpis = useQuery("ops:kpis", api.opsKpis, { interval: 3000 });
  const pools = useQuery("ops:pools", api.opsPools, { interval: 3000 });
  const txs = useQuery("ops:txs", api.opsTxs, { interval: 3000 });
  const hexes = useQuery("ops:hexes", api.opsHexes, { interval: 15000 });
  const [focus, setFocus] = useState<CallFocus | null>(null);
  const [place, setPlace] = useState<PlaceCallPrefill | null>(null);
  const [issuePool, setIssuePool] = useState<Pool | null>(null);
  const toCalls = () => document.getElementById("live-calls")?.scrollIntoView({ behavior: "smooth", block: "start" });
  const { tx } = useLang();

  return (
    <main className="pb-32">
      <section className="mx-auto max-w-[1600px] px-6 pt-10">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 380, damping: 34 }}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="eyebrow">{tx("Paytm operations", "Paytm ऑपरेशंस")}</p>
              <h1 className="mt-1 text-[32px] font-semibold leading-[1.1] tracking-[-0.035em] text-ink">
                {tx("Neighbourhood command centre", "मोहल्ला कमांड सेंटर")}
              </h1>
              <p className="mt-1.5 max-w-2xl text-[14.5px] text-ink-2">
                {live
                  ? tx("Real sign-ups, real pools, real escrow. Nothing on this screen is simulated.", "असली sign-ups, असली pools, असली escrow। इस स्क्रीन पर कुछ भी simulated नहीं है।")
                  : tx("Pooled demand, escrowed money and credit, live across Marol, Andheri East.", "Pooled demand, escrow में पैसा और credit, Marol, Andheri East में live।")}
              </p>
            </div>
            {live && <RunEngineButton />}
          </div>
        </motion.div>
        {live && kpis.data && kpis.data.merchants === 0 && kpis.data.active_pools === 0 && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-6 flex items-start gap-4 rounded-[22px] border border-dashed border-line-strong bg-surface/60 p-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-ink">
              <Sprout className="size-[18px]" />
            </span>
            <div>
              <p className="text-[15px] font-semibold tracking-[-0.01em] text-ink">{tx("Waiting for the first real shops", "पहली असली दुकानों का इंतज़ार")}</p>
              <p className="mt-0.5 max-w-2xl text-[13.5px] leading-relaxed text-ink-2">
                {tx(
                  "Live mode shows only real sign-ups. Shops and distributors appear here as they onboard; pools appear when a distributor starts one or the pool engine finds a match.",
                  "Live mode में सिर्फ़ असली sign-ups दिखते हैं। दुकानें और distributors जुड़ते ही यहाँ दिखेंगे; pool तब बनेगा जब distributor शुरू करे या pool engine को match मिले।",
                )}
              </p>
            </div>
          </motion.div>
        )}
        <div className="mt-8">
          <KpiTiles kpis={kpis.data} />
        </div>
      </section>

      <section className="mx-auto mt-6 max-w-[1600px] px-6">
        <TelegramAlertCard />
      </section>

      <section className="mx-auto mt-6 max-w-[1600px] px-6">
        <LiveCalls focus={focus} setFocus={setFocus} onPlace={() => setPlace({})} />
      </section>

      <section className="mx-auto mt-8 max-w-[1600px] px-6" aria-label="Map">
        <div className="h-[58vh] min-h-[420px] overflow-hidden rounded-[22px] shadow-[inset_0_0_0_1px_var(--line),var(--shadow-card)]">
          <HexMap hexes={hexes.data} pools={pools.data} dark={dark} />
        </div>
      </section>

      <section className="mx-auto mt-8 grid max-w-[1600px] gap-4 px-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <GmvChart kpis={kpis.data} />
        </div>
        <TxFeed txs={txs.data} now={now} />
      </section>

      <section className="mx-auto mt-4 max-w-[1600px] px-6">
        <PoolsTable
          pools={pools.data}
          now={now}
          onCall={(p) => setPlace({ purpose: "pool_closing", context: { pool_id: p.id, sku: p.sku.name }, label: tx(`${p.sku.name} pool closes soon. Call a shop to invite them.`, `${p.sku.name} pool जल्द बंद होगा। किसी दुकान को बुलाने के लिए call करें।`) })}
          onIssue={setIssuePool}
        />
      </section>

      <section className="mx-auto mt-4 max-w-[1600px] px-6">
        <OpsDeliveryProofs />
      </section>

      <footer className="mx-auto mt-10 max-w-[1600px] border-t border-line px-6 pt-5 text-[12px] text-ink-3">
        {tx("Data", "डेटा")}: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline-offset-2 hover:text-ink-2 hover:underline">OpenStreetMap contributors</a> · Weather by <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="underline-offset-2 hover:text-ink-2 hover:underline">Open-Meteo.com</a> · Map tiles © OpenStreetMap
      </footer>

      {live === false && <DemoDirector pools={pools.data} onCallsStarted={toCalls} />}
      <PlaceCallModal
        prefill={place}
        onClose={() => setPlace(null)}
        onPlaced={(c) => {
          setFocus({ id: c.id, at: Date.now() });
          toCalls();
        }}
      />
      <ReportIssueModal pool={issuePool} onClose={() => setIssuePool(null)} />
    </main>
  );
}

function RunEngineButton() {
  const [busy, setBusy] = useState(false);
  const { tx } = useLang();
  return (
    <Button
      variant="outline"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const r = await liveApi.runPoolEngine();
          const n = r.created.length;
          toast(n ? tx(`Pool engine opened ${n} ${n === 1 ? "pool" : "pools"}`, `Pool engine ने ${n} pool खोले`) : tx("No new pools right now", "अभी कोई नया pool नहीं"), {
            body: n
              ? r.created.map((p) => stripEmoji(p.sku.name)).join(" · ")
              : tx("Needs enough real shops inside a distributor's coverage with an active scheme.", "Distributor के इलाके में active scheme के साथ काफ़ी असली दुकानें चाहिए।"),
            tone: n ? "join" : "info",
          });
          void invalidate("ops:");
        } catch (e) {
          toast(tx("Pool engine failed", "Pool engine नहीं चला"), { body: errorMessage(e), tone: "error" });
        } finally {
          setBusy(false);
        }
      }}
    >
      {!busy && <Cpu className="size-4" />} {tx("Run pool engine", "Pool engine चलाएँ")}
    </Button>
  );
}

function ConsoleSkeleton() {
  return (
    <div className="mx-auto max-w-[1600px] px-6 pt-10">
      <Skeleton className="h-4 w-32 rounded-full" />
      <Skeleton className="mt-2 h-9 w-96" />
      <Skeleton className="mt-2 h-4 w-[28rem] max-w-full" />
      <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-[132px] rounded-[22px]" />
        ))}
      </div>
      <Skeleton className="mt-8 h-[58vh] rounded-[22px]" />
    </div>
  );
}

export function OpsConsole() {
  const { dark, toggle } = useOpsTheme();
  return (
    <div className={cn(dark && "dark")}>
      <div className="relative isolate min-h-dvh bg-bg text-ink">
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
          <img
            src={dark ? "/art/paytm-network-bg.webp" : "/art/merchant-city-bg.webp"}
            alt=""
            role="presentation"
            className={cn("h-full w-full object-cover", dark ? "opacity-30" : "object-right opacity-80")}
          />
          <div
            className={cn(
              "absolute inset-0",
              dark
                ? "bg-[linear-gradient(180deg,rgba(2,6,18,0.62)_0%,rgba(2,6,18,0.9)_42%,var(--bg)_75%)]"
                : "bg-[linear-gradient(90deg,rgba(245,246,248,0.62)_0%,rgba(245,246,248,0.4)_58%,rgba(245,246,248,0.18)_100%)]",
            )}
          />
        </div>
        <Header dark={dark} toggle={toggle} />
        <RoleGate role="ops" fallback={<ConsoleSkeleton />}>
          <Console dark={dark} />
        </RoleGate>
        <Toaster />
      </div>
    </div>
  );
}
