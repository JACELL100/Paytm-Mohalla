"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useState } from "react";
import { Check, Copy, RefreshCw, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Sheet";
import { toast } from "@/components/ui/Toaster";
import { api, errorMessage } from "@/lib/api";
import { useDemoNow } from "@/lib/clock";
import { inr, mmss } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import { ProductGlyph, stripEmoji } from "@/lib/icons";
import { spring } from "@/components/ui/motion";
import type { DeliveryQr, DistributorOrder, Pool } from "@/lib/types";

export interface QrTarget {
  pool: Pool;
  delivery: DistributorOrder["deliveries"][number];
}

const FEE_BPS = 100;

function Success({ amount }: { amount: number }) {
  const { tx } = useLang();
  const fee = Math.floor((amount * FEE_BPS) / 10000);
  return (
    <motion.div
      key="ok"
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={spring}
      className="flex flex-col items-center py-6 text-center"
    >
      <div className="relative grid size-[132px] place-items-center">
        <motion.span
          className="absolute inset-0 rounded-full bg-ok/15"
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: [0.4, 1.06, 1], opacity: 1 }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        />
        <motion.span
          className="absolute inset-3 rounded-full bg-ok/20"
          initial={{ scale: 0.4 }}
          animate={{ scale: 1 }}
          transition={{ delay: 0.08, type: "spring", stiffness: 300, damping: 26 }}
        />
        <motion.span
          className="relative grid size-20 place-items-center rounded-full bg-ok text-white shadow-[0_10px_24px_-12px_var(--ok)]"
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.15, type: "spring", stiffness: 420, damping: 26 }}
        >
          <svg viewBox="0 0 24 24" className="size-10" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
            <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.35, duration: 0.45 }} />
          </svg>
        </motion.span>
      </div>
      <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="mt-5 text-[14px] font-medium text-ok">
        {tx("Delivery confirmed by the shop", "दुकान ने delivery पक्की की")}
      </motion.p>
      <motion.p
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.38 }}
        className="display mt-1 text-[32px] text-ink tabular"
      >
        {tx("Payment released", "भुगतान जारी")} {inr(amount - fee)}
      </motion.p>
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} className="mt-2 max-w-sm text-[13.5px] text-ink-2">
        {tx("Escrow paid your wallet directly on-chain. Paytm fee", "Escrow ने सीधे chain पर आपके wallet में भुगतान किया। Paytm fee")} {inr(fee)}{" "}
        {tx("(1%) is visible in the same transaction.", "(1%) उसी transaction में दिखती है।")}
      </motion.p>
    </motion.div>
  );
}

export function QrModal({ target, orders, onClose }: { target: QrTarget | null; orders: DistributorOrder[] | undefined; onClose: () => void }) {
  const [qrState, setQrState] = useState<{ key: string; qr: DeliveryQr } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const now = useDemoNow();
  const reduce = useReducedMotion();
  const { tx } = useLang();

  const poolId = target?.pool.id;
  const merchantId = target?.delivery.merchant.id;
  const curKey = `${poolId}:${merchantId}`;
  const qr = qrState?.key === curKey ? qrState.qr : null;

  // QR payload is fetched imperatively (not via the shared query cache) so background refetches never rotate the nonce mid-scan.
  const fetchQr = useCallback(async () => {
    if (!poolId || !merchantId) return;
    const key = `${poolId}:${merchantId}`;
    try {
      const res = await api.dQr(poolId, merchantId);
      setQrState({ key, qr: res });
      setErr(null);
    } catch (e) {
      setErr(errorMessage(e));
    }
  }, [poolId, merchantId]);

  useEffect(() => {
    if (!poolId || !merchantId) return;
    let alive = true;
    api
      .dQr(poolId, merchantId)
      .then((res) => {
        if (!alive) return;
        setQrState({ key: `${poolId}:${merchantId}`, qr: res });
        setErr(null);
      })
      .catch((e) => alive && setErr(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [poolId, merchantId]);

  const refresh = async () => {
    setLoading(true);
    await fetchQr();
    setLoading(false);
  };

  const live = orders
    ?.find((o) => o.pool.id === poolId)
    ?.deliveries.find((d) => d.merchant.id === merchantId);
  const delivered = (live?.status ?? target?.delivery.status) === "delivered";

  useEffect(() => {
    if (!delivered || reduce) return;
    let cancelled = false;
    import("canvas-confetti").then(({ default: confetti }) => {
      if (cancelled) return;
      const opts = { particleCount: 70, spread: 70, startVelocity: 38, ticks: 180, scalar: 0.9, zIndex: 100, colors: ["#12a150", "#2fd176", "#00baf2", "#ffffff"] };
      confetti({ ...opts, origin: { x: 0.38, y: 0.45 }, angle: 60 });
      confetti({ ...opts, origin: { x: 0.62, y: 0.45 }, angle: 120 });
    });
    return () => {
      cancelled = true;
    };
  }, [delivered, reduce]);

  const copy = async () => {
    if (!qr) return;
    try {
      await navigator.clipboard.writeText(qr.qr_payload);
      setCopied(true);
      toast(tx("Delivery code copied", "Delivery code copy हुआ"), { tone: "success", body: tx("Paste it in the merchant's Scan screen", "इसे दुकानदार की Scan screen में paste करें") });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast(tx("Couldn't copy", "Copy नहीं हुआ"), { tone: "error", body: tx("Select the code and copy it manually", "Code चुनकर खुद copy करें") });
    }
  };

  const expiresIn = qr && now ? new Date(qr.expires_at).getTime() - now : null;
  const d = target?.delivery;

  return (
    <Modal open={!!target} onClose={onClose} label={tx("Delivery QR code", "Delivery QR code")} className="max-w-[560px] p-7">
      {target && d && (
        <AnimatePresence mode="wait" initial={false}>
          {delivered ? (
            <Success key="ok" amount={d.amount_paise} />
          ) : (
            <motion.div key="qr" exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.2 }}>
              <p className="eyebrow">{tx("Delivery handover", "Delivery सौंपना")}</p>
              <h2 className="title-tight mt-1 pr-10 text-[24px] text-ink">{stripEmoji(d.merchant.name)}</h2>
              <p className="mt-2 flex items-center gap-2.5 text-[14px] text-ink-2">
                <ProductGlyph category={target.pool.sku.category} className="size-8 rounded-[10px]" />
                <span>
                  {d.cases} {d.cases === 1 ? tx("case", "पेटी") : tx("cases", "पेटी")} {tx("of", "·")} {stripEmoji(target.pool.sku.name)} ·{" "}
                  <span className="font-medium text-ink tabular">{inr(d.amount_paise)}</span>
                </span>
              </p>

              <div className="relative mx-auto mt-6 grid w-fit place-items-center rounded-[24px] bg-white p-5 shadow-[inset_0_0_0_1px_rgba(11,18,32,0.06),var(--shadow-card)]">
                {qr ? (
                  <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.35 }}>
                    <QRCodeSVG value={qr.qr_payload} size={340} level="M" marginSize={2} bgColor="#ffffff" fgColor="#04122b" title="Mohalla delivery QR" />
                  </motion.div>
                ) : err ? (
                  <div className="grid size-[340px] place-items-center p-6 text-center">
                    <div>
                      <p className="text-[14px] font-medium text-[#04122b]">{tx("Couldn’t create the code", "Code नहीं बन पाया")}</p>
                      <p className="mt-1 text-[13px] text-[#4a5468]">{err}</p>
                    </div>
                  </div>
                ) : (
                  <Skeleton className="size-[340px] rounded-xl bg-[#eef1f5]" />
                )}
                {qr && !reduce && (
                  <motion.span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-6 top-0 h-12 bg-gradient-to-b from-transparent via-[#00baf2]/10 to-transparent"
                    initial={{ y: 20 }}
                    animate={{ y: [20, 300, 20] }}
                    transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
                  />
                )}
              </div>

              <div className="mt-5 flex items-center justify-center gap-2 text-[13px] text-ink-2">
                <ScanLine className="size-4 text-brand-ink" />
                {tx("Shopkeeper scans this in Mohalla → Scan", "दुकानदार इसे Mohalla → Scan में scan करें")}
                {expiresIn !== null && (
                  <span className="text-ink-3 tabular">· {tx("expires in", "बचा समय")} {expiresIn > 0 ? mmss(expiresIn) : "—"}</span>
                )}
              </div>

              <div className="mt-5 flex items-stretch gap-2">
                <code className="no-scrollbar flex h-11 min-w-0 flex-1 items-center overflow-x-auto whitespace-nowrap rounded-full bg-surface-2 px-4 font-mono text-[12px] text-ink-2 hairline">
                  {qr?.qr_payload ?? "…"}
                </code>
                <Button variant="primary" size="lg" className="h-11" onClick={copy} disabled={!qr} aria-label={tx("Copy delivery code", "Delivery code copy करें")}>
                  {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                  {copied ? tx("Copied", "Copy हुआ") : tx("Copy", "Copy")}
                </Button>
                <Button variant="outline" size="icon" className="size-11" onClick={() => void refresh()} loading={loading} aria-label={tx("Generate a fresh code", "नया code बनाएँ")}>
                  {!loading && <RefreshCw className="size-4" />}
                </Button>
              </div>
              <p className="mt-3 text-center text-[12px] text-ink-3">{tx("One-time code · HMAC-signed · releases this shop’s escrow only", "एक बार का code · HMAC-signed · सिर्फ़ इस दुकान का escrow जारी करता है")}</p>
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </Modal>
  );
}
