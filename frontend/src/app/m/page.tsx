"use client";

import Link from "next/link";
import { useState } from "react";
import { motion } from "motion/react";
import { ArrowRight, ChevronRight, Clock, Layers, Mic, Phone, PiggyBank, Receipt, ShieldCheck, Users, Wallet, type LucideIcon } from "lucide-react";
import { api } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { useLang } from "@/lib/i18n";
import { useDemoNow } from "@/lib/clock";
import { cn, inr, mmss, pct } from "@/lib/format";
import { NumberTicker, Skeleton } from "@/components/ui/primitives";
import { SoundboxCard } from "@/components/merchant/SoundboxCard";
import { ForecastCard, ForecastSheet } from "@/components/merchant/Forecast";
import { MiniProgress, TrustRing } from "@/components/merchant/bits";
import { LangToggle, SignOutButton } from "@/components/merchant/MHeader";
import { CallMeRow, LiveCallCard } from "@/components/merchant/calls";
import { EmptyPools } from "@/components/merchant/EmptyPools";
import { FlashDealCard } from "@/components/merchant/FlashDealCard";
import { TelegramAlertCard } from "@/components/ui/TelegramAlertCard";
import { RealDataRow, TopupButton } from "@/components/data/HomeBits";
import { useMe } from "@/components/RoleGate";
import { useMerchantLayout } from "@/lib/merchant-view";
import type { HomeResponse, Pool, TrustResponse } from "@/lib/types";

const rise = {
  hidden: { opacity: 0, y: 16 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { delay: i * 0.06, duration: 0.55, ease: [0.16, 1, 0.3, 1] as const } }),
};

export default function MerchantHome() {
  const { lang, t } = useLang();
  const home = useQuery<HomeResponse>("m:home", api.home, { interval: 5000 });
  const [fc, setFc] = useState<string | null>(null);
  const now = useDemoNow();
  const h = home.data;

  const hour = now ? Number(new Date(now).toLocaleString("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" })) : 9;
  const greet = hour < 12 ? t("greeting_morning") : hour < 17 ? t("greeting_afternoon") : t("greeting_evening");
  const first = h?.merchant.owner_name.split(" ")[0] ?? "";
  const layout = useMerchantLayout();

  if (layout === "desktop") {
    return (
      <>
        <DesktopHome h={h} now={now} title={`${greet}, ${first} ${t("ji")}`} onForecast={setFc} />
        <ForecastSheet category={fc} onClose={() => setFc(null)} />
      </>
    );
  }

  return (
    <div className="px-4">
      <header className="flex items-start justify-between px-1 pb-4 pt-4">
        <div className="min-w-0">
          <p className="truncate text-[13px] text-ink-3">{h?.merchant.name ?? " "}</p>
          <h1 className="mt-0.5 text-[26px] font-semibold leading-tight tracking-[-0.03em] text-ink">
            {greet}, {first} {t("ji")}
          </h1>
        </div>
        <div className="flex items-center gap-2 pt-1">
          <Link href="/m/calls" aria-label={lang === "hi" ? "फ़ोन और कॉल" : "Phone & calls"} className="grid size-8 place-items-center rounded-full bg-surface-2 text-ink-3 transition hover:text-ink">
            <Phone className="size-4" />
          </Link>
          <LangToggle />
          <SignOutButton />
        </div>
      </header>

      {!h ? (
        <div className="space-y-4">
          <Skeleton className="h-[240px] rounded-[30px]" />
          <div className="grid grid-cols-3 gap-2.5">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
          <Skeleton className="h-44 rounded-[26px]" />
        </div>
      ) : (
        <motion.div initial="hidden" animate="show" className="space-y-6">
          <LiveCallCard className="-mb-2" />
          <motion.div custom={0} variants={rise}>
            <SoundboxCard nudges={h.nudges} />
          </motion.div>

          {/* stats */}
          <motion.div custom={1} variants={rise} className="grid grid-cols-[1.25fr_1fr] gap-2.5">
            <div className="relative overflow-hidden rounded-[24px] bg-surface p-4 hairline shadow-[var(--shadow-soft)]">
              <div aria-hidden className="absolute -right-6 -top-8 size-24 rounded-full bg-ok-soft blur-xl" />
              <p className="text-[12.5px] font-medium text-ink-3">{t("saved_total")}</p>
              <p className="mt-1 text-[28px] font-semibold leading-none tracking-[-0.035em] text-ok">
                <NumberTicker value={h.savings.total_paise} format={(v) => inr(v)} />
              </p>
              <p className="mt-2 text-[12px] text-ink-3">
                {h.savings.pools_joined} {t("across_pools")}
              </p>
            </div>
            <Link href="/m/trust" className="group flex items-center gap-3 rounded-[24px] bg-surface p-3.5 hairline shadow-[var(--shadow-soft)] transition active:scale-[0.98]">
              <TrustRing score={h.trust.score} size={58} stroke={5.5}>
                <span className="tabular text-[15px] font-semibold tracking-[-0.02em] text-ink">{h.trust.score}</span>
              </TrustRing>
              <div className="min-w-0">
                <p className="text-[12.5px] font-medium text-ink-3">{t("trust_score")}</p>
                <p className="text-[14px] font-semibold text-ink">{h.trust.band}</p>
              </div>
            </Link>
          </motion.div>

          {/* invites */}
          {h.invites.length > 0 && (
            <motion.section custom={2} variants={rise}>
              <h2 className="mb-2.5 px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">{t("pool_invite")}</h2>
              <div className="space-y-3">
                {h.invites.map((p, i) => (
                  <InviteCard key={p.id} pool={p} now={now} featured={i === 0} />
                ))}
              </div>
            </motion.section>
          )}

          {h.active_pools.length > 0 && (
            <motion.section custom={3} variants={rise}>
              <h2 className="mb-2.5 px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">{t("your_pools")}</h2>
              <div className="space-y-2.5">
                {h.active_pools.map((p) => (
                  <ActivePoolRow key={p.id} pool={p} />
                ))}
              </div>
            </motion.section>
          )}

          {h.invites.length === 0 && h.active_pools.length === 0 && (
            <motion.div custom={2} variants={rise}>
              <EmptyPools first={h.savings.pools_joined === 0} />
            </motion.div>
          )}

          {/* forecasts */}
          {h.forecasts.length > 0 && (
          <motion.section custom={4} variants={rise}>
            <h2 className="mb-2.5 px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">{t("this_week")}</h2>
            <div className="no-scrollbar -mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1">
              {h.forecasts.map((f, i) => (
                <ForecastCard key={f.category} f={f} index={i} onOpen={() => setFc(f.category)} />
              ))}
            </div>
          </motion.section>
          )}

          <motion.div custom={5} variants={rise}>
            <RealDataRow />
          </motion.div>

          <motion.div custom={5} variants={rise}>
            <CallMeRow />
          </motion.div>

          <motion.div custom={6} variants={rise}>
            <Link
              href="/m/bills"
              className="flex items-center justify-between gap-3 rounded-[24px] bg-surface p-4 hairline shadow-[var(--shadow-soft)] transition active:scale-[0.985]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-ink">
                  <Receipt className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-semibold text-ink">
                    {lang === "hi" ? "बिल स्कैन करें (AI Vision)" : "Snap-a-Bill Vision AI"}
                  </p>
                  <p className="truncate text-[12px] text-ink-3">
                    {lang === "hi" ? "पेपर बिल से स्टॉक जोड़ें और बचत देखें" : "Sync stock from distributor bills & find pool savings"}
                  </p>
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-navy px-3 py-1.5 text-[12px] font-semibold text-white">
                {lang === "hi" ? "स्कैन" : "Scan"} <ArrowRight className="size-3.5" />
              </span>
            </Link>
          </motion.div>

          <motion.div custom={7} variants={rise}>
            <FlashDealCard />
          </motion.div>

          <motion.div custom={8} variants={rise}>
            <TelegramAlertCard compact />
          </motion.div>

          <motion.div custom={6} variants={rise} className="flex items-center justify-between rounded-[24px] bg-surface p-4 hairline shadow-[var(--shadow-soft)]">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-2xl bg-brand-soft text-brand-ink">
                <Wallet className="size-5" />
              </span>
              <div>
                <p className="text-[12.5px] font-medium text-ink-3">{t("wallet")}</p>
                <p className="tabular text-[17px] font-semibold tracking-[-0.02em] text-ink">
                  <NumberTicker value={h.wallet.balance_paise} format={(v) => inr(v)} />
                </p>
              </div>
            </div>
            <TopupButton />
          </motion.div>
        </motion.div>
      )}
      <ForecastSheet category={fc} onClose={() => setFc(null)} />
    </div>
  );
}

function InviteCard({ pool: p, now, featured }: { pool: Pool; now: number; featured: boolean }) {
  const { t } = useLang();
  const left = now ? new Date(p.deadline).getTime() - now : 0;
  const nextSlab = p.slabs.find((s) => s.min_cases > p.committed_cases);
  return (
    <Link href={`/m/pools/${p.id}`} className="block">
      <motion.div
        whileTap={{ scale: 0.985 }}
        className={cn(
          "relative overflow-hidden rounded-[26px] p-4 hairline shadow-[var(--shadow-soft)]",
          featured ? "bg-[linear-gradient(150deg,#ffffff_0%,#eef9ff_100%)] dark:bg-surface" : "bg-surface",
        )}
      >
        {featured && <div aria-hidden className="absolute -right-10 -top-10 size-40 rounded-full bg-brand/15 blur-2xl" />}
        <div className="relative flex items-start gap-3">
          <span className="grid size-14 shrink-0 place-items-center rounded-[18px] bg-white text-[30px] shadow-[var(--shadow-soft)] hairline">{p.sku.emoji}</span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-[17px] font-semibold tracking-[-0.02em] text-ink">{p.sku.name}</p>
              <span className="shrink-0 rounded-full bg-ok-soft px-2 py-0.5 text-[12px] font-semibold text-ok">−{pct(p.disc_bps)}</span>
            </div>
            <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-ink-2">
              <Users className="size-3.5" /> {p.member_count} {t("shops_pooling")}
              <span className="text-ink-3">·</span>
              <Clock className="size-3.5" /> <span className="tabular">{now ? mmss(left) : "--:--"}</span>
            </p>
          </div>
        </div>
        <div className="relative mt-4">
          <div className="mb-1.5 flex items-baseline justify-between text-[13px]">
            <span className="tabular font-semibold text-ink">
              {p.committed_cases}
              <span className="font-normal text-ink-3"> / {p.target_cases} {t("cases")}</span>
            </span>
            {nextSlab && <span className="text-ink-3">{nextSlab.min_cases - p.committed_cases} {t("left")}</span>}
          </div>
          <MiniProgress value={p.committed_cases} max={p.target_cases} />
        </div>
        <div className="relative mt-4 flex items-center justify-between">
          <div>
            <p className="text-[12px] text-ink-3">{t("you_save")}</p>
            <p className="tabular text-[16px] font-semibold text-ok">
              {inr(p.savings_per_case_paise * (p.mine?.suggested_cases ?? 1))}
              {p.mine?.suggested_cases ? (
                <span className="ml-1 text-[12px] font-normal text-ink-3">
                  · {p.mine.suggested_cases} {t("cases")}
                </span>
              ) : null}
            </p>
          </div>
          <span className="inline-flex h-10 items-center gap-1.5 rounded-full bg-navy px-4 text-[14px] font-semibold text-white shadow-[0_8px_20px_-8px_rgba(0,46,110,0.6)]">
            {t("join_pool")} <ArrowRight className="size-4" />
          </span>
        </div>
      </motion.div>
    </Link>
  );
}

function ActivePoolRow({ pool: p }: { pool: Pool }) {
  const { t } = useLang();
  const funded = p.status === "funded";
  return (
    <Link href={`/m/pools/${p.id}`} className="flex items-center gap-3 rounded-[22px] bg-surface p-3.5 hairline shadow-[var(--shadow-soft)] transition active:scale-[0.985]">
      <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-surface-2 text-[22px]">{p.sku.emoji}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between">
          <p className="truncate text-[15px] font-semibold text-ink">{p.sku.name}</p>
          <span className={cn("rounded-full px-2 py-0.5 text-[11.5px] font-semibold", funded ? "bg-ok-soft text-ok" : "bg-brand-soft text-brand-ink")}>
            {funded ? t("funded") : `${p.committed_cases}/${p.target_cases}`}
          </span>
        </div>
        <p className="mt-0.5 text-[12.5px] text-ink-3">
          {p.mine?.committed_cases} {t("cases")} · {inr(p.mine?.amount_paise ?? 0)}
        </p>
        {!funded && <MiniProgress value={p.committed_cases} max={p.target_cases} className="mt-2 h-1.5" />}
      </div>
      <ChevronRight className="size-4 shrink-0 text-ink-3" />
    </Link>
  );
}

/* ================================================================ desktop dashboard */

const DH = {
  overview: { hi: "आपकी दुकान का आज का हाल", en: "Your shop at a glance" },
  talk_cta: { hi: "साथी से बोलें", en: "Talk to Saathi" },
  pools: { hi: "Pools", en: "Pools" },
  active_sub: { hi: "चल रहे pools", en: "active pools" },
  invites_sub: { hi: "नए न्योते", en: "new invites" },
  wallet_sub: { hi: "Pool order के लिए", en: "For pool orders" },
  sales_entry: { hi: "बिक्री और स्टॉक", en: "Sales & stock" },
  calls: { hi: "साथी से बात", en: "Talk to Saathi" },
  all_calls: { hi: "सभी कॉल", en: "All calls" },
  see_more: { hi: "और देखें", en: "Details" },
} satisfies Record<string, { hi: string; en: string }>;

function DSection({ title, action, children }: { title: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3 px-1">
        <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** KPI tile, same shape as the distributor dashboard's Summary tiles. */
function Kpi({
  label,
  icon: Icon,
  i,
  children,
  sub,
  href,
  action,
}: {
  label: string;
  icon: LucideIcon;
  i: number;
  children: React.ReactNode;
  sub?: React.ReactNode;
  href?: string;
  action?: React.ReactNode;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between">
        <p className="text-[12.5px] font-medium text-ink-2">{label}</p>
        <Icon className="size-4 text-brand-ink" aria-hidden />
      </div>
      <div className="mt-3 text-[28px] font-semibold leading-none tracking-[-0.03em] text-ink">{children}</div>
      <div className="mt-2 flex min-h-6 items-center justify-between gap-2 text-[12px] text-ink-3">
        <span className="min-w-0 truncate">{sub}</span>
        {action}
      </div>
    </>
  );
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: i * 0.05, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
      whileHover={{ y: -2 }}
      className="rounded-3xl bg-surface hairline shadow-[var(--shadow-soft)]"
    >
      {href ? (
        <Link href={href} className="block p-5">
          {body}
        </Link>
      ) : (
        <div className="p-5">{body}</div>
      )}
    </motion.div>
  );
}

function DesktopHome({ h, now, title, onForecast }: { h: HomeResponse | undefined; now: number; title: string; onForecast: (category: string) => void }) {
  const { lang, t } = useLang();
  const me = useMe();
  const hi = lang === "hi";
  const L = (k: keyof typeof DH) => DH[k][lang];
  const merchant = h?.merchant ?? me?.merchant ?? null;
  const area = merchant?.area_name?.trim();

  return (
    <div>
      {/* greeting / title row */}
      <motion.header
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="relative isolate flex flex-wrap items-end justify-between gap-4 overflow-hidden rounded-[28px] border border-[#00BAF2]/25 bg-[#040B1A] px-6 py-7 text-white shadow-[0_24px_60px_-24px_rgba(0,22,60,0.55)] sm:px-8"
      >
        <img
          src="/art/hero-bg.webp"
          alt=""
          role="presentation"
          className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover object-right opacity-70"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] bg-[linear-gradient(90deg,rgba(4,11,26,0.95)_0%,rgba(4,11,26,0.8)_50%,rgba(4,11,26,0.28)_100%)]"
        />
        <div aria-hidden="true" className="bg-grain pointer-events-none absolute inset-0 z-[2] opacity-25" />
        <div className="relative z-10 min-w-0">
          <p className="truncate font-mono text-[12px] uppercase tracking-[0.1em] text-[#7CE0FF]">
            {merchant?.name ?? " "}
            {area ? ` · ${area}` : ""}
          </p>
          {h ? (
            <h1 className="font-display mt-1 text-[28px] font-bold leading-tight tracking-[-0.03em] text-white sm:text-[32px]">{title}</h1>
          ) : (
            <Skeleton className="mt-1.5 h-9 w-80 bg-white/10" />
          )}
          <p className={cn("mt-1 text-[14.5px] text-[#B8C7E0]", hi && "lang-hi")}>{L("overview")}</p>
        </div>
        <Link
          href="/m/talk"
          className="relative z-10 inline-flex h-11 items-center gap-2 rounded-full bg-[#00BAF2] px-5 text-[14px] font-bold text-[#040B1A] shadow-[0_10px_28px_-8px_rgba(0,186,242,0.85)] transition hover:bg-[#38D9FF]"
        >
          <Mic className="size-4" aria-hidden />
          <span className={hi ? "lang-hi" : undefined}>{L("talk_cta")}</span>
        </Link>
      </motion.header>

      <LiveCallCard className="mt-6" />

      {/* KPI tiles: only numbers the home response actually has */}
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {!h ? (
          [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[118px] rounded-3xl" />)
        ) : (
          <>
            <Kpi i={0} label={t("saved_total")} icon={PiggyBank} sub={`${h.savings.pools_joined} ${t("across_pools")}`}>
              <NumberTicker value={h.savings.total_paise} format={(v) => inr(v)} className="text-ok" />
            </Kpi>
            <Kpi
              i={1}
              label={t("trust_score")}
              icon={ShieldCheck}
              href="/m/trust"
              sub={<span className="font-medium text-ink-2">{h.trust.band}</span>}
              action={<ChevronRight className="size-4" aria-hidden />}
            >
              <NumberTicker value={h.trust.score} />
              <span className="ml-1 text-[14px] font-normal tracking-normal text-ink-3">/ 900</span>
            </Kpi>
            <Kpi
              i={2}
              label={L("pools")}
              icon={Layers}
              sub={
                h.invites.length > 0 ? (
                  <span className="font-medium text-brand-ink">
                    +{h.invites.length} {L("invites_sub")}
                  </span>
                ) : (
                  L("active_sub")
                )
              }
            >
              <NumberTicker value={h.active_pools.length} />
            </Kpi>
            <Kpi i={3} label={t("wallet")} icon={Wallet} sub={L("wallet_sub")} action={<TopupButton />}>
              <NumberTicker value={h.wallet.balance_paise} format={(v) => inr(v)} />
            </Kpi>
          </>
        )}
      </div>

      {/* main + side columns */}
      <div className="mt-8 grid grid-cols-12 gap-6">
        <div className="col-span-12 space-y-8 lg:col-span-8">
          {!h ? (
            <>
              <Skeleton className="h-56 rounded-3xl" />
              <Skeleton className="h-40 rounded-3xl" />
            </>
          ) : (
            <>
              {h.invites.length > 0 && (
                <DSection title={t("pool_invite")}>
                  <div className="grid gap-4 xl:grid-cols-2">
                    {h.invites.map((p, i) => (
                      <InviteCard key={p.id} pool={p} now={now} featured={i === 0} />
                    ))}
                  </div>
                </DSection>
              )}

              {h.active_pools.length > 0 && (
                <DSection title={t("your_pools")}>
                  <div className="grid gap-3 xl:grid-cols-2">
                    {h.active_pools.map((p) => (
                      <ActivePoolRow key={p.id} pool={p} />
                    ))}
                  </div>
                </DSection>
              )}

              {h.invites.length === 0 && h.active_pools.length === 0 && <EmptyPools first={h.savings.pools_joined === 0} />}

              {h.forecasts.length > 0 && (
                <DSection title={t("this_week")}>
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                    {h.forecasts.map((f, i) => (
                      <ForecastCard key={f.category} f={f} index={i} onOpen={() => onForecast(f.category)} className="w-auto" />
                    ))}
                  </div>
                </DSection>
              )}

              <DSection title={<span className={hi ? "lang-hi" : undefined}>{L("sales_entry")}</span>}>
                <RealDataRow />
              </DSection>

              <Link
                href="/m/bills"
                className="flex items-center justify-between gap-3 rounded-[24px] bg-surface p-4 hairline shadow-[var(--shadow-soft)] transition hover:shadow-[var(--shadow-lift)]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-ink">
                    <Receipt className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold text-ink">
                      {lang === "hi" ? "बिल स्कैन करें (AI Vision)" : "Snap-a-Bill Vision AI"}
                    </p>
                    <p className="truncate text-[12px] text-ink-3">
                      {lang === "hi" ? "पेपर बिल से स्टॉक जोड़ें और बचत देखें" : "Sync stock from distributor bills & find pool savings"}
                    </p>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-navy px-3 py-1.5 text-[12px] font-semibold text-white">
                  {lang === "hi" ? "स्कैन" : "Scan"} <ArrowRight className="size-3.5" />
                </span>
              </Link>

              <FlashDealCard />
            </>
          )}
        </div>

        <aside className="col-span-12 space-y-6 lg:col-span-4">
          {!h ? (
            <>
              <Skeleton className="h-56 rounded-[30px]" />
              <Skeleton className="h-48 rounded-3xl" />
            </>
          ) : (
            <>
              <SoundboxCard nudges={h.nudges} />
              <TrustCard score={h.trust.score} band={h.trust.band} />
              <TelegramAlertCard compact />
              <DSection
                title={<span className={hi ? "lang-hi" : undefined}>{L("calls")}</span>}
                action={
                  <Link href="/m/calls" className={cn("inline-flex items-center gap-0.5 text-[12.5px] font-semibold text-brand-ink", hi && "lang-hi")}>
                    {L("all_calls")} <ChevronRight className="size-3.5" aria-hidden />
                  </Link>
                }
              >
                <CallMeRow />
              </DSection>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

/** Side-column trust summary; shares the trust page's cache key ("m:trust") so both stay in sync. */
function TrustCard({ score, band }: { score: number; band: string }) {
  const { lang, t } = useLang();
  const q = useQuery<TrustResponse>("m:trust", api.trustMe, { staleMs: 30000 });
  const d = q.data;
  const rows = d
    ? [
        { k: t("honoured"), v: d.components.honoured_rate, label: `${Math.round(d.components.honoured_rate * 100)}%` },
        { k: t("pools_joined"), v: Math.min(1, d.components.pools_joined / 10), label: String(d.components.pools_joined) },
        { k: t("stability"), v: d.components.sales_stability, label: `${Math.round(d.components.sales_stability * 100)}%` },
        { k: t("tenure_paytm"), v: Math.min(1, d.components.tenure_months / 24), label: `${d.components.tenure_months} ${t("months")}` },
      ]
    : null;
  return (
    <section className="rounded-3xl bg-surface p-5 hairline shadow-[var(--shadow-soft)]">
      <div className="flex items-center gap-4">
        <TrustRing score={score} size={76} stroke={7}>
          <span className="tabular text-[19px] font-semibold tracking-[-0.02em] text-ink">{score}</span>
        </TrustRing>
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-medium text-ink-3">{t("trust_score")}</p>
          <p className="text-[17px] font-semibold tracking-[-0.02em] text-ink">{band}</p>
        </div>
        <Link href="/m/trust" className={cn("inline-flex shrink-0 items-center gap-0.5 text-[12.5px] font-semibold text-brand-ink", lang === "hi" && "lang-hi")}>
          {DH.see_more[lang]} <ChevronRight className="size-3.5" aria-hidden />
        </Link>
      </div>
      <ul className="mt-5 space-y-3">
        {rows
          ? rows.map((r) => (
              <li key={r.k}>
                <div className="mb-1.5 flex items-baseline justify-between text-[13px]">
                  <span className="text-ink-2">{r.k}</span>
                  <span className="tabular font-semibold text-ink">{r.label}</span>
                </div>
                <MiniProgress value={r.v} max={1} tone="ok" className="h-1.5" />
              </li>
            ))
          : [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-7" />)}
      </ul>
    </section>
  );
}
