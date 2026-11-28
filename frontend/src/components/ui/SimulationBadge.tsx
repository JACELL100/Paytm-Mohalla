"use client";

import { FlaskConical } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/format";
import { useQuery } from "@/lib/query";
import type { Health } from "@/lib/types";

/** /health, shared cache key "health" (same as the login page and ops header). */
export function useHealth() {
  return useQuery<Health>("health", api.health, { staleMs: 60000 });
}

/** Live mode = DEMO_MODE off. Undefined while /health loads. */
export function useLiveMode(): boolean | undefined {
  const h = useHealth();
  return h.data ? !h.data.demo_mode : undefined;
}

/** Small amber pill shown whenever the API runs the seeded sandbox (DEMO_MODE=true). */
export function SimulationBadge({ className, compact }: { className?: string; compact?: boolean }) {
  const h = useHealth();
  if (!h.data?.demo_mode) return null;
  return (
    <span
      title="Sandbox: seeded shops and simulated activity. Live mode shows only real sign-ups."
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-warn-soft px-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-warn",
        className,
      )}
    >
      <FlaskConical className="size-3" aria-hidden />
      {compact ? "Sim" : "Simulation"}
    </span>
  );
}
