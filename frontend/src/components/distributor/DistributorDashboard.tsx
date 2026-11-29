"use client";

import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, ArrowRight, Boxes, CalendarClock, CheckCircle2, ChevronDown, IndianRupee, LogOut, PackageOpen, QrCode, Timer, Truck, type LucideIcon } from "lucide-react";
import { RoleGate, useMe } from "@/components/RoleGate";
import { Button } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { LangToggle } from "@/components/ui/LangToggle";
import { Badge, NumberTicker, Skeleton } from "@/components/ui/primitives";
import { TelegramAlertCard } from "@/components/ui/TelegramAlertCard";
import { spring } from "@/components/ui/motion";
import { Toaster } from "@/components/ui/Toaster";
import { api } from "@/lib/api";
import { signOut } from "@/lib/auth";
import { cn, fmtDemoTime, inr, inrCompact, pct } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import { ProductGlyph, stripEmoji } from "@/lib/icons";
import { useQuery } from "@/lib/query";
import type { Call, DistributorOrder, DistributorSummary, Issue, Pool } from "@/lib/types";
import { OutcomeChip } from "@/components/calls/bits";
import { CallDetailModal } from "@/components/calls/IssueCalls";
import { ReportIssueModal } from "@/components/calls/ReportIssueModal";
import { IssueCard } from "./Issues";
import { QrModal, type QrTarget } from "./QrModal";
import { VoucherRowAction } from "@/components/delivery/VoucherRowAction";
import { SupplyAlertStrip, SupplyRiskChip, SupplyRiskNote } from "./SupplyWatch";

const DEMO_SHOP = /^Ramesh General Store$/i;

export function Header() {
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const { tx } = useLang();
  const tabs = [
    { href: "/d", label: tx("Orders", "ऑर्डर") },
    { href: "/d/schemes", label: tx("Schemes & pools", "स्कीम और पूल") },
    { href: "/d/supply", label: tx("Supply watch", "सप्लाई वॉच") },
  ];
  return (
    <header className="glass-bar sticky top-0 z-[60]">
      <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Logo size={28} paytmPrefix />
          <span className="hidden h-5 w-px bg-line-strong md:block" />
          <span className="hidden min-w-0 truncate text-[14px] font-medium tracking-[-0.01em] text-ink-2 md:inline">
            {me?.distributor?.name ?? me?.profile.display_name}
          </span>
          <Badge tone="brand" className="hidden md:inline-flex">{tx("Distributor", "डिस्ट्रीब्यूटर")}</Badge>
        </div>
        <nav
          className="relative flex items-center rounded-full bg-surface-2 p-[3px] text-[13px] font-medium shadow-[inset_0_0_0_1px_var(--line)]"
          aria-label={tx("Distributor sections", "डिस्ट्रीब्यूटर सेक्शन")}
        >
          {tabs.map((t) => {
            const on = t.href === "/d" ? pathname === "/d" : pathname.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "relative z-10 whitespace-nowrap rounded-full px-3.5 py-1.5 tracking-[-0.01em] transition-colors duration-200",
                  on ? "text-ink" : "text-ink-3 hover:text-ink-2",
                )}
              >
                {on && (
                  <motion.span
                    layoutId="d-tab"
                    className="absolute inset-0 -z-10 rounded-full bg-surface shadow-[0_0.5px_1px_hsl(var(--shadow-color)/0.12),0_2px_8px_-2px_hsl(var(--shadow-color)/0.12)] dark:bg-surface-3"
                    transition={{ type: "spring", stiffness: 520, damping: 40 }}
                  />
                )}
                {t.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2">
          <LangToggle />
          <Button
            variant="ghost"
            size="sm"
            aria-label={tx("Sign out", "साइन आउट")}
            onClick={async () => {
              await signOut("distributor");
              router.push("/login");
            }}
          >
            <LogOut className="size-3.5" /> <span className="hidden lg:inline">{tx("Sign out", "साइन आउट")}</span>
          </Button>
        </div>
      </div>
    </header>
  );
}

type Tile = { key: keyof DistributorSummary; label: [string, string]; icon: LucideIcon; fmt: (n: number) => string; sub: [string, string] };
const TILES: Tile[] = [
  { key: "funded_pools", label: ["Funded orders", "फंडेड ऑर्डर"], icon: Boxes, fmt: (n) => Math.round(n).toString(), sub: ["Money already in escrow", "पैसा पहले से escrow में"] },
  { key: "cases_to_deliver", label: ["Cases to deliver", "डिलीवर करने वाले केस"], icon: Truck, fmt: (n) => Math.round(n).toLocaleString("en-IN"), sub: ["Across all shops", "सभी दुकानों में"] },
  { key: "received_paise", label: ["Received", "मिला"], icon: CheckCircle2, fmt: (n) => inrCompact(n), sub: ["Released on delivery scan", "डिलीवरी स्कैन पर जारी"] },
  { key: "pending_paise", label: ["In escrow", "Escrow में"], icon: IndianRupee, fmt: (n) => inrCompact(n), sub: ["Guaranteed on delivery", "डिलीवरी पर पक्का"] },
  { key: "on_time_rate", label: ["On-time rate", "समय पर दर"], icon: Timer, fmt: (n) => `${Math.round(n * 100)}%`, sub: ["Feeds your supplier score", "आपके सप्लायर स्कोर में जुड़ता है"] },
];

function Summary({ s }: { s: DistributorSummary | undefined }) {
  const { tx } = useLang();
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
      {TILES.map((t, i) => {
        const Icon = t.icon;
        return s ? (
          <motion.div
            key={t.key}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...spring, delay: i * 0.04 }}
            className={cn("surface-card lift p-5", i === 4 && "col-span-2 md:col-span-1")}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="eyebrow">{tx(t.label[0], t.label[1])}</p>
              <span className="grid size-7 place-items-center rounded-full bg-surface-2 text-ink-2">
                <Icon className="size-3.5" aria-hidden />
              </span>
            </div>
            <NumberTicker value={s[t.key]} format={t.fmt} className="mt-4 block text-[30px] font-semibold leading-none tracking-[-0.035em] text-ink" />
            <p className="mt-2.5 text-[12px] leading-snug text-ink-3">{tx(t.sub[0], t.sub[1])}</p>
          </motion.div>
        ) : (
          <Skeleton key={t.key} className={cn("h-[128px] rounded-[22px]", i === 4 && "col-span-2 md:col-span-1")} />
        );
      })}
    </div>
  );
}

const DSTATUS = {
  pending: { tone: "warn" as const, en: "To deliver", hi: "डिलीवर करना है" },
  delivered: { tone: "ok" as const, en: "Delivered", hi: "डिलीवर हुआ" },
  refunded: { tone: "neutral" as const, en: "Refunded", hi: "रिफंड हुआ" },
};

function OrderCard({ o, i, onQr, issues, onIssue, onOpenCall }: { o: DistributorOrder; i: number; onQr: (t: QrTarget) => void; issues: Issue[]; onIssue: (p: Pool) => void; onOpenCall: (c: Call) => void }) {
  const { tx } = useLang();
  const latest = issues[0];
  const [open, setOpen] = useState(o.pool.status === "funded");
  const pending = o.deliveries.filter((d) => d.status === "pending");
  const done = o.deliveries.length - pending.length;
  const total = o.deliveries.reduce((a, d) => a + d.amount_paise, 0);
  // Pending first; the demo shop (Ramesh) is pinned to the top so it's instant to find on stage.
  const rank = (d: (typeof o.deliveries)[number]) => (d.status === "pending" ? 0 : 2) + (DEMO_SHOP.test(d.merchant.name) ? 0 : 1);
  const rows = [...o.deliveries].sort((a, b) =>
    rank(a) !== rank(b) ? rank(a) - rank(b) : a.merchant.name.localeCompare(b.merchant.name),
  );
  const frac = o.deliveries.length ? done / o.deliveries.length : 0;
  const funded = o.pool.status === "funded";
  const skuName = stripEmoji(o.pool.sku.name);
  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring, delay: i * 0.05 }}
      className="surface-card overflow-hidden"
    >
      <div className="relative">
        <button
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className={cn("flex w-full items-center gap-4 p-5 text-left transition-colors duration-200 hover:bg-surface-2/40", funded && "md:pr-[200px]")}
        >
          <ProductGlyph category={o.pool.sku.category} className="size-12 rounded-[14px]" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[16.5px] font-semibold tracking-[-0.02em] text-ink">{skuName}</h3>
              <Badge tone={funded ? "ok" : "neutral"} dot={funded}>
                {funded ? tx("Funded, ready to ship", "फंडेड, भेजने के लिए तैयार") : tx("Settled", "पूरा हुआ")}
              </Badge>
              {funded && <SupplyRiskChip risk={o.pool.supply_risk} />}
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-ink-2">
              <span className="tabular">
                {o.pool.target_cases} {tx("cases", "केस")} × {inr(o.pool.case_price_paise)}
              </span>
              <span className="text-ink-3/60">·</span>
              <span className="tabular">
                {pct(o.pool.disc_bps)} {tx("slab", "स्लैब")}
              </span>
              <span className="text-ink-3/60">·</span>
              <span className="inline-flex items-center gap-1">
                <CalendarClock className="size-3.5 text-ink-3" /> {tx("Deliver by", "डिलीवरी")} {fmtDemoTime(o.pool.delivery_deadline)}
              </span>
            </p>
          </div>
          <div className="hidden w-44 shrink-0 sm:block">
            <div className="flex justify-between text-[12.5px]">
              <span className="tabular text-ink-3">
                {done}/{o.deliveries.length} {tx("shops", "दुकानें")}
              </span>
              <span className="tabular font-medium text-ink">{inr(total)}</span>
            </div>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-3">
              <motion.div className="h-full rounded-full bg-ok" initial={false} animate={{ width: `${frac * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 24 }} />
            </div>
          </div>
          <ChevronDown className={cn("size-[18px] shrink-0 text-ink-3 transition-transform duration-300", open && "rotate-180")} />
        </button>
        {funded && (
          <div className="px-5 pb-4 md:absolute md:right-14 md:top-1/2 md:-translate-y-1/2 md:p-0">
            <Button size="sm" variant="outline" onClick={() => onIssue(o.pool)} aria-label={`${tx("Report an issue with", "समस्या बताएं:")} ${skuName}`}>
              <AlertTriangle className="size-3.5 text-warn" /> {tx("Report an issue", "समस्या बताएं")}
            </Button>
          </div>
        )}
      </div>
      {o.pool.status === "funded" && <SupplyRiskNote risk={o.pool.supply_risk} />}

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            {latest && (
              <div className="border-t border-line px-5 py-3">
                <IssueCard issue={latest} i={0} onOpenCall={onOpenCall} defaultOpen embedded />
              </div>
            )}
            <ul className="border-t border-line">
              {rows.map((d) => {
                const st = DSTATUS[d.status];
                const answer = latest?.responses?.[d.merchant.id];
                return (
                  <motion.li
                    layout
                    key={d.merchant.id}
                    className="flex items-center gap-3.5 border-b border-line px-5 py-3 transition-colors last:border-b-0 hover:bg-surface-2/30"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-2 text-[13px] font-semibold text-ink-2">
                      {d.merchant.name.charAt(0)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-medium tracking-[-0.01em] text-ink">{d.merchant.name}</p>
                      <p className="tabular text-[12.5px] text-ink-3">
                        {d.cases} {d.cases === 1 ? tx("case", "केस") : tx("cases", "केस")} · {inr(d.amount_paise)}
                      </p>
                    </div>
                    {answer && <OutcomeChip choice={answer.choice} />}
                    <Badge tone={st.tone}>{tx(st.en, st.hi)}</Badge>
                    <div className="flex min-w-[120px] items-center justify-end gap-1.5 text-right">
                      {/* stays mounted when the row flips to delivered, so an open voucher modal shows the shop's decision live */}
                      {funded && <VoucherRowAction pool={o.pool} delivery={d} settled={d.status !== "pending"} />}
                      {d.status === "pending" && funded ? (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-8"
                          title={tx("Quick QR (legacy)", "क्विक QR (पुराना)")}
                          aria-label={`${tx("Quick QR for", "क्विक QR:")} ${d.merchant.name}`}
                          onClick={() => onQr({ pool: o.pool, delivery: d })}
                        >
                          <QrCode className="size-3.5" />
                        </Button>
                      ) : d.status === "delivered" ? (
                        <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-ok">
                          <CheckCircle2 className="size-3.5" /> {tx("Paid", "भुगतान हुआ")}
                        </span>
                      ) : null}
                    </div>
                  </motion.li>
                );
              })}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.article>
  );
}

function SectionHead({ id, title, aside }: { id: string; title: string; aside?: React.ReactNode }) {
  return (
    <div className="mb-3.5 flex flex-wrap items-end justify-between gap-x-4 gap-y-1 px-1">
      <h2 id={id} className="text-[17px] font-semibold tracking-[-0.02em] text-ink">
        {title}
      </h2>
      {aside && <span className="text-[12.5px] text-ink-3">{aside}</span>}
    </div>
  );
}

function Dashboard() {
  const { tx } = useLang();
  const summary = useQuery("d:summary", api.dSummary, { interval: 3000 });
  const orders = useQuery("d:orders", api.dOrders, { interval: 3000 });
  const issues = useQuery("d:issues", api.issues, { interval: 4000 });
  const [target, setTarget] = useState<QrTarget | null>(null);
  const [issuePool, setIssuePool] = useState<Pool | null>(null);
  const [openCall, setOpenCall] = useState<Call | null>(null);
  const issuesFor = (poolId: string) => (issues.data ?? []).filter((x) => x.pool_id === poolId);
  const cardProps = { issues: [] as Issue[], onIssue: setIssuePool, onOpenCall: setOpenCall };

  const funded = orders.data?.filter((o) => o.pool.status === "funded") ?? [];
  const settled = orders.data?.filter((o) => o.pool.status !== "funded") ?? [];

  return (
    <main className="mx-auto max-w-[1240px] px-4 pb-24 pt-8 sm:px-6">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={spring}
        className="relative isolate overflow-hidden rounded-[28px] border border-[#00BAF2]/25 bg-[#040B1A] px-6 py-7 text-white shadow-[0_24px_60px_-24px_rgba(0,22,60,0.55)] sm:px-8"
      >
        <img
          src="/art/distributor-bg.webp"
          alt=""
          role="presentation"
          className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover object-bottom opacity-75"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] bg-[linear-gradient(90deg,rgba(4,11,26,0.94)_0%,rgba(4,11,26,0.78)_52%,rgba(4,11,26,0.3)_100%)]"
        />
        <div aria-hidden="true" className="bg-grain pointer-events-none absolute inset-0 z-[2] opacity-25" />
        <div className="relative z-10 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7CE0FF]">
              {tx("Dispatch & Escrow Release", "डिस्पैच और एस्क्रो रिलीज़")}
            </p>
            <h1 className="font-display mt-1.5 text-[28px] font-bold tracking-[-0.03em] text-white sm:text-[32px]">
              {tx("Orders and deliveries", "ऑर्डर और डिलीवरी")}
            </h1>
            <p className="mt-1.5 max-w-2xl text-[14.5px] text-[#B8C7E0]">
              {tx(
                "Every order below is already paid into escrow. Show each shop its QR at handover. The scan releases that shop's payment to you instantly.",
                "नीचे हर ऑर्डर का पैसा पहले से escrow में है। सामान देते समय हर दुकान को उसका QR दिखाएं। स्कैन होते ही उस दुकान का पैसा तुरंत आपको मिल जाता है।",
              )}
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-[#00E589]/35 bg-[#00E589]/12 px-3.5 py-1.5 font-mono text-[11.5px] font-semibold text-[#00E589] backdrop-blur-md">
            <span className="size-1.5 animate-pulse rounded-full bg-[#00E589]" />
            {funded.length} {tx("READY TO SHIP", "भेजने के लिए तैयार")}
          </span>
        </div>
      </motion.div>

      <div className="mt-8">
        <Summary s={summary.data} />
      </div>

      <div className="mt-4 space-y-4">
        <SupplyAlertStrip />
        <TelegramAlertCard />
      </div>

      <section className="mt-12" aria-labelledby="funded-h">
        <SectionHead
          id="funded-h"
          title={tx("Ready to deliver", "डिलीवरी के लिए तैयार")}
          aside={orders.data ? <span className="tabular">{funded.length} {tx("funded", "फंडेड")}</span> : undefined}
        />
        {!orders.data ? (
          <div className="space-y-3">
            <Skeleton className="h-[92px] rounded-[22px]" />
            <Skeleton className="h-[92px] rounded-[22px]" />
          </div>
        ) : funded.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={spring}
            className="flex flex-col items-center rounded-[22px] border border-dashed border-line-strong bg-surface/60 px-6 py-16 text-center"
          >
            <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-ink-2">
              <PackageOpen className="size-5" />
            </span>
            <p className="mt-4 text-[16px] font-semibold tracking-[-0.015em] text-ink">{tx("No funded orders yet", "अभी कोई फंडेड ऑर्डर नहीं")}</p>
            <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-ink-2">
              {tx(
                "Orders appear here when a pool is funded. The money is locked in escrow before you ship a single case.",
                "पूल फंड होते ही ऑर्डर यहां दिखेंगे। एक भी केस भेजने से पहले पैसा escrow में लॉक हो जाता है।",
              )}
            </p>
            {settled.length === 0 && (
              <Link
                href="/d/schemes"
                className="press mt-6 inline-flex h-10 items-center gap-2 rounded-full bg-navy px-5 text-[14px] font-medium tracking-[-0.01em] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_6px_16px_-8px_rgba(0,46,110,0.55)] hover:bg-navy-2 dark:bg-brand dark:text-[#00142e]"
              >
                {tx("Create a scheme and start a pool", "स्कीम बनाएं और पूल शुरू करें")} <ArrowRight className="size-4" />
              </Link>
            )}
            <p className="mt-5 inline-flex items-center gap-2 text-[12.5px] text-ink-3">
              <span className="relative flex size-1.5">
                <span className="absolute inset-0 animate-ping rounded-full bg-ok opacity-40 [animation-duration:2s]" />
                <span className="relative size-1.5 rounded-full bg-ok" />
              </span>
              {tx("Checking every few seconds", "हर कुछ सेकंड में जांच रहे हैं")}
            </p>
          </motion.div>
        ) : (
          <div className="space-y-3">
            {funded.map((o, i) => (
              <OrderCard key={o.pool.id} o={o} i={i} onQr={setTarget} {...cardProps} issues={issuesFor(o.pool.id)} />
            ))}
          </div>
        )}
      </section>

      {settled.length > 0 && (
        <section className="mt-12" aria-labelledby="settled-h">
          <SectionHead id="settled-h" title={tx("Completed", "पूरे हुए")} aside={<span className="tabular">{settled.length}</span>} />
          <div className="space-y-3">
            {settled.map((o, i) => (
              <OrderCard key={o.pool.id} o={o} i={i} onQr={setTarget} {...cardProps} issues={issuesFor(o.pool.id)} />
            ))}
          </div>
        </section>
      )}

      {!!issues.data?.length && (
        <section className="mt-12" aria-labelledby="issues-h">
          <SectionHead
            id="issues-h"
            title={tx("Issues and shop answers", "समस्याएं और दुकानों के जवाब")}
            aside={tx("Mohalla Saathi (AI) calls each shop and records its answer", "Mohalla Saathi (AI) हर दुकान को कॉल करके जवाब दर्ज करता है")}
          />
          <div className="space-y-3">
            {issues.data.map((x, i) => (
              <IssueCard key={x.id} issue={x} i={i} onOpenCall={setOpenCall} />
            ))}
          </div>
        </section>
      )}

      <ReportIssueModal pool={issuePool} onClose={() => setIssuePool(null)} />
      <CallDetailModal call={openCall} onClose={() => setOpenCall(null)} />
      <QrModal target={target} orders={orders.data} onClose={() => setTarget(null)} />
    </main>
  );
}

export function DashSkeleton() {
  return (
    <div className="mx-auto max-w-[1240px] px-4 pt-12 sm:px-6">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="mt-2 h-10 w-80 max-w-full" />
      <Skeleton className="mt-3 h-4 w-[480px] max-w-full" />
      <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-[128px] rounded-[22px]" />
        ))}
      </div>
      <Skeleton className="mt-12 h-[92px] rounded-[22px]" />
    </div>
  );
}

export function DistributorShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate min-h-dvh bg-bg">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <img
          src="/art/merchant-city-bg.webp"
          alt=""
          role="presentation"
          className="pointer-events-none h-full w-full object-cover object-right opacity-85 dark:opacity-15"
        />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(245,246,248,0.62)_0%,rgba(245,246,248,0.42)_58%,rgba(245,246,248,0.18)_100%)] dark:bg-[linear-gradient(180deg,rgba(2,6,18,0.88)_0%,var(--bg)_65%)]" />
      </div>
      <RoleGate role="distributor" fallback={<DashSkeleton />}>
        <Header />
        {children}
      </RoleGate>
      <Toaster />
    </div>
  );
}

export function DistributorDashboard() {
  return (
    <DistributorShell>
      <Dashboard />
    </DistributorShell>
  );
}
