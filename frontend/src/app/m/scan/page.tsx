"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, ExternalLink, ListChecks, ShieldCheck } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { invalidate } from "@/lib/query";
import { useLang } from "@/lib/i18n";
import { cn, inr } from "@/lib/format";
import { MHeader } from "@/components/merchant/MHeader";
import { Rise, SectionHeader, SPRING, TrustRing } from "@/components/merchant/bits";
import { ProductGlyph } from "@/lib/icons";
import { SuccessCheck } from "@/components/merchant/ConfirmCard";
import { Button } from "@/components/ui/Button";
import { Card, NumberTicker } from "@/components/ui/primitives";
import { TxBadge } from "@/components/ui/TxBadge";
import { toast } from "@/components/ui/Toaster";
import { useMe } from "@/components/RoleGate";
import { useMerchantLayout } from "@/lib/merchant-view";
import { isLegacyPayload, parseVoucherInput } from "@/lib/delivery";
import { CameraBox, PasteQr, UploadQr } from "@/components/delivery/QrSources";
import { VoucherDecisionFlow } from "@/components/delivery/MerchantFlow";
import { VoucherList } from "@/components/delivery/MerchantVouchers";
import type { DeliveryConfirmResponse } from "@/lib/types";

const S = {
  bad: { hi: "यह Mohalla का डिलीवरी QR नहीं है", en: "That isn’t a Mohalla delivery QR" },
  pending: { hi: "आने वाले डिलीवरी QR", en: "Delivery QRs waiting for you" },
  pending_sub: { hi: "माल दुकान पर आए तब स्कैन करें", en: "Scan when the stock reaches your shop" },
  all: { hi: "सभी डिलीवरी", en: "All deliveries" },
  upload_fail: { hi: "QR नहीं पढ़ पाए", en: "Couldn't read the QR" },
};

export default function ScanPage() {
  const { lang, t, tx } = useLang();
  const me = useMe();
  const desktop = useMerchantLayout() === "desktop";
  const [qr, setQr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [legacy, setLegacy] = useState<DeliveryConfirmResponse | null>(null);

  const take = async (raw: string) => {
    const v = raw.trim();
    if (!v || busy || qr) return;
    if (isLegacyPayload(v)) {
      // Old off-chain QR (still issued by the legacy endpoint): confirm as before.
      setBusy(true);
      try {
        const r = await api.confirmDelivery(v);
        setLegacy(r);
        void invalidate("m:");
      } catch (e) {
        toast(tx("Couldn't verify the code", "Code verify नहीं हुआ"), { body: errorMessage(e), tone: "error" });
      } finally {
        setBusy(false);
      }
      return;
    }
    const hash = parseVoucherInput(v);
    if (!hash) {
      toast(S.bad[lang], { tone: "error" });
      return;
    }
    setQr(v);
  };
  const reset = () => {
    setQr(null);
    setLegacy(null);
  };

  return (
    <div>
      <MHeader title={t("scan_title")} subtitle={tx("Confirm the delivery to release payment", "Delivery पक्की करें, भुगतान जारी होगा")} />
      <div className={desktop ? "mx-auto max-w-[960px]" : "px-4"}>
        <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-2xl bg-surface-2 p-1 text-[12.5px] font-semibold">
          <span className="grid h-9 place-items-center rounded-xl bg-surface text-ink shadow-[var(--shadow-soft)]">
            {lang === "hi" ? "डिलीवरी QR" : "Delivery QR"}
          </span>
          <Link
            href="/m/bills"
            className="grid h-9 place-items-center rounded-xl text-ink-3 transition hover:text-ink"
          >
            {lang === "hi" ? "बिल स्कैन AI" : "Snap-a-Bill AI"}
          </Link>
        </div>
        <AnimatePresence mode="wait">
          {legacy ? (
            <Success key="ok" r={legacy} onAgain={reset} desktop={desktop} />
          ) : qr ? (
            <motion.div
              key="flow"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={SPRING}
              className={desktop ? "mx-auto max-w-[560px]" : undefined}
            >
              <VoucherDecisionFlow qr={qr} lang={lang} onReset={reset} myMerchantId={me?.merchant?.id ?? null} />
            </motion.div>
          ) : (
            <motion.div
              key="scan"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={SPRING}
              className={desktop ? "grid items-start gap-6 md:grid-cols-2" : undefined}
            >
              <CameraBox
                onCode={(c) => void take(c)}
                paused={busy}
                lang={lang}
                hint={t("scan_sub")}
                overlay={
                  busy ? (
                    <div className="absolute inset-0 grid place-items-center bg-black/40 backdrop-blur-sm">
                      <span className="size-10 animate-spin rounded-full border-[3px] border-white/30 border-t-white" />
                    </div>
                  ) : null
                }
              />
              <div className={cn("space-y-3", desktop ? "min-w-0" : "mt-4")}>
                <UploadQr lang={lang} onCode={(c) => void take(c)} onError={(m) => toast(S.upload_fail[lang], { body: m, tone: "error" })} />
                <PasteQr lang={lang} busy={busy} onCode={(c) => void take(c)} />
                <section className="pt-4">
                  <SectionHeader
                    title={S.pending[lang]}
                    sub={S.pending_sub[lang]}
                    action={
                      <Link
                        href="/m/deliveries"
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-[12.5px] font-medium text-ink-2 transition-colors hover:bg-surface-3 hover:text-ink"
                      >
                        <ListChecks className="size-3.5" aria-hidden /> {S.all[lang]}
                      </Link>
                    }
                  />
                  <VoucherList status="pending" lang={lang} />
                </section>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Success({ r, onAgain, desktop }: { r: DeliveryConfirmResponse; onAgain: () => void; desktop?: boolean }) {
  const { lang, t } = useLang();
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={SPRING}
      className={cn("flex flex-col items-center pt-4 text-center", desktop && "mx-auto max-w-[560px]")}
    >
      <SuccessCheck size={84} />
      <h2 className="mt-5 text-[28px] font-semibold tracking-[-0.035em] text-ink">{t("delivery_confirmed")}</h2>
      <p className="mt-1 flex items-center gap-2 text-[14px] text-ink-2">
        <ProductGlyph category={r.pool.sku.category} className="size-6 rounded-lg" />
        <span>
          {r.pool.sku.name} · <span className="tabular">{r.pool.mine?.committed_cases ?? ""}</span> {t("cases")}
        </span>
      </p>

      <Rise i={2} className="mt-7 w-full">
      <Card className="w-full p-5 text-left">
        <p className="text-[12.5px] font-medium text-ink-3">{t("paid_to_distributor")}</p>
        <p className="mt-1.5 text-[36px] font-semibold leading-none tracking-[-0.04em] text-ink">
          <NumberTicker value={r.payout_paise} from={0} format={(v) => inr(v)} />
        </p>
        <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[14px]">
          <span className="text-ink-2">{t("paytm_fee")}</span>
          <span className="tabular font-medium text-ink">{inr(r.fee_paise, { paise: true })}</span>
        </div>
        <TxBadge tx={r.tx} lang={lang} className="mt-4" />
        {r.attestation_url && (
          <a href={r.attestation_url} target="_blank" rel="noreferrer" className="mt-3 flex items-center justify-between rounded-2xl bg-surface-2 px-3.5 py-3 text-[14px] font-medium text-ink transition hover:bg-surface-3">
            <span className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-ok" strokeWidth={1.9} /> {t("attestation")}
            </span>
            <ExternalLink className="size-4 text-ink-3" />
          </a>
        )}
      </Card>
      </Rise>

      <Rise i={3} className="mt-3 w-full">
      <Link
        href="/m/trust"
        className="group flex w-full items-center gap-4 rounded-3xl bg-surface p-4 text-left hairline shadow-[var(--shadow-soft)] transition-shadow hover:shadow-[var(--shadow-lift)]"
      >
        <TrustRing score={r.trust.score} from={r.trust.score - r.trust.delta} size={72} stroke={6}>
          <span className="tabular text-[17px] font-semibold tracking-[-0.02em] text-ink">
            <NumberTicker value={r.trust.score} from={r.trust.score - r.trust.delta} duration={1.6} />
          </span>
        </TrustRing>
        <div className="flex-1">
          <p className="text-[13px] font-medium text-ink-3">{t("trust_up")}</p>
          <motion.p
            initial={{ y: 10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ ...SPRING, delay: 0.6 }}
            className="tabular text-[24px] font-semibold tracking-[-0.03em] text-ok"
          >
            +{r.trust.delta}
          </motion.p>
        </div>
        <ArrowRight className="size-4 text-ink-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
      </Rise>

      <div className="mt-6 grid w-full grid-cols-2 gap-2.5">
        <Button variant="secondary" size="lg" onClick={onAgain}>
          {t("scan_again")}
        </Button>
        <Link
          href="/m"
          className="inline-flex h-12 items-center justify-center rounded-full bg-navy text-[15px] font-medium text-white transition-colors hover:bg-navy-2 active:scale-[0.98] dark:bg-brand dark:text-[#00142e]"
        >
          {t("done")}
        </Link>
      </div>
    </motion.div>
  );
}
