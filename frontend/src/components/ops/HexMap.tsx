"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/primitives";
import { useLang } from "@/lib/i18n";
import type { OpsHex, Pool } from "@/lib/types";

const Inner = dynamic(() => import("./HexMapInner"), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full rounded-none" />,
});

const RAMP = "linear-gradient(90deg, rgb(16,58,128), rgb(0,160,235), rgb(150,240,255))";

export function HexMap({ hexes, pools, dark }: { hexes: OpsHex[] | undefined; pools: Pool[] | undefined; dark: boolean }) {
  const { tx } = useLang();
  const active = (pools ?? []).filter((p) => p.status === "open").length;
  return (
    <div className="relative h-full w-full overflow-hidden">
      {hexes ? <Inner hexes={hexes} pools={pools ?? []} dark={dark} /> : <Skeleton className="h-full w-full rounded-none" />}

      {/* soft vignette so overlays read on any tile */}
      <div className="pointer-events-none absolute inset-0 z-[400] bg-[radial-gradient(120%_90%_at_50%_40%,transparent_55%,var(--bg)_100%)] opacity-70" />

      <div className="pointer-events-none absolute left-5 top-5 z-[500]">
        <div className="pointer-events-auto rounded-[18px] bg-glass-strong px-4 py-3 shadow-[inset_0_0_0_1px_var(--line),var(--shadow-lift)] backdrop-blur-2xl backdrop-saturate-[1.8]">
          <p className="eyebrow">{tx("Live map", "लाइव नक्शा")}</p>
          <p className="mt-0.5 text-[15px] font-semibold tracking-[-0.01em] text-ink">{tx("Marol · Andheri East", "मरोल · अंधेरी पूर्व")}</p>
          <p className="tabular mt-0.5 text-[12.5px] text-ink-2">
            {hexes?.length ?? "—"} {tx("H3 cells", "H3 cells")} · {active} {active === 1 ? tx("open pool", "खुला pool") : tx("open pools", "खुले pools")}
          </p>
        </div>
      </div>

      <div className="pointer-events-none absolute bottom-5 left-5 z-[500]">
        <div className="pointer-events-auto w-[230px] rounded-[18px] bg-glass-strong px-4 py-3 shadow-[inset_0_0_0_1px_var(--line),var(--shadow-lift)] backdrop-blur-2xl backdrop-saturate-[1.8]">
          <p className="eyebrow">{tx("Forecast demand", "अनुमानित मांग")}</p>
          <div className="mt-2 h-2 rounded-full" style={{ background: RAMP }} />
          <div className="mt-1 flex justify-between text-[11px] text-ink-3">
            <span>{tx("Low", "कम")}</span>
            <span>{tx("High", "ज़्यादा")}</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[12px] text-ink-2">
            {[
              ["#22c6ff", "Open"],
              ["#2fd176", "Funded"],
              ["#8790a2", "Settled"],
              ["#ff6369", "Failed"],
            ].map(([c, l]) => (
              <span key={l} className="inline-flex items-center gap-2">
                <span className="size-2.5 rounded-full ring-2 ring-white/80" style={{ background: c }} />
                {l}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
