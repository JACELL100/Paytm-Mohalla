"use client";

import { cn } from "@/lib/format";
import { animate, useInView, useMotionValue, useReducedMotion, useTransform, motion } from "motion/react";
import { useEffect, useRef } from "react";

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("rounded-[22px] bg-surface shadow-[inset_0_0_0_1px_var(--line),var(--shadow-card)]", className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div className={cn("relative overflow-hidden rounded-2xl bg-surface-2", className)} aria-hidden>
      <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/60 to-transparent dark:via-white/[0.04]" />
    </div>
  );
}

type Tone = "neutral" | "brand" | "ok" | "warn" | "danger" | "navy";
const tones: Record<Tone, string> = {
  neutral: "bg-surface-2 text-ink-2",
  brand: "bg-brand-soft text-brand-ink",
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger",
  navy: "bg-navy text-white",
};

export function Badge({
  tone = "neutral",
  className,
  children,
  dot,
}: {
  tone?: Tone;
  className?: string;
  children: React.ReactNode;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium tracking-[-0.005em]",
        tones[tone],
        className,
      )}
    >
      {dot && (
        <span className="relative flex size-1.5">
          <span className="absolute inset-0 animate-ping rounded-full bg-current opacity-40 [animation-duration:2s]" />
          <span className="relative size-1.5 rounded-full bg-current" />
        </span>
      )}
      {children}
    </span>
  );
}

/** Animated number that springs to new values. `format` renders the displayed value. */
export function NumberTicker({
  value,
  format = (n) => Math.round(n).toLocaleString("en-IN"),
  className,
  duration = 1.1,
  from,
}: {
  value: number;
  format?: (n: number) => string;
  className?: string;
  duration?: number;
  from?: number;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-10% 0px" });
  const mv = useMotionValue(from ?? value);
  const text = useTransform(mv, (v) => format(v));
  useEffect(() => {
    if (!inView) return;
    if (reduce) {
      mv.set(value);
      return;
    }
    const c = animate(mv, value, { duration, ease: [0.16, 1, 0.3, 1] });
    return () => c.stop();
  }, [value, inView, reduce, duration, mv]);
  return (
    <motion.span ref={ref} className={cn("tabular", className)}>
      {text}
    </motion.span>
  );
}

export function Hairline({ className }: { className?: string }) {
  return <div className={cn("h-px w-full bg-line", className)} />;
}

export function SectionTitle({ children, action, className }: { children: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-3 flex items-end justify-between gap-3 px-1", className)}>
      <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">{children}</h2>
      {action}
    </div>
  );
}

/** Muted sentence-case label above a heading or figure. */
export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-[12.5px] font-medium tracking-[-0.005em] text-ink-3", className)}>{children}</p>;
}

export interface SegmentOption<T extends string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  count?: number;
}

/**
 * iOS-style segmented control with a sliding pill (shared-layout animation). Use instead of tab bars.
 * `layoutId` must be unique per control on the page.
 */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  layoutId,
  size = "md",
  className,
  full,
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: SegmentOption<T>[];
  layoutId: string;
  size?: "sm" | "md";
  className?: string;
  full?: boolean;
  ariaLabel?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "relative inline-flex items-center rounded-full bg-surface-2 p-[3px] shadow-[inset_0_0_0_1px_var(--line)]",
        full && "flex w-full",
        className,
      )}
    >
      {options.map((o) => {
        const active = o.value === value;
        const Icon = o.icon;
        return (
          <button
            key={o.value}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative z-10 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium tracking-[-0.01em] transition-colors duration-200",
              size === "sm" ? "h-7 px-3 text-[12.5px]" : "h-8 px-3.5 text-[13.5px]",
              full && "flex-1",
              active ? "text-ink" : "text-ink-3 hover:text-ink-2",
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                className="absolute inset-0 -z-10 rounded-full bg-surface shadow-[0_0.5px_1px_hsl(var(--shadow-color)/0.12),0_2px_8px_-2px_hsl(var(--shadow-color)/0.12)] dark:bg-surface-3"
                transition={{ type: "spring", stiffness: 520, damping: 40 }}
              />
            )}
            {Icon && <Icon className="size-3.5" />}
            {o.label}
            {o.count != null && o.count > 0 && (
              <span className={cn("tabular rounded-full px-1.5 text-[11px] font-semibold", active ? "bg-brand-soft text-brand-ink" : "bg-surface-3 text-ink-3")}>
                {o.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="rounded-md border border-line-strong bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-ink-2">
      {children}
    </kbd>
  );
}
