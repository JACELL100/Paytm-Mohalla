"use client";

import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/format";
import { useMerchantLayout } from "@/lib/merchant-view";
import { OverlayPortal } from "./OverlayPortal";

/**
 * Bottom sheet (mobile), rendered into the merchant overlay layer (`#m-overlay`) so it stays in the phone frame.
 * Only used under /m: in the merchant desktop layout (full-viewport overlay) it becomes a centred dialog.
 */
export function Sheet({
  open,
  onClose,
  children,
  title,
  className,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: React.ReactNode;
  className?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  const layout = useMerchantLayout();
  const path = usePathname() ?? "";
  const desktop = layout === "desktop" && (path === "/m" || path.startsWith("/m/"));
  if (desktop) {
    return (
      <OverlayPortal>
        <AnimatePresence>
          {open && (
            <div className="pointer-events-auto absolute inset-0 z-[60] flex items-center justify-center p-6" role="dialog" aria-modal="true">
              <motion.button
                aria-label="Close"
                className="absolute inset-0 cursor-default bg-[#020611]/40 backdrop-blur-[6px]"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={onClose}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.97, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.98, y: 6, transition: { duration: 0.16 } }}
                transition={{ type: "spring", stiffness: 420, damping: 36 }}
                className={cn(
                  "relative z-10 max-h-[min(88dvh,820px)] w-full max-w-[480px] overflow-y-auto rounded-[26px] bg-surface px-6 pb-7 pt-5 shadow-[inset_0_0_0_1px_var(--line),var(--shadow-float)]",
                  className,
                )}
              >
                <button
                  onClick={onClose}
                  aria-label="Close"
                  className="absolute right-4 top-4 z-10 grid size-9 place-items-center rounded-full text-ink-3 transition hover:bg-surface-2 hover:text-ink"
                >
                  <X className="size-[18px]" />
                </button>
                {title ? <div className="mb-4 pr-10 text-[19px] font-semibold tracking-[-0.02em] text-ink">{title}</div> : <div className="h-6" />}
                {children}
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </OverlayPortal>
    );
  }
  return (
    <OverlayPortal>
    <AnimatePresence>
      {open && (
        <div className="pointer-events-auto absolute inset-0 z-[60] flex items-end" role="dialog" aria-modal="true">
          <motion.button
            aria-label="Close"
            className="absolute inset-0 bg-[#020611]/35 backdrop-blur-[3px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 400, damping: 40 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 110 || info.velocity.y > 600) onClose();
            }}
            className={cn(
              "relative z-10 max-h-[92%] w-full overflow-y-auto rounded-t-[28px] bg-surface px-5 pb-8 pt-3 shadow-[var(--shadow-float)]",
              className,
            )}
          >
            <div className="mx-auto mb-3 h-[5px] w-9 rounded-full bg-ink/15" />
            {title && <div className="mb-4 text-[19px] font-semibold tracking-[-0.02em] text-ink">{title}</div>}
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
    </OverlayPortal>
  );
}

/** Centered modal for desktop screens. */
export function Modal({
  open,
  onClose,
  children,
  className,
  label,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  label?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[1250] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={label}>
          <motion.div
            className="absolute inset-0 bg-[#020611]/45 backdrop-blur-[6px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 6, transition: { duration: 0.16 } }}
            transition={{ type: "spring", stiffness: 420, damping: 36 }}
            className={cn(
              "relative z-10 w-full max-w-lg rounded-[26px] bg-surface p-6 shadow-[inset_0_0_0_1px_var(--line),var(--shadow-float)]",
              className,
            )}
          >
            <button
              onClick={onClose}
              aria-label="Close"
              className="absolute right-4 top-4 grid size-9 place-items-center rounded-full text-ink-3 transition hover:bg-surface-2 hover:text-ink"
            >
              <X className="size-[18px]" />
            </button>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
