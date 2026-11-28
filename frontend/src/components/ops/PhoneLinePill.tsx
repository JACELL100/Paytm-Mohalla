"use client";

import { AnimatePresence, motion } from "motion/react";
import { BatteryMedium, Phone } from "lucide-react";
import { useState } from "react";
import { Skeleton } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { cn } from "@/lib/format";
import { useQuery } from "@/lib/query";
import type { GatewayStatus } from "@/lib/types";

/** 0..1 or 0..100 → percent */
const pctOf = (v: number) => Math.round(v <= 1 ? v * 100 : v);

/** signal: bars (0..4), percent (0..100) or dBm (negative) → 0..4 bars */
function bars(v: number) {
  if (v < 0) return v >= -85 ? 4 : v >= -95 ? 3 : v >= -105 ? 2 : v >= -115 ? 1 : 0;
  if (v <= 4) return Math.round(v);
  if (v <= 5) return Math.round((v / 5) * 4);
  return Math.round((Math.min(100, v) / 100) * 4);
}

function SignalBars({ level }: { level: number }) {
  return (
    <span className="flex h-3 items-end gap-[2px]" aria-label={`Signal ${level} of 4`}>
      {[1, 2, 3, 4].map((i) => (
        <span key={i} className={cn("w-[3px] rounded-[1px]", i <= level ? "bg-current" : "bg-current opacity-25")} style={{ height: 3 + i * 2 }} />
      ))}
    </span>
  );
}

export function useGateway() {
  return useQuery<GatewayStatus>("ops:gateway", api.gateway, { interval: 5000 });
}

export function PhoneLinePill() {
  const g = useGateway();
  const [hover, setHover] = useState(false);
  const d = g.data;
  if (!d) return g.error ? null : <Skeleton className="h-7 w-36 rounded-full" />;
  const state = d.online && d.phone_connected ? "online" : d.online ? "partial" : "offline";
  const label = state === "online" ? "Phone line online" : state === "partial" ? "Worker online, phone offline" : "Offline";
  const reason = state === "partial" ? d.reason ?? "The Android phone isn't connected to the call worker" : state === "offline" ? d.reason ?? "Call worker is not running" : null;
  const h = d.health;
  return (
    <div className="relative" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <span
        tabIndex={0}
        onFocus={() => setHover(true)}
        onBlur={() => setHover(false)}
        className={cn(
          "inline-flex h-7 items-center gap-2 rounded-full px-3 text-[12px] font-medium hairline outline-none",
          state === "online" ? "bg-ok-soft text-ok" : state === "partial" ? "bg-warn-soft text-warn" : "bg-surface-2 text-ink-3",
        )}
      >
        <span className="relative flex size-1.5">
          {state === "online" && <span className="absolute inset-0 animate-ping rounded-full bg-ok opacity-60" />}
          <span className={cn("relative size-1.5 rounded-full", state === "online" ? "bg-ok" : state === "partial" ? "bg-warn" : "bg-ink-3")} />
        </span>
        <Phone className="size-3.5" />
        <span className="hidden lg:inline">{label}</span>
        <span className="lg:hidden">{state === "online" ? "Line" : state === "partial" ? "Phone off" : "Offline"}</span>
        {state === "offline" && reason && <span className="hidden max-w-[220px] truncate border-l border-current/20 pl-2 font-normal xl:inline">{reason}</span>}
        {state === "online" && h && (
          <span className="hidden items-center gap-2 border-l border-current/20 pl-2 text-ink-2 xl:flex">
            {h.carrier && <span>{h.carrier}{h.network ? ` ${h.network}` : ""}</span>}
            {typeof h.signal === "number" && <SignalBars level={bars(h.signal)} />}
            {typeof h.battery === "number" && (
              <span className="inline-flex items-center gap-1 tabular">
                <BatteryMedium className="size-3.5" />
                {pctOf(h.battery)}%
              </span>
            )}
          </span>
        )}
      </span>
      <AnimatePresence>
        {hover && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, transition: { duration: 0.12 } }}
            className="absolute right-0 top-9 z-[70] w-64 rounded-2xl bg-surface p-3.5 text-[12.5px] shadow-[var(--shadow-lift)] hairline"
          >
            <p className="font-semibold text-ink">{label}</p>
            {reason && <p className="mt-1 text-ink-2">{reason}</p>}
            {state !== "online" && <p className="mt-1 text-ink-3">Calls still queue and are placed as soon as the line is back.</p>}
            {d.device && <p className="mt-2 text-ink-2">Device · {d.device.name ?? d.device.id}</p>}
            {h && (
              <p className="mt-1 text-ink-3">
                {[h.carrier, h.network, typeof h.battery === "number" ? `${pctOf(h.battery)}% battery` : null, typeof h.signal === "number" ? `signal ${bars(h.signal)}/4` : null].filter(Boolean).join(" · ")}
              </p>
            )}
            {d.online && d.audio_ready === false && <p className="mt-1 text-warn">Audio bridge not ready</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
