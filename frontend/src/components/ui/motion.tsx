"use client";

import { motion, type HTMLMotionProps, type Transition, type Variants } from "motion/react";

/** Shared motion language: quick, damped springs; small offsets; light stagger. */
export const spring: Transition = { type: "spring", stiffness: 380, damping: 34, mass: 0.8 };
export const springSnappy: Transition = { type: "spring", stiffness: 520, damping: 40 };
export const easeOut = [0.16, 1, 0.3, 1] as const;

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: spring },
};

/** Fades and lifts its children in on mount. */
export function Appear({ delay = 0, y = 10, className, children, ...rest }: HTMLMotionProps<"div"> & { delay?: number; y?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring, delay }}
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

/** Container that staggers `StaggerItem` children on mount (or when scrolled into view with `inView`). */
export function Stagger({
  className,
  children,
  gap = 0.05,
  delay = 0,
  inView,
  ...rest
}: HTMLMotionProps<"div"> & { gap?: number; delay?: number; inView?: boolean }) {
  const variants: Variants = { hidden: {}, show: { transition: { staggerChildren: gap, delayChildren: delay } } };
  return (
    <motion.div
      variants={variants}
      initial="hidden"
      {...(inView ? { whileInView: "show", viewport: { once: true, margin: "-10% 0px" } } : { animate: "show" })}
      className={className}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({ className, children, ...rest }: HTMLMotionProps<"div">) {
  return (
    <motion.div variants={fadeUp} className={className} {...rest}>
      {children}
    </motion.div>
  );
}
