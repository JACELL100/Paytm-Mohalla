"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ScanLine } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Sheet";
import { parseVoucherInput } from "@/lib/delivery";
import { CameraBox, PasteQr, UploadQr } from "./QrSources";

/** Camera / upload / paste → calls onHash with a normalised voucher hash. */
export function VoucherScanPanel({ onHash, busy }: { onHash: (hash: string) => void; busy?: boolean }) {
  const [err, setErr] = useState<string | null>(null);
  const take = (text: string) => {
    const h = parseVoucherInput(text);
    if (!h) {
      setErr("That isn’t a Mohalla delivery QR. It should be a link ending in /v/0x… or a 64-character hash.");
      return;
    }
    setErr(null);
    onHash(h);
  };
  return (
    <div className="space-y-3">
      <CameraBox onCode={take} paused={busy} className="mx-auto max-w-[360px]" />
      <UploadQr onCode={take} onError={setErr} />
      <PasteQr onCode={take} busy={busy} />
      {err && (
        <p role="alert" className="rounded-2xl bg-danger-soft px-3.5 py-3 text-[13px] text-danger">
          {err}
        </p>
      )}
    </div>
  );
}

/** "Scan another QR" → opens the scanner and navigates to /v/<hash>. */
export function ScanAnotherButton({ className, variant = "outline" }: { className?: string; variant?: "outline" | "primary" | "brand" }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <Button variant={variant} size="lg" className={className} onClick={() => setOpen(true)}>
        <ScanLine className="size-4" /> Scan another QR
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} label="Scan a delivery QR" className="max-h-[92dvh] max-w-[440px] overflow-y-auto p-5">
        <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-brand-ink">Verify a delivery</p>
        <h2 className="mb-4 mt-1 pr-10 text-[20px] font-semibold tracking-[-0.02em] text-ink">Scan another QR</h2>
        {open && (
          <VoucherScanPanel
            onHash={(h) => {
              setOpen(false);
              router.push(`/v/${h}`);
            }}
          />
        )}
      </Modal>
    </>
  );
}
