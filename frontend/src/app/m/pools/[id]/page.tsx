"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BadgeCheck, Check, CircleDollarSign, Clock, ExternalLink, EyeOff, Store, TrendingUp, Truck, Users, XCircle } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { useLang } from "@/lib/i18n";
import { useDemoNow } from "@/lib/clock";
import { cn, inr, mmss, pct, relTime, shortHash } from "@/lib/format";
import { ProductGlyph, stripEmoji } from "@/lib/icons";
import { Button } from "@/components/ui/Button";
import { Card, NumberTicker, Skeleton } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/Sheet";
import { TxBadge } from "@/components/ui/TxBadge";
import { toast } from "@/components/ui/Toaster";
import { MHeader } from "@/components/merchant/MHeader";
import { PoolProgress } from "@/components/merchant/PoolProgress";
import { ConfirmCard } from "@/components/merchant/ConfirmCard";
import { FlashDealCard } from "@/components/merchant/FlashDealCard";
import { Eyebrow, Rise, SectionHeader, SPRING, Stepper, Switch } from "@/components/merchant/bits";
import { useMerchantLayout } from "@/lib/merchant-view";
import type { CreditOffer, DeliveryStatus, HomeResponse, PendingAction, Pool } from "@/lib/types";

async function celebrate() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const confetti = (await import("canvas-confetti")).default;
  const el = document.getElementById("m-scroll");
  const r = el?.getBoundingClientRect();
  const origin = r
    ? { x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + r.height * 0.3) / window.innerHeight }
    : { x: 0.5, y: 0.3 };
  const colors = ["#00BAF2", "#002E6E", "#12A150", "#ffffff"];
  confetti({ particleCount: 70, spread: 70, startVelocity: 34, origin, colors, scalar: 0.85, ticks: 200, disableForReducedMotion: true });
  setTimeout(() => confetti({ particleCount: 40, spread: 100, startVelocity: 24, origin, colors, scalar: 0.7, ticks: 180, disableForReducedMotion: true }), 250);
}

export default function PoolPage() {
  const { id } = useParams<{ id: string }>();
  const { lang, t, tx } = useLang();
  const now = useDemoNow();
  const desktop = useMerchantLayout() === "desktop";
  const q = useQuery<Pool>(`pool:${id}`, () => api.pool(id), { interval: 1500, staleMs: 0 });
  const home = useQuery<HomeResponse>("m:home", api.home, { staleMs: 10000 });
  const pool = q.data && q.data.id === id ? q.data : undefined;

  const [casesSel, setCases] = useState<number | null>(null);
  const [creditSel, setCredit] = useState<boolean | null>(null);
  const [action, setAction] = useState<PendingAction | null>(null);
  const [joining, setJoining] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const myJoinAt = useRef(0);

  const remaining = pool ? Math.max(0, pool.target_cases - pool.committed_cases) : 0;
  const suggested = pool?.mine?.suggested_cases ?? 1;
  const cases = Math.max(1, Math.min(casesSel ?? suggested, Math.max(1, remaining)));
  const amount = pool ? cases * pool.case_price_paise : 0;
  const wallet = home.data?.wallet.balance_paise ?? 0;
  const walletLow = !!home.data && wallet < amount;
  const useCredit = creditSel ?? walletLow;
  const offer = useQuery<CreditOffer>(pool && useCredit && amount ? `credit:${amount}` : null, () => api.creditOffer(amount), { staleMs: 30000 });

  // Live "a shop just joined" toasts + funded celebration.
  const seen = useRef<{ at: string | null; status: string | null }>({ at: null, status: null });
  useEffect(() => {
    if (!pool) return;
    const newest = pool.recent_joins[0]?.at ?? null;
    const s = seen.current;
    if (s.at !== null && newest && newest > s.at) {
      const fresh = pool.recent_joins.filter((j) => j.at > s.at!);
      fresh.slice(0, 2).forEach((j) => {
        if (Date.now() - myJoinAt.current < 6000 && j.cases === pool.mine?.committed_cases) return;
        toast(`${t("shop_joined")} · +${j.cases} ${t("cases")}`, { tone: "join", duration: 2600 });
      });
    }
    if (s.status === "open" && pool.status === "funded") {
      setCelebrating(true);
      void celebrate();
      if ("vibrate" in navigator) navigator.vibrate?.([30, 60, 30]);
    }
    seen.current = { at: newest ?? s.at ?? "", status: pool.status };
  }, [pool, t]);

  const join = async () => {
    if (!pool) return;
    setJoining(true);
    try {
      const a = await api.commit(pool.id, cases, useCredit);
      setAction(a);
    } catch (e) {
      toast(tx("Couldn't join", "जुड़ नहीं पाए"), { body: errorMessage(e), tone: "error" });
    } finally {
      setJoining(false);
    }
  };

  const joinsList = useMemo(() => pool?.recent_joins.slice(0, 6) ?? [], [pool]);

  if (!pool) {
    return (
      <div>
        <MHeader back />
        <div className={desktop ? undefined : "px-4"}>
          {q.error ? (
            <div className="mx-auto mt-16 max-w-sm text-center">
              <span className="mx-auto grid size-12 place-items-center rounded-full bg-surface-2 text-ink-3">
                <XCircle className="size-6" strokeWidth={1.75} aria-hidden />
              </span>
              <p className="mt-4 text-[17px] font-semibold tracking-[-0.015em] text-ink">{tx("This pool isn't available", "यह pool अब नहीं मिला")}</p>
              <p className="mt-1 text-[13.5px] text-ink-2">{errorMessage(q.error)}</p>
              <Link
                href="/m"
                className="mt-6 inline-flex h-10 items-center rounded-full bg-navy px-5 text-[14px] font-medium text-white transition hover:bg-navy-2 active:scale-[0.98]"
              >
                {t("home")}
              </Link>
            </div>
          ) : (
            <div className={desktop ? "grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]" : "space-y-4"}>
              <Skeleton className="h-80 rounded-3xl" />
              {!desktop && <Skeleton className="h-24 rounded-3xl" />}
              <Skeleton className="h-72 rounded-3xl" />
            </div>
          )}
        </div>
      </div>
    );
  }

  const left = now ? new Date(pool.deadline).getTime() - now : 0;
  const mine = pool.mine;
  const committed = (mine?.committed_cases ?? 0) > 0;
  const open = pool.status === "open";
  const funded = pool.status === "funded" || pool.status === "settled";
  const urgent = open && left > 0 && left < 60000;

  const hero = (
    <Card
      className={cn(
        "relative overflow-hidden p-5 transition-shadow duration-700 md:p-6",
        celebrating && "shadow-[0_0_0_1.5px_color-mix(in_oklab,var(--ok)_45%,transparent),var(--shadow-lift)]",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3.5">
          <ProductGlyph category={pool.sku.category} className="size-14 rounded-[18px]" />
          <div className="min-w-0">
            <p className="truncate text-[17px] font-semibold tracking-[-0.02em] text-ink">{pool.sku.name}</p>
            <p className="tabular mt-0.5 truncate text-[13px] text-ink-3">
              {pool.sku.case_size} {t("units")} / {t("case_one")}
            </p>
          </div>
        </div>
        <StatusPill pool={pool} />
      </div>
      <div className="mt-6">
        <PoolProgress pool={pool} pendingMine={open && !action ? cases : 0} />
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl bg-surface-2 px-4 py-3">
          <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink-3">
            <span className="relative flex size-1.5">
              {open && <span className="absolute inset-0 animate-ping rounded-full bg-ok opacity-60" />}
              <span className="relative size-1.5 rounded-full bg-ok" />
            </span>
            {t("shops_pooling")}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-[22px] font-semibold tracking-[-0.025em] text-ink">
            <Users className="size-4 text-ink-3" strokeWidth={2} aria-hidden />
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={pool.member_count}
                initial={{ y: 10, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -10, opacity: 0 }}
                transition={SPRING}
                className="tabular"
              >
                {pool.member_count}
              </motion.span>
            </AnimatePresence>
          </p>
        </div>
        <div className={cn("rounded-2xl px-4 py-3 transition-colors duration-300", urgent ? "bg-warn-soft" : "bg-surface-2")}>
          <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink-3">
            <Clock className="size-3.5" strokeWidth={2} aria-hidden /> {open ? t("ends_in") : t("deadline")}
          </p>
          <p className={cn("tabular mt-1 flex h-[33px] items-center text-[22px] font-semibold tracking-[-0.025em]", urgent ? "text-warn" : "text-ink")}>
            {open ? (now ? mmss(left) : "--:--") : funded ? <Check className="size-5 text-ok" strokeWidth={2.5} aria-label={t("funded")} /> : "—"}
          </p>
        </div>
      </div>
    </Card>
  );

  const banners = (
    <AnimatePresence>
      {funded && (
        <motion.section
          key="funded"
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={SPRING}
          className="flex items-center gap-3.5 rounded-3xl bg-ok-soft p-4 md:p-5"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-ok text-white">
            {pool.status === "settled" ? <BadgeCheck className="size-5" strokeWidth={2.2} /> : <Check className="size-5" strokeWidth={2.6} />}
          </span>
          <div className="min-w-0">
            <p className="text-[16px] font-semibold tracking-[-0.015em] text-ink">{pool.status === "settled" ? t("settled") : t("funded")}</p>
            <p className="mt-0.5 text-[13.5px] text-ink-2">{t("funded_sub")}</p>
          </div>
        </motion.section>
      )}
      {pool.status === "failed" && (
        <motion.section key="failed" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-3.5 rounded-3xl bg-surface-2 p-4 md:p-5">
          <XCircle className="size-6 shrink-0 text-ink-3" strokeWidth={1.75} />
          <div>
            <p className="text-[16px] font-semibold tracking-[-0.015em] text-ink">{t("failed")}</p>
            <p className="mt-0.5 text-[13.5px] text-ink-2">{t("failed_sub")}</p>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );

  const price = (
    <Card className="grid grid-cols-3 divide-x divide-line">
      <div className="px-4 py-4 md:px-6 md:py-5">
        <Eyebrow>{t("base_price")}</Eyebrow>
        <p className="tabular mt-1 text-[17px] font-medium tracking-[-0.015em] text-ink-3 line-through decoration-1 md:text-[19px]">{inr(pool.base_case_price_paise)}</p>
      </div>
      <div className="px-4 py-4 md:px-6 md:py-5">
        <Eyebrow>{t("pool_price")}</Eyebrow>
        <p className="tabular mt-1 text-[17px] font-semibold tracking-[-0.015em] text-ink md:text-[19px]">{inr(pool.case_price_paise)}</p>
      </div>
      <div className="px-4 py-4 md:px-6 md:py-5">
        <Eyebrow>{t("you_save")}</Eyebrow>
        <p className="tabular mt-1 text-[17px] font-semibold tracking-[-0.015em] text-ok md:text-[19px]">
          {inr(pool.savings_per_case_paise)}
          <span className="ml-0.5 text-[12px] font-normal text-ink-3">/{t("case_one")}</span>
        </p>
      </div>
    </Card>
  );

  const why = mine?.reason && !committed && (
    <Card className="p-5">
      <p className="flex items-center gap-2 text-[13px] font-semibold text-brand-ink">
        <TrendingUp className="size-4" strokeWidth={2} aria-hidden /> {t("forecast_why")}
      </p>
      <p className="mt-2 text-[14.5px] leading-relaxed text-ink-2">
        {lang === "hi"
          ? `${stripEmoji(mine.reason.event)} में माँग ${mine.reason.uplift}× रहेगी। आपके पास ${mine.reason.stock_units} units हैं, ${mine.reason.need_cases} case और चाहिए।`
          : `${stripEmoji(mine.reason.event)}: demand will be ${mine.reason.uplift}×. You have ${mine.reason.stock_units} units in stock and need ${mine.reason.need_cases} more cases.`}
      </p>
    </Card>
  );

  const myOrder = committed && mine && (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-ink">{t("your_order")}</h2>
        <DeliveryChip status={mine.delivery_status} />
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        <Stat label={t("cases")} value={String(mine.committed_cases)} />
        <Stat label={t("total")} value={inr(mine.amount_paise)} />
        <Stat label={t("you_save")} value={inr(mine.committed_cases * pool.savings_per_case_paise)} ok />
      </div>
      {mine.loan && (
        <p className="tabular mt-3 flex items-center gap-2 rounded-2xl bg-surface-2 px-3.5 py-2.5 text-[13px] text-ink-2">
          <CircleDollarSign className="size-4 shrink-0 text-brand-ink" strokeWidth={2} aria-hidden />
          Pool Credit {inr(mine.loan.amount_paise)} · {(mine.loan.rate_bps / 100).toFixed(1)}% · {mine.loan.tenure_days} {t("days")}
        </p>
      )}
      {mine.commit_tx && <TxBadge tx={mine.commit_tx} lang={lang} className="mt-3" />}
      {open && (
        <p className="mt-3 text-[12.5px] leading-snug text-ink-3">
          {tx(
            "The escrow takes one order per shop per pool. Nearby shops filling the rest unlock the pool.",
            "एस्क्रो में हर दुकान का एक पूल में एक ही ऑर्डर होता है। बाकी case आसपास की दुकानें भरेंगी।",
          )}
        </p>
      )}
    </Card>
  );

  // The escrow contract (MohallaPools.commitFor) accepts one commitment per shop per pool, so once a shop has
  // joined there is nothing more to add here; offering it only led to "You have already joined this pool".
  const joinPanel = open && remaining > 0 && !committed && (
    <Card className="p-5 md:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-ink">{committed ? tx("Add more cases", "और case जोड़ें") : t("how_many")}</h2>
        {mine?.suggested_cases && !committed && (
          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={() => setCases(mine.suggested_cases!)}
            className={cn(
              "tabular h-7 rounded-full px-3 text-[12.5px] font-semibold transition-colors",
              cases === mine.suggested_cases ? "bg-brand-soft text-brand-ink" : "bg-surface-2 text-ink-2 hover:bg-surface-3",
            )}
          >
            {t("suggested")}: {mine.suggested_cases}
          </motion.button>
        )}
      </div>
      <div className="mt-5 flex items-center justify-between gap-3">
        <Stepper value={cases} onChange={setCases} max={Math.max(1, remaining)} label={t("how_many")} />
        <div className="text-right">
          <p className="text-[24px] font-semibold tracking-[-0.03em] text-ink">
            <NumberTicker value={amount} format={(n) => inr(Math.round(n))} duration={0.45} />
          </p>
          <p className="tabular mt-0.5 text-[13px] font-medium text-ok">
            {t("you_save")} {inr(cases * pool.savings_per_case_paise)}
          </p>
        </div>
      </div>

      <div className={cn("mt-5 rounded-[18px] p-4 transition-colors duration-300", useCredit ? "bg-ok-soft" : "bg-surface-2")}>
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold tracking-[-0.01em] text-ink">{t("pay_later")}</p>
            <p className="mt-0.5 text-[12.5px] leading-snug text-ink-2">{t("pay_later_sub")}</p>
          </div>
          <Switch checked={useCredit} onChange={setCredit} label={t("pay_later")} />
        </div>
        <AnimatePresence initial={false}>
          {useCredit && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden"
            >
              {offer.data ? (
                <div className="pt-3.5">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <OfferStat label={t("rate")} value={`${(offer.data.rate_bps / 100).toFixed(1)}%`} />
                    <OfferStat label={t("tenure")} value={`${offer.data.tenure_days} ${t("days")}`} />
                    <OfferStat label={t("daily_cut")} value={`${(offer.data.daily_deduct_bps / 100).toFixed(0)}%`} />
                  </div>
                  <p className="mt-3 text-[12.5px] leading-snug text-ink-2">{stripEmoji(lang === "hi" ? offer.data.reason_hi : offer.data.reason_en)}</p>
                  {!offer.data.eligible && (
                    <p className="tabular mt-1.5 text-[12.5px] font-medium text-danger">
                      {tx("Limit", "सीमा")} {inr(offer.data.limit_paise)}
                    </p>
                  )}
                </div>
              ) : (
                <Skeleton className="mt-3.5 h-16 bg-surface/60" />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {!useCredit && walletLow && <p className="mt-3 text-[12.5px] font-medium text-warn">{t("wallet_low")}</p>}
      {!useCredit && home.data && !walletLow && (
        <p className="tabular mt-3 text-[12.5px] text-ink-3">
          {t("from_wallet")} · {t("balance")} {inr(wallet)}
        </p>
      )}

      <Button size="xl" variant="primary" className="mt-5 w-full" onClick={join} loading={joining}>
        {committed ? tx("Add to my order", "और जोड़ें") : t("join_pool")} · <span className="tabular">{cases}</span> {t("cases")}
      </Button>
    </Card>
  );

  const activity = joinsList.length > 0 && (
    <Card className="p-5 md:p-6">
      <SectionHeader title={tx("Live activity", "हाल की हलचल")} sub={tx("Shops joining this pool", "इस pool में जुड़ती दुकानें")} className="mb-1 px-0" />
      <ul>
        <AnimatePresence initial={false}>
          {joinsList.map((j) => (
            <motion.li
              key={j.at + j.cases}
              layout
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={SPRING}
              className="flex items-center gap-3 overflow-hidden border-b border-line py-3 last:border-0"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-ink-3">
                <Store className="size-4" strokeWidth={1.75} aria-hidden />
              </span>
              <span className="flex-1 text-[14px] text-ink">{tx("A shop joined", "एक दुकान जुड़ी")}</span>
              <span className="tabular text-[14px] font-semibold text-brand-ink">
                +{j.cases} <span className="font-normal text-ink-3">{t("cases")}</span>
              </span>
              <span className="tabular w-20 text-right text-[12.5px] text-ink-3">{now ? relTime(j.at, now, lang) : ""}</span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </Card>
  );

  const footer = (
    <section className="space-y-2.5 px-1 pb-2 text-[12.5px] leading-snug text-ink-3">
      <p className="flex gap-2">
        <EyeOff className="mt-px size-3.5 shrink-0" strokeWidth={2} aria-hidden /> {t("privacy_note")}
      </p>
      <p className="flex gap-2">
        <Truck className="mt-px size-3.5 shrink-0" strokeWidth={2} aria-hidden /> {pool.distributor.name}
      </p>
      {pool.chain.contract_url && (
        <a
          href={pool.chain.contract_url}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2 text-ink-2 underline-offset-2 transition-colors hover:text-ink hover:underline"
        >
          <ExternalLink className="size-3.5 shrink-0" strokeWidth={2} aria-hidden />
          <span className="font-mono text-[12px]">
            Escrow {shortHash(pool.chain.contract_address, 8)} · pool {shortHash(pool.chain.pool_id_hex, 8)}
          </span>
        </a>
      )}
    </section>
  );

  return (
    <div className={desktop ? undefined : "pb-4"}>
      <MHeader back title={pool.sku.name} subtitle={pool.distributor.name} />

      {desktop ? (
        // Desktop: pool story on the left, a sticky "your order / join" panel on the right (stacks in phone order below lg).
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_1fr]">
          <div className="space-y-5 lg:col-start-1 lg:row-start-1">
            <Rise i={0}>{hero}</Rise>
            {banners}
            {funded && <FlashDealCard poolId={pool.id} skuId={pool.sku.id} skuName={pool.sku.name} />}
            <Rise i={1}>{price}</Rise>
          </div>
          <aside className="space-y-5 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            {why && <Rise i={1}>{why}</Rise>}
            {myOrder && <Rise i={2}>{myOrder}</Rise>}
            {joinPanel && <Rise i={2}>{joinPanel}</Rise>}
            {!why && !myOrder && !joinPanel && footer}
          </aside>
          <div className="space-y-5 self-start lg:col-start-1 lg:row-start-2">
            {activity && <Rise i={3}>{activity}</Rise>}
            {(why || myOrder || joinPanel) && footer}
          </div>
        </div>
      ) : (
        <div className="space-y-3.5 px-4">
          <Rise i={0}>{hero}</Rise>
          {banners}
          {funded && <FlashDealCard poolId={pool.id} skuId={pool.sku.id} skuName={pool.sku.name} />}
          <Rise i={1}>{price}</Rise>
          {why && <Rise i={2}>{why}</Rise>}
          {myOrder && <Rise i={2}>{myOrder}</Rise>}
          {joinPanel && <Rise i={3}>{joinPanel}</Rise>}
          {activity && <Rise i={4}>{activity}</Rise>}
          {footer}
        </div>
      )}

      <Sheet open={!!action} onClose={() => setAction(null)} title={t("confirm_title")}>
        {action && (
          <ConfirmCard
            action={action}
            sku={pool.sku}
            onDone={() => {
              myJoinAt.current = Date.now();
              setCases(null);
            }}
            onCancel={() => setAction(null)}
          />
        )}
        {action && (
          <Button variant="ghost" size="md" className="mx-auto mt-3 flex" onClick={() => setAction(null)}>
            {t("done")}
          </Button>
        )}
      </Sheet>
    </div>
  );
}

function StatusPill({ pool }: { pool: Pool }) {
  const { t, tx } = useLang();
  const map = {
    open: { c: "bg-brand-soft text-brand-ink", l: `−${pct(pool.disc_bps)} ${tx("scheme", "scheme")}` },
    funded: { c: "bg-ok-soft text-ok", l: t("funded") },
    settled: { c: "bg-ok-soft text-ok", l: t("settled") },
    failed: { c: "bg-surface-2 text-ink-3", l: t("failed") },
    draft: { c: "bg-surface-2 text-ink-3", l: tx("Draft", "ड्राफ़्ट") },
  }[pool.status];
  return (
    <motion.span
      key={pool.status}
      initial={{ scale: 0.92, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={SPRING}
      className={cn("tabular inline-flex h-7 shrink-0 items-center rounded-full px-3 text-[12.5px] font-semibold", map.c)}
    >
      {map.l}
    </motion.span>
  );
}

function Stat({ label, value, ok }: { label: string; value: string; ok?: boolean }) {
  return (
    <div className="rounded-2xl bg-surface-2 px-3.5 py-3">
      <p className="text-[12px] text-ink-3">{label}</p>
      <p className={cn("tabular mt-0.5 text-[15.5px] font-semibold tracking-[-0.01em]", ok ? "text-ok" : "text-ink")}>{value}</p>
    </div>
  );
}

function OfferStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface/80 px-2 py-2.5">
      <p className="tabular text-[15px] font-semibold tracking-[-0.01em] text-ink">{value}</p>
      <p className="mt-0.5 text-[11.5px] text-ink-3">{label}</p>
    </div>
  );
}

function DeliveryChip({ status }: { status: DeliveryStatus | null }) {
  const { tx } = useLang();
  if (!status) return null;
  const m = {
    pending: { c: "bg-warn-soft text-warn", l: tx("Delivery pending", "Delivery बाकी") },
    delivered: { c: "bg-ok-soft text-ok", l: tx("Delivered", "Delivered") },
    refunded: { c: "bg-surface-2 text-ink-3", l: tx("Refunded", "Refund हुआ") },
  }[status];
  return <span className={cn("inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-semibold", m.c)}>{m.l}</span>;
}
