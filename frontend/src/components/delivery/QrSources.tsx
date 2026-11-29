"use client";

import dynamic from "next/dynamic";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { CameraOff, ClipboardPaste, FileUp, Loader2, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/format";
import type { Lang } from "@/lib/types";

const Scanner = dynamic(() => import("@yudiel/react-qr-scanner").then((m) => m.Scanner), {
  ssr: false,
  loading: () => <div className="absolute inset-0 bg-[#05080f]" />,
});

const T = {
  camera_off: { hi: "कैमरा नहीं मिला — QR की फ़ोटो या PDF अपलोड करें", en: "No camera — upload a photo or PDF of the QR" },
  point: { hi: "Distributor का QR फ़्रेम में रखें", en: "Point at the delivery QR" },
  upload: { hi: "QR की फ़ोटो / PDF अपलोड करें", en: "Upload a photo or PDF of the QR" },
  upload_sub: { hi: "PNG, JPG या delivery slip PDF", en: "PNG, JPG or the delivery-slip PDF" },
  reading: { hi: "QR पढ़ रहे हैं…", en: "Reading the QR…" },
  paste: { hi: "लिंक या hash पेस्ट करें", en: "Paste the link or hash" },
  paste_sub: { hi: "https://…/v/0x… या 0x…", en: "https://…/v/0x… or 0x…" },
  check: { hi: "जाँचें", en: "Verify" },
  paste_btn: { hi: "पेस्ट", en: "Paste" },
  no_qr: { hi: "इस फ़ाइल में QR नहीं मिला। साफ़ फ़ोटो लें या slip की PDF चुनें।", en: "No QR found in that file. Try a sharper photo or the slip PDF." },
  unreadable: { hi: "यह फ़ाइल खुल नहीं पाई।", en: "Couldn't open that file." },
  unsupported: { hi: "सिर्फ़ फ़ोटो या PDF चलेगी।", en: "Only images or PDFs work here." },
};

function useHasCamera() {
  const [has, setHas] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const devs = await navigator.mediaDevices?.enumerateDevices?.();
        if (alive) setHas(!!devs?.some((d) => d.kind === "videoinput"));
      } catch {
        if (alive) setHas(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  return [has, setHas] as const;
}

/** Live camera viewfinder. Emits each new decoded value once. */
export function CameraBox({
  onCode,
  paused,
  lang = "en",
  className,
  hint,
  overlay,
}: {
  onCode: (text: string) => void;
  paused?: boolean;
  lang?: Lang;
  className?: string;
  hint?: React.ReactNode;
  overlay?: React.ReactNode;
}) {
  const [has, setHas] = useHasCamera();
  const last = useRef<{ v: string; at: number } | null>(null);
  const reduce = useReducedMotion();
  const active = !!has && !paused;
  const corner = "absolute size-11 border-white";
  return (
    <div className={cn("relative aspect-square overflow-hidden rounded-[32px] bg-[#05080f] shadow-[var(--shadow-lift)]", className)}>
      {has && (
        <Scanner
          onScan={(codes) => {
            const v = codes[0]?.rawValue;
            if (!v) return;
            const now = Date.now();
            if (last.current && last.current.v === v && now - last.current.at < 4000) return;
            last.current = { v, at: now };
            onCode(v);
          }}
          onError={() => setHas(false)}
          paused={paused}
          constraints={{ facingMode: "environment" }}
          components={{ finder: false, torch: false, onOff: false, zoom: false }}
          sound={false}
          allowMultiple
          scanDelay={1000}
          styles={{ container: { position: "absolute", inset: 0, width: "100%", height: "100%" }, video: { objectFit: "cover", width: "100%", height: "100%" } }}
        />
      )}
      {has === false && (
        <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(circle_at_50%_40%,#10213f,#05080f_70%)] text-center">
          <div className="px-8 text-white/80">
            <CameraOff className="mx-auto size-8 text-white/50" />
            <p className={cn("mt-3 text-[14px]", lang === "hi" && "lang-hi")}>{T.camera_off[lang]}</p>
          </div>
        </div>
      )}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 shadow-[inset_0_0_0_2000px_rgba(3,6,14,0.35)] [mask-image:radial-gradient(circle_at_center,transparent_42%,black_43%)]" />
        <motion.div className="absolute inset-[16%]" animate={reduce ? undefined : { scale: [1, 1.03, 1] }} transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}>
          <span className={cn(corner, "left-0 top-0 rounded-tl-[22px] border-l-[3px] border-t-[3px]")} />
          <span className={cn(corner, "right-0 top-0 rounded-tr-[22px] border-r-[3px] border-t-[3px]")} />
          <span className={cn(corner, "bottom-0 left-0 rounded-bl-[22px] border-b-[3px] border-l-[3px]")} />
          <span className={cn(corner, "bottom-0 right-0 rounded-br-[22px] border-b-[3px] border-r-[3px]")} />
          {active && !reduce && (
            <motion.span
              className="absolute inset-x-3 h-16 bg-[linear-gradient(180deg,transparent,rgba(34,198,255,0.35),transparent)]"
              initial={{ top: "-10%" }}
              animate={{ top: ["-10%", "85%", "-10%"] }}
              transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
            >
              <span className="absolute inset-x-0 top-1/2 h-[2px] rounded-full bg-[#22C6FF] shadow-[0_0_12px_2px_rgba(34,198,255,0.8)]" />
            </motion.span>
          )}
        </motion.div>
      </div>
      {overlay}
      {has !== false && (
        <p className={cn("absolute inset-x-0 bottom-5 flex items-center justify-center gap-1.5 text-center text-[13px] font-medium text-white/85", lang === "hi" && "lang-hi")}>
          <ScanLine className="size-4" aria-hidden /> {hint ?? T.point[lang]}
        </p>
      )}
    </div>
  );
}

/** "Upload a photo / PDF of the QR" row. Decoders load only when a file is picked. */
export function UploadQr({ onCode, onError, lang = "en", className }: { onCode: (text: string) => void; onError: (msg: string) => void; lang?: Lang; className?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const { decodeQrFile, QrDecodeError } = await import("@/lib/qr-decode");
      try {
        onCode(await decodeQrFile(f));
      } catch (e) {
        onError(e instanceof QrDecodeError ? T[e.reason][lang] : T.unreadable[lang]);
      }
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  };
  return (
    <div className={className}>
      <input
        ref={ref}
        type="file"
        accept="image/*,application/pdf,.pdf"
        className="sr-only"
        aria-label={T.upload[lang]}
        data-testid="qr-upload"
        onChange={(e) => void pick(e.target.files?.[0])}
      />
      <button
        type="button"
        onClick={() => ref.current?.click()}
        disabled={busy}
        className="flex w-full items-center gap-3 rounded-[22px] bg-surface p-4 text-left hairline shadow-[var(--shadow-soft)] transition hover:bg-surface-2/60 disabled:opacity-70"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-ink">
          {busy ? <Loader2 className="size-[18px] animate-spin" /> : <FileUp className="size-[18px]" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block text-[15px] font-semibold text-ink", lang === "hi" && "lang-hi")}>{busy ? T.reading[lang] : T.upload[lang]}</span>
          <span className={cn("block text-[12.5px] text-ink-3", lang === "hi" && "lang-hi")}>{T.upload_sub[lang]}</span>
        </span>
      </button>
    </div>
  );
}

/** Paste the voucher URL or hash. */
export function PasteQr({ onCode, lang = "en", busy, className, defaultOpen }: { onCode: (text: string) => void; lang?: Lang; busy?: boolean; className?: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(!!defaultOpen);
  const [code, setCode] = useState("");
  return (
    <div className={cn("rounded-[22px] bg-surface p-4 hairline shadow-[var(--shadow-soft)]", className)}>
      <button type="button" onClick={() => setOpen((p) => !p)} aria-expanded={open} className="flex w-full items-center gap-3 text-left">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-surface-2 text-ink-2">
          <ClipboardPaste className="size-[18px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block text-[15px] font-semibold text-ink", lang === "hi" && "lang-hi")}>{T.paste[lang]}</span>
          <span className="block truncate font-mono text-[12px] text-ink-3">{T.paste_sub[lang]}</span>
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.form
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim()) onCode(code.trim());
            }}
          >
            <label htmlFor="voucher-code" className="sr-only">
              {T.paste[lang]}
            </label>
            <textarea
              id="voucher-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              rows={2}
              placeholder="https://paytm-mohalla.vercel.app/v/0x…"
              className="mt-3 w-full resize-none rounded-2xl bg-surface-2 p-3 font-mono text-[12px] text-ink outline-none focus:shadow-[0_0_0_3px_var(--brand-soft)]"
            />
            <div className="mt-2 flex gap-2">
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={async () => {
                  try {
                    setCode(await navigator.clipboard.readText());
                  } catch {
                    /* clipboard blocked: paste manually */
                  }
                }}
              >
                <ClipboardPaste className="size-4" /> <span className={lang === "hi" ? "lang-hi" : undefined}>{T.paste_btn[lang]}</span>
              </Button>
              <Button type="submit" size="md" className="flex-1" loading={busy} disabled={!code.trim()}>
                <span className={lang === "hi" ? "lang-hi" : undefined}>{T.check[lang]}</span>
              </Button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}
