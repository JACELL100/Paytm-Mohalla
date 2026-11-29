"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { motion } from "motion/react";
import { ShieldCheck } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { Skeleton } from "@/components/ui/primitives";
import { ApiError } from "@/lib/api";
import { PROBLEM_TEXT, parseVoucherInput } from "@/lib/delivery";
import { useVoucherPoll } from "@/components/delivery/bits";
import { ProblemHero, ProofList, VerifyHero, VoucherFacts, VoucherTimeline } from "@/components/delivery/VoucherProof";
import { ScanAnotherButton } from "@/components/delivery/ScanAnother";

export default function VoucherPage() {
  const params = useParams<{ hash: string }>();
  const raw = decodeURIComponent(String(params?.hash ?? ""));
  const hash = parseVoucherInput(raw);
  const q = useVoucherPoll(hash);
  const v = q.data;
  const err = q.error;
  const notFound = !hash || (err instanceof ApiError && (err.status === 404 || err.status === 422 || err.status === 400));

  return (
    <div className="min-h-dvh bg-[radial-gradient(120%_60%_at_50%_0%,#e6f6ff_0%,var(--bg)_55%)] dark:bg-bg">
      <header className="mx-auto flex max-w-[640px] items-center justify-between px-4 pt-5">
        <Link href="/" aria-label="Mohalla home">
          <Logo size={28} />
        </Link>
        <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface px-3 text-[12.5px] font-medium text-ink-2 hairline shadow-[var(--shadow-soft)]">
          <ShieldCheck className="size-3.5 text-ok" /> Delivery proof
        </span>
      </header>

      <main className="mx-auto max-w-[640px] px-4 pb-16 pt-6">
        {notFound ? (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-[30px] bg-surface px-5 py-8 hairline shadow-[var(--shadow-lift)]">
            <ProblemHero
              title={!hash ? "Not a Mohalla delivery QR" : "Not recorded on Sepolia"}
              titleHi={PROBLEM_TEXT.forged.hi}
              sub={!hash ? "This link doesn’t contain a valid voucher hash." : "No delivery voucher with this hash exists on-chain. The QR may be forged or altered — don’t accept goods against it."}
              subHi={PROBLEM_TEXT.forged.sub_hi}
            />
            {hash && <p className="mt-5 break-all rounded-2xl bg-surface-2 px-3.5 py-3 text-center font-mono text-[11.5px] text-ink-3">{hash}</p>}
          </motion.div>
        ) : !v ? (
          err ? (
            <div className="rounded-[30px] bg-surface px-5 py-8 text-center hairline">
              <p className="text-[16px] font-semibold text-ink">{PROBLEM_TEXT.network.en}</p>
              <p className="mt-1 text-[13.5px] text-ink-2">{err instanceof Error ? err.message : ""}</p>
            </div>
          ) : (
            <div className="space-y-4">
              <Skeleton className="h-[260px] rounded-[30px]" />
              <Skeleton className="h-[220px] rounded-[26px]" />
              <Skeleton className="h-[260px] rounded-[26px]" />
            </div>
          )
        ) : (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }} className="space-y-4">
            <div className="rounded-[30px] bg-surface px-5 pb-6 pt-4 hairline shadow-[var(--shadow-lift)]">
              <VerifyHero v={v} />
            </div>
            <VoucherFacts v={v} />
            <section>
              <h2 className="mb-2.5 px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">Timeline</h2>
              <VoucherTimeline v={v} />
            </section>
            <ProofList v={v} />
          </motion.div>
        )}

        <div className="mt-6 flex flex-col items-center gap-3">
          <ScanAnotherButton className="w-full sm:w-auto" />
          <p className="text-center text-[12px] text-ink-3">
            Mohalla · AI buying co-op for Paytm merchants. Anyone can verify this page against Ethereum Sepolia.
          </p>
        </div>
      </main>
    </div>
  );
}
