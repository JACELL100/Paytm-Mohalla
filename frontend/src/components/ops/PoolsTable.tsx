"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { AlertTriangle, PackageCheck, Phone, Users } from "lucide-react";
import { Badge, Skeleton } from "@/components/ui/primitives";
import { Button } from "@/components/ui/Button";
import { cn, inr, mmss, pct } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import { ProductGlyph, stripEmoji } from "@/lib/icons";
import type { Pool } from "@/lib/types";
import { deliverAll, fillJoins } from "./actions";

const STATUS: Record<Pool["status"], { tone: "brand" | "ok" | "neutral" | "danger"; label: string; hi: string }> = {
  open: { tone: "brand", label: "Open", hi: "खुला" },
  funded: { tone: "ok", label: "Funded", hi: "Funded" },
  settled: { tone: "neutral", label: "Settled", hi: "पूरा" },
  failed: { tone: "danger", label: "Failed", hi: "रद्द" },
  draft: { tone: "neutral", label: "Draft", hi: "Draft" },
};

interface RowActions {
  onCall?: (p: Pool) => void;
  onIssue?: (p: Pool) => void;
}

function Row({ p, now, i, onCall, onIssue }: { p: Pool; now: number; i: number } & RowActions) {
  const [busy, setBusy] = useState(false);
  const { tx } = useLang();
  const frac = Math.min(1, p.committed_cases / p.target_cases);
  const left = new Date(p.deadline).getTime() - now;
  const st = STATUS[p.status];
  const act = async (fn: (p: Pool) => Promise<boolean>) => {
    setBusy(true);
    await fn(p);
    setBusy(false);
  };
  return (
    <motion.tr
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 380, damping: 34, delay: Math.min(i, 12) * 0.025 }}
      className="group border-t border-line transition-colors duration-200 hover:bg-surface-2/60"
    >
      <td className="py-3.5 pl-5 pr-3">
        <div className="flex items-center gap-3">
          <ProductGlyph category={p.sku.category} className="size-10 rounded-[14px]" />
          <div className="min-w-0">
            <p className="truncate text-[14px] font-medium tracking-[-0.01em] text-ink">{stripEmoji(p.sku.name)}</p>
            <p className="truncate text-[12.5px] text-ink-3">{stripEmoji(p.distributor.name)}</p>
          </div>
        </div>
      </td>
      <td className="px-3 py-3.5">
        <div className="w-[180px]">
          <div className="flex items-baseline justify-between text-[12.5px]">
            <span className="font-medium text-ink tabular">
              {p.committed_cases}
              <span className="text-ink-3">/{p.target_cases} {tx("cases", "केस")}</span>
            </span>
            <span className="text-ink-3 tabular">{Math.round(frac * 100)}%</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
            <motion.div
              className={cn("h-full rounded-full", p.status === "failed" ? "bg-danger" : frac >= 1 ? "bg-ok" : "bg-brand")}
              initial={false}
              animate={{ width: `${frac * 100}%` }}
              transition={{ type: "spring", stiffness: 120, damping: 22 }}
            />
          </div>
        </div>
      </td>
      <td className="px-3 py-3.5">
        <span className="inline-flex items-center gap-1.5 text-[13px] text-ink-2 tabular">
          <Users className="size-3.5 text-ink-3" />
          {p.member_count}
        </span>
      </td>
      <td className="px-3 py-3.5 text-[13px] tabular">
        <span className="font-medium text-ok">{pct(p.disc_bps)}</span>
        <span className="ml-1.5 text-ink-3">{inr(p.case_price_paise)}/{tx("case", "केस")}</span>
      </td>
      <td className="px-3 py-3.5">
        <Badge tone={st.tone} dot={p.status === "open"}>
          {tx(st.label, st.hi)}
        </Badge>
      </td>
      <td className="px-3 py-3.5 text-[13px] tabular text-ink-2">
        {p.status === "open" ? (now ? (left > 0 ? mmss(left) : tx("Closing…", "बंद हो रहा है…")) : "—") : p.status === "funded" ? tx("Awaiting delivery", "Delivery का इंतज़ार") : "—"}
      </td>
      <td className="py-3.5 pl-3 pr-5 text-right">
        <div className="inline-flex items-center gap-1.5">
        {p.status === "open" && onCall && (
          <Button size="sm" variant="ghost" onClick={() => onCall(p)} aria-label={`Call a shop about ${p.sku.name}`}>
            <Phone className="size-3.5" /> {tx("Call", "Call")}
          </Button>
        )}
        {p.status === "funded" && onIssue && (
          <Button size="sm" variant="ghost" onClick={() => onIssue(p)} aria-label={`Report an issue on ${p.sku.name}`}>
            <AlertTriangle className="size-3.5 text-warn" /> {tx("Issue", "समस्या")}
          </Button>
        )}
        {p.status === "open" && (
          <Button size="sm" variant="outline" loading={busy} onClick={() => act(fillJoins)} aria-label={`Simulate joins for ${p.sku.name}`}>
            <Users className="size-3.5" /> {tx("Fill", "भरें")}
          </Button>
        )}
        {p.status === "funded" && (
          <Button size="sm" variant="outline" loading={busy} onClick={() => act(deliverAll)} aria-label={`Simulate delivery for ${p.sku.name}`}>
            <PackageCheck className="size-3.5" /> {tx("Deliver", "Deliver")}
          </Button>
        )}
        </div>
      </td>
    </motion.tr>
  );
}

export function PoolsTable({ pools, now, onCall, onIssue }: { pools: Pool[] | undefined; now: number } & RowActions) {
  const { tx } = useLang();
  return (
    <div className="surface-card overflow-hidden">
      <div className="flex items-end justify-between gap-4 px-5 pb-4 pt-5">
        <div>
          <p className="text-[17px] font-semibold tracking-[-0.02em] text-ink">{tx("Pools", "Pools")}</p>
          <p className="mt-0.5 text-[13px] text-ink-3">
            {tx("Every pool needs at least 5 shops. Shop identities are never shown to peers.", "हर pool में कम से कम 5 दुकानें। दुकानों की पहचान दूसरों को नहीं दिखती।")}
          </p>
        </div>
        {pools && <span className="shrink-0 text-[13px] text-ink-3 tabular">{tx(`${pools.length} total`, `कुल ${pools.length}`)}</span>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-left">
          <thead>
            <tr className="text-[12px] font-medium text-ink-3">
              <th className="pb-2.5 pl-5 pr-3 font-medium">{tx("Product", "सामान")}</th>
              <th className="px-3 pb-2.5 font-medium">{tx("Progress", "प्रगति")}</th>
              <th className="px-3 pb-2.5 font-medium">{tx("Shops", "दुकानें")}</th>
              <th className="px-3 pb-2.5 font-medium">{tx("Slab", "Slab")}</th>
              <th className="px-3 pb-2.5 font-medium">{tx("Status", "स्थिति")}</th>
              <th className="px-3 pb-2.5 font-medium">{tx("Closes in", "बंद होगा")}</th>
              <th className="pb-2.5 pl-3 pr-5 text-right font-medium">{tx("Actions", "कार्य")}</th>
            </tr>
          </thead>
          <tbody>
            {pools && pools.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-5 pb-10 pt-6 text-center">
                  <p className="text-[14px] font-medium text-ink-2">{tx("No pools yet", "अभी कोई pool नहीं")}</p>
                  <p className="mx-auto mt-1 max-w-md text-[13px] text-ink-3">
                    {tx(
                      "They appear when a distributor starts one from a scheme, or the pool engine finds enough nearby shops.",
                      "Distributor किसी scheme से pool शुरू करे या pool engine को आस-पास काफ़ी दुकानें मिलें, तब यहाँ दिखेंगे।",
                    )}
                  </p>
                </td>
              </tr>
            ) : pools
              ? pools.map((p, i) => <Row key={p.id} p={p} now={now} i={i} onCall={onCall} onIssue={onIssue} />)
              : Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={7} className="px-5 py-2">
                      <Skeleton className="h-12" />
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
