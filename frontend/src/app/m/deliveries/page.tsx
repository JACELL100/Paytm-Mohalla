"use client";

import Link from "next/link";
import { ScanLine, ShieldCheck } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/format";
import { MHeader } from "@/components/merchant/MHeader";
import { useMerchantLayout } from "@/lib/merchant-view";
import { VoucherList } from "@/components/delivery/MerchantVouchers";

const T = {
  title: { hi: "डिलीवरी", en: "Deliveries" },
  sub: { hi: "हर डिलीवरी QR Sepolia पर दर्ज है — नकली QR पकड़ में आ जाता है", en: "Every delivery QR is anchored on Sepolia — a forged QR is caught instantly" },
  pending: { hi: "आपके लिए डिलीवरी QR", en: "Delivery QRs for you" },
  history: { hi: "पिछली डिलीवरी", en: "Past deliveries" },
  scan: { hi: "QR स्कैन करें", en: "Scan a QR" },
};

export default function DeliveriesPage() {
  const { lang } = useLang();
  const desktop = useMerchantLayout() === "desktop";
  const hi = lang === "hi" ? "lang-hi" : undefined;
  return (
    <div>
      <MHeader title={<span className={hi}>{T.title[lang]}</span>} back />
      <div className={desktop ? "mx-auto max-w-[760px]" : "px-4"}>
        <p className={cn("flex items-start gap-2 rounded-2xl bg-ok-soft px-3.5 py-3 text-[13px] text-ink-2", hi)}>
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-ok" /> {T.sub[lang]}
        </p>
        <Link href="/m/scan" className="mt-4 flex h-14 items-center justify-center gap-2 rounded-2xl bg-navy text-[16px] font-semibold text-white shadow-[0_8px_20px_-8px_rgba(0,46,110,0.6)] dark:bg-brand dark:text-[#00142e]">
          <ScanLine className="size-5" /> <span className={hi}>{T.scan[lang]}</span>
        </Link>
        <section className="mt-6">
          <h2 className={cn("mb-2.5 px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3", hi)}>{T.pending[lang]}</h2>
          <VoucherList status="pending" lang={lang} />
        </section>
        <section className="mt-6">
          <h2 className={cn("mb-2.5 px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3", hi)}>{T.history[lang]}</h2>
          <VoucherList status="all" lang={lang} />
        </section>
      </div>
    </div>
  );
}
