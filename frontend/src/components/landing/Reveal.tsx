"use client";

import { motion, type HTMLMotionProps } from "motion/react";
import { spring } from "@/components/ui/motion";

/** Fade-and-rise once when scrolled into view. */
export function Reveal({
  delay = 0,
  y = 14,
  children,
  ...rest
}: HTMLMotionProps<"div"> & { delay?: number; y?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -12% 0px" }}
      transition={{ ...spring, delay }}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

/** Section label: sentence case, the one accent colour, no shouting. */
export function Eyebrow({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <p className={`text-[15px] font-semibold tracking-[-0.01em] text-brand-ink ${className}`}>{children}</p>;
}

/** Large section headline with a muted continuation. */
export function SectionHeading({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <h2 className={`display mt-3 text-[34px] text-ink sm:text-[48px] ${className}`}>
      {children}
    </h2>
  );
}

/** Card entrance used by the landing grids: small lift, light stagger. */
export const cardIn = (i: number) =>
  ({
    initial: { opacity: 0, y: 16 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, margin: "0px 0px -10% 0px" },
    transition: { ...spring, delay: i * 0.06 },
  }) as const;
