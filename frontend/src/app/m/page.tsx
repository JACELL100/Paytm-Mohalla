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
import { ProductGlyph } from "@/lib/icons";
import { Card, NumberTicker, Skeleton } from "@/components/ui/primitives";
import { SoundboxCard } from "@/components/merchant/SoundboxCard";
import { ForecastCard, ForecastSheet } from "@/components/merchant/Forecast";
import { Eyebrow, MiniProgress, Rise, SectionHeader, SPRING, TrustRing } from "@/components/merchant/bits";
import { LangToggle, SignOutButton } from "@/components/merchant/MHeader";
import { CallMeRow, LiveCallCard } from "@/components/merchant/calls";
import { EmptyPools } from "@/components/merchant/EmptyPools";
import { FlashDealCard } from "@/components/merchant/FlashDealCard";
import { TelegramAlertCard } from "@/components/ui/TelegramAlertCard";
import { RealDataRow, TopupButton } from "@/components/data/HomeBits";
import { useMe } from "@/components/RoleGate";
import { DeliveryQrHomeCard } from "@/components/delivery/MerchantVouchers";
import { useMerchantLayout } from "@/lib/merchant-view";
import type { HomeResponse, Pool, TrustResponse } from "@/lib/types";

/** The hover shadow every clickable card uses (hairline + lift). */
const LIFT = "transition-shadow duration-300 hover:shadow-[inset_0_0_0_1px_var(--line),var(--shadow-lift)]";

export default function MerchantHome() {
  const { lang, t, tx } = useLang();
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
      <header className="flex items-start justify-between gap-3 px-1 pb-5 pt-4">
        <div className="min-w-0">
          <p className="truncate text-[13px] text-ink-3">{h?.merchant.name ?? " "}</p>
          <h1 className="mt-0.5 text-[27px] font-semibold leading-[1.1] tracking-[-0.035em] text-ink">
            {greet}, {first} {t("ji")}
          </h1>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 pt-1">
          <Link
            href="/m/calls"
            aria-label={tx("Phone & calls", "फ़ोन और कॉल")}
            className="grid size-8 place-items-center rounded-full bg-surface-2 text-ink-3 transition hover:text-ink active:scale-95"
          >
            <Phone className="size-4" />
          </Link>
          <LangToggle />
          <SignOutButton />
        </div>
      </header>

      {!h ? (
        <div className="space-y-4">
          <Skeleton className="h-[220px] rounded-[22px]" />
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-[104px] rounded-[22px]" />
            <Skeleton className="h-[104px] rounded-[22px]" />
          </div>
          <Skeleton className="h-44 rounded-[22px]" />
        </div>
      ) : (
        <div className="space-y-7">
          <LiveCallCard className="-mb-3" />
          <DeliveryQrHomeCard lang={lang} />
          <Rise i={0}>
            <SoundboxCard nudges={h.nudges} />
          </Rise>

          {/* stats */}
          <Rise i={1} className="grid grid-cols-2 gap-3">
            <Card className="p-4">
              <Eyebrow>{t("saved_total")}</Eyebrow>
              <p className="mt-1.5 text-[26px] font-semibold leading-none tracking-[-0.035em] text-ok">
                <NumberTicker value={h.savings.total_paise} format={(v) => inr(v)} />
              </p>
              <p className="mt-2 text-[12px] text-ink-3">
                <span className="tabular">{h.savings.pools_joined}</span> {t("across_pools")}
              </p>
            </Card>
            <Link href="/m/trust" className="block transition active:scale-[0.98]">
              <Card className="flex h-full items-center gap-3 p-4">
                <TrustRing score={h.trust.score} size={54} stroke={5}>
                  <span className="tabular text-[14px] font-semibold tracking-[-0.02em] text-ink">{h.trust.score}</span>
                </TrustRing>
                <div className="min-w-0">
                  <Eyebrow>{t("trust_score")}</Eyebrow>
                  <p className="truncate text-[14px] font-semibold text-ink">{h.trust.band}</p>
                </div>
              </Card>
            </Link>
          </Rise>

          {h.invites.length > 0 && (
            <Rise i={2}>
              <SectionHeader title={t("pool_invite")} />
              <div className="space-y-3">
                {h.invites.map((p, i) => (
                  <InviteCard key={p.id} pool={p} now={now} featured={i === 0} />
                ))}
              </div>
            </Rise>
          )}

          {h.active_pools.length > 0 && (
            <Rise i={3}>
              <SectionHeader title={t("your_pools")} />
              <div className="space-y-2.5">
                {h.active_pools.map((p) => (
                  <ActivePoolRow key={p.id} pool={p} />
                ))}
              </div>
            </Rise>
          )}

          {h.invites.length === 0 && h.active_pools.length === 0 && (
            <Rise i={2}>
              <EmptyPools first={h.savings.pools_joined === 0} />
            </Rise>
          )}

          {h.forecasts.length > 0 && (
            <Rise i={4}>
              <SectionHeader title={t("this_week")} sub={tx("Tap a category to see why", "वजह जानने के लिए टैप करें")} />
              <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1">
                {h.forecasts.map((f, i) => (
                  <ForecastCard key={f.category} f={f} index={i} onOpen={() => setFc(f.category)} />
                ))}
              </div>
            </Rise>
          )}

          <Rise i={5}>
            <RealDataRow />
          </Rise>

          <Rise i={5}>
            <CallMeRow />
          </Rise>

          <Rise i={6}>
            <Link
              href="/m/bills"
              className="surface-card lift flex items-center justify-between gap-3 p-4 transition active:scale-[0.985]"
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
          </Rise>

          <Rise i={7}>
            <FlashDealCard />
          </Rise>

          <Rise i={8}>
            <TelegramAlertCard compact />
          </Rise>

          <Rise i={9}>
            <Card className="flex items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-surface-2 text-brand-ink">
                  <Wallet className="size-[18px]" strokeWidth={1.9} />
                </span>
                <div className="min-w-0">
                  <Eyebrow>{t("wallet")}</Eyebrow>
                  <p className="tabular text-[17px] font-semibold tracking-[-0.02em] text-ink">
                    <NumberTicker value={h.wallet.balance_paise} format={(v) => inr(v)} />
                  </p>
                </div>
              </div>
              <TopupButton />
            </Card>
          </Rise>
        </div>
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
    <Link href={`/m/pools/${p.id}`} className="group block">
      <motion.div whileHover={{ y: -2 }} whileTap={{ scale: 0.985 }} transition={SPRING}>
        <Card className={cn("p-5", LIFT, featured && "ring-1 ring-brand/25")}>
          <div className="flex items-start gap-3.5">
            <ProductGlyph category={p.sku.category} className="size-12" />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <p className="truncate text-[17px] font-semibold tracking-[-0.02em] text-ink">{p.sku.name}</p>
                <span className="tabular shrink-0 rounded-full bg-ok-soft px-2 py-0.5 text-[12px] font-semibold text-ok">−{pct(p.disc_bps)}</span>
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-[13px] text-ink-3">
                <Users className="size-3.5" aria-hidden />
                <span className="tabular">{p.member_count}</span> {t("shops_pooling")}
                <span aria-hidden>·</span>
                <Clock className="size-3.5" aria-hidden />
                <span className="tabular">{now ? mmss(left) : "--:--"}</span>
              </p>
            </div>
          </div>
          <div className="mt-5">
            <div className="mb-2 flex items-baseline justify-between text-[13px]">
              <span className="tabular font-semibold text-ink">
                {p.committed_cases}
                <span className="font-normal text-ink-3">
                  {" "}
                  / {p.target_cases} {t("cases")}
                </span>
              </span>
              {nextSlab && (
                <span className="tabular text-ink-3">
                  {nextSlab.min_cases - p.committed_cases} {t("left")}
                </span>
              )}
            </div>
            <MiniProgress value={p.committed_cases} max={p.target_cases} className="h-1.5" />
          </div>
          <div className="mt-5 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[12px] text-ink-3">{t("you_save")}</p>
              <p className="tabular text-[17px] font-semibold tracking-[-0.02em] text-ok">
                {inr(p.savings_per_case_paise * (p.mine?.suggested_cases ?? 1))}
                {p.mine?.suggested_cases ? (
                  <span className="ml-1 text-[12px] font-normal tracking-normal text-ink-3">
                    · {p.mine.suggested_cases} {t("cases")}
                  </span>
                ) : null}
              </p>
            </div>
            <span className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-navy px-4 text-[14px] font-semibold text-white transition-colors group-hover:bg-navy-2 dark:bg-brand dark:text-[#00142e]">
              {t("join_pool")} <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden />
            </span>
          </div>
        </Card>
      </motion.div>
    </Link>
  );
}

function ActivePoolRow({ pool: p }: { pool: Pool }) {
  const { t } = useLang();
  const funded = p.status === "funded";
  return (
    <Link href={`/m/pools/${p.id}`} className="group block transition active:scale-[0.985]">
      <Card className={cn("flex items-center gap-3.5 p-4", LIFT)}>
        <ProductGlyph category={p.sku.category} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-[15px] font-semibold tracking-[-0.01em] text-ink">{p.sku.name}</p>
            <span className={cn("tabular shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-semibold", funded ? "bg-ok-soft text-ok" : "bg-surface-2 text-ink-2")}>
              {funded ? t("funded") : `${p.committed_cases}/${p.target_cases}`}
            </span>
          </div>
          <p className="tabular mt-0.5 text-[12.5px] text-ink-3">
            {p.mine?.committed_cases} {t("cases")} · {inr(p.mine?.amount_paise ?? 0)}
          </p>
          {!funded && <MiniProgress value={p.committed_cases} max={p.target_cases} className="mt-2.5 h-1" />}
        </div>
        <ChevronRight className="size-4 shrink-0 text-ink-3 transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden />
      </Card>
    </Link>
  );
}

/* ================================================================ desktop dashboard */

/** KPI tile: label + quiet icon, one large figure, one line of context. */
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
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-ink-2">{label}</p>
        <span className="grid size-8 place-items-center rounded-full bg-surface-2 text-ink-2">
          <Icon className="size-4" strokeWidth={1.9} aria-hidden />
        </span>
      </div>
      <div className="tabular mt-4 text-[30px] font-semibold leading-none tracking-[-0.035em] text-ink">{children}</div>
      <div className="mt-3 flex min-h-7 items-center justify-between gap-2 text-[12.5px] text-ink-3">
        <span className="min-w-0 truncate">{sub}</span>
        {action}
      </div>
    </>
  );
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING, delay: 0.05 + i * 0.05 }} whileHover={href ? { y: -2 } : undefined}>
      <Card className={cn("h-full", href && LIFT)}>
        {href ? (
          <Link href={href} className="block h-full p-5">
            {body}
          </Link>
        ) : (
          <div className="p-5">{body}</div>
        )}
      </Card>
    </motion.div>
  );
}

function DesktopHome({ h, now, title, onForecast }: { h: HomeResponse | undefined; now: number; title: string; onForecast: (category: string) => void }) {
  const { lang, t, tx } = useLang();
  const me = useMe();
  const merchant = h?.merchant ?? me?.merchant ?? null;
  const area = merchant?.area_name?.trim();

  return (
    <div>
      {/* title row */}
      <motion.header
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRING}
        className="relative isolate flex flex-wrap items-end justify-between gap-4 overflow-hidden rounded-[28px] border border-[#00BAF2]/25 bg-[#040B1A] px-6 py-7 text-white shadow-[0_24px_60px_-24px_rgba(0,22,60,0.55)] sm:px-8"
      >
        <img
          src="/art/hero-bg.webp"
          alt=""
          role="presentation"
          className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover object-right opacity-75"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] bg-[linear-gradient(90deg,rgba(4,11,26,0.94)_0%,rgba(4,11,26,0.78)_50%,rgba(4,11,26,0.28)_100%)]"
        />
        <div aria-hidden="true" className="bg-grain pointer-events-none absolute inset-0 z-[2] opacity-25" />
        <div className="relative z-10 min-w-0">
          <p className="truncate font-mono text-[12px] uppercase tracking-[0.1em] text-[#7CE0FF]">
            {merchant?.name ?? " "}
            {area ? ` · ${area}` : ""}
          </p>
          {h ? (
            <h1 className="font-display mt-1 text-[28px] font-bold leading-[1.08] tracking-[-0.03em] text-white sm:text-[32px]">{title}</h1>
          ) : (
            <Skeleton className="mt-1.5 h-10 w-80 bg-white/10" />
          )}
          <p className="mt-1.5 text-[15px] text-[#B8C7E0]">{tx("Here's your shop at a glance.", "आज आपकी दुकान का हाल।")}</p>
        </div>
        <Link
          href="/m/talk"
          className="relative z-10 inline-flex h-11 items-center gap-2 rounded-full bg-[#00BAF2] pl-4 pr-5 text-[14px] font-bold text-[#040B1A] shadow-[0_10px_28px_-8px_rgba(0,186,242,0.85)] transition hover:bg-[#38D9FF] active:scale-[0.98]"
        >
          <Mic className="size-4" aria-hidden />
          {tx("Talk to Saathi", "साथी से बोलें")}
        </Link>
      </motion.header>

      <LiveCallCard className="mt-6" />
      <DeliveryQrHomeCard lang={lang} className="mt-6" />

      {/* KPI row: only numbers the home response actually has */}
      <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {!h ? (
          [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[138px] rounded-[22px]" />)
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
              <span className="ml-1 text-[15px] font-normal tracking-normal text-ink-3">/ 900</span>
            </Kpi>
            <Kpi
              i={2}
              label={tx("Active pools", "चल रहे pools")}
              icon={Layers}
              sub={
                h.invites.length > 0 ? (
                  <span className="font-medium text-brand-ink">
                    {h.invites.length} {tx(h.invites.length === 1 ? "new invite" : "new invites", "नए न्योते")}
                  </span>
                ) : (
                  tx("No new invites", "कोई नया न्योता नहीं")
                )
              }
            >
              <NumberTicker value={h.active_pools.length} />
            </Kpi>
            <Kpi i={3} label={t("wallet")} icon={Wallet} sub={tx("For pool orders", "Pool order के लिए")} action={<TopupButton />}>
              <NumberTicker value={h.wallet.balance_paise} format={(v) => inr(v)} />
            </Kpi>
          </>
        )}
      </div>

      {/* main + side columns */}
      <div className="mt-10 grid grid-cols-12 gap-x-6 gap-y-10">
        <div className="col-span-12 space-y-10 lg:col-span-8">
          {!h ? (
            <>
              <Skeleton className="h-56 rounded-[22px]" />
              <Skeleton className="h-40 rounded-[22px]" />
            </>
          ) : (
            <>
              {h.invites.length > 0 && (
                <Rise i={2}>
                  <SectionHeader title={t("pool_invite")} sub={tx("Join before the timer runs out to lock the pool price.", "समय रहते जुड़ें और pool कीमत पक्की करें।")} />
                  <div className="grid gap-4 xl:grid-cols-2">
                    {h.invites.map((p, i) => (
                      <InviteCard key={p.id} pool={p} now={now} featured={i === 0} />
                    ))}
                  </div>
                </Rise>
              )}

              {h.active_pools.length > 0 && (
                <Rise i={3}>
                  <SectionHeader title={t("your_pools")} />
                  <div className="grid gap-3 xl:grid-cols-2">
                    {h.active_pools.map((p) => (
                      <ActivePoolRow key={p.id} pool={p} />
                    ))}
                  </div>
                </Rise>
              )}

              {h.invites.length === 0 && h.active_pools.length === 0 && (
                <Rise i={2}>
                  <EmptyPools first={h.savings.pools_joined === 0} />
                </Rise>
              )}

              {h.forecasts.length > 0 && (
                <Rise i={4}>
                  <SectionHeader
                    title={t("this_week")}
                    sub={tx("From your sales and local events. Select a category for the reasoning.", "आपकी बिक्री और त्योहारों से अनुमान। वजह के लिए किसी श्रेणी पर क्लिक करें।")}
                  />
                  <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
                    {h.forecasts.map((f, i) => (
                      <ForecastCard key={f.category} f={f} index={i} onOpen={() => onForecast(f.category)} className="w-auto" />
                    ))}
                  </div>
                </Rise>
              )}

              <Rise i={5}>
                <SectionHeader title={tx("Sales & stock", "बिक्री और स्टॉक")} />
                <RealDataRow />
              </Rise>

              <Link
                href="/m/bills"
                className="surface-card lift flex items-center justify-between gap-3 p-4"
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

        <aside className="col-span-12 space-y-8 lg:col-span-4">
          {!h ? (
            <>
              <Skeleton className="h-56 rounded-[22px]" />
              <Skeleton className="h-48 rounded-[22px]" />
            </>
          ) : (
            <>
              <Rise i={2}>
                <SoundboxCard nudges={h.nudges} />
              </Rise>
              <Rise i={3}>
                <TrustCard score={h.trust.score} band={h.trust.band} />
              </Rise>
              <TelegramAlertCard compact />
              <Rise i={4}>
                <SectionHeader
                  title={tx("Talk to Saathi", "साथी से बात")}
                  action={
                    <Link href="/m/calls" className="group inline-flex items-center gap-0.5 text-[13px] font-medium text-brand-ink transition hover:text-ink">
                      {tx("All calls", "सभी कॉल")} <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </Link>
                  }
                />
                <CallMeRow />
              </Rise>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

/** Side-column trust summary; shares the trust page's cache key ("m:trust") so both stay in sync. */
function TrustCard({ score, band }: { score: number; band: string }) {
  const { t, tx } = useLang();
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
    <Card className="p-5">
      <div className="flex items-center gap-4">
        <TrustRing score={score} size={76} stroke={7}>
          <span className="tabular text-[19px] font-semibold tracking-[-0.02em] text-ink">{score}</span>
        </TrustRing>
        <div className="min-w-0 flex-1">
          <Eyebrow>{t("trust_score")}</Eyebrow>
          <p className="truncate text-[17px] font-semibold tracking-[-0.02em] text-ink">{band}</p>
        </div>
        <Link href="/m/trust" className="group inline-flex shrink-0 items-center gap-0.5 text-[13px] font-medium text-brand-ink transition hover:text-ink">
          {tx("Details", "और देखें")} <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      </div>
      <ul className="mt-5 space-y-3.5 border-t border-line pt-5">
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
    </Card>
  );
}
