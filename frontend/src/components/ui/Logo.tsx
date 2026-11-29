import { cn } from "@/lib/format";

/**
 * Mohalla emblem: twin architectural kirana awnings forming an "M" crown
 * perched above an electric-cyan Soundbox acoustic core.
 */
export function LogoMark({ className, size = 28 }: { className?: string; size?: number }) {
  return (
    <img
      src="/art/mohalla-logo.png"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      className={cn(
        "shrink-0 select-none object-contain drop-shadow-[0_4px_10px_rgba(0,186,242,0.28)]",
        className,
      )}
      style={{ width: size, height: size }}
    />
  );
}

export function Logo({
  className,
  size = 28,
  wordmark = true,
  paytmPrefix = false,
  tone = "auto",
}: {
  className?: string;
  size?: number;
  wordmark?: boolean;
  paytmPrefix?: boolean;
  tone?: "auto" | "light";
}) {
  const light = tone === "light";
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark size={size} />
      {wordmark && (
        <span
          className="font-display inline-flex items-baseline gap-1.5 tracking-[-0.03em]"
          style={{ fontSize: Math.max(15, Math.round(size * 0.6)) }}
        >
          {paytmPrefix && (
            <span className="font-bold">
              <span className={light ? "text-white" : "text-navy dark:text-white"}>Pay</span>
              <span className="text-brand">tm</span>
            </span>
          )}
          <span className={cn("font-semibold", light ? "text-white/95" : "text-ink")}>Mohalla</span>
        </span>
      )}
    </span>
  );
}
