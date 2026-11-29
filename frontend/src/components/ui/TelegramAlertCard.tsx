"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { BellRing, ExternalLink, Send } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { useQuery } from "@/lib/query";
import { toast } from "@/components/ui/Toaster";
import { cn } from "@/lib/format";
import type { TelegramStatus } from "@/lib/types";

export function TelegramAlertCard({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const status = useQuery<TelegramStatus>("telegram:status", api.telegramStatus, { staleMs: 15000 });
  const [sending, setSending] = useState(false);

  const d = status.data;
  const botHandle = d?.bot_username ? `@${d.bot_username}` : "@PaytmMohallaAlertBot";
  const deepLink = d?.deep_link || "https://t.me/PaytmMohallaAlertBot";
  const activeCount = d?.active_subscribers ?? 0;

  const sendTest = async () => {
    setSending(true);
    try {
      const res = await api.telegramTest();
      if (res.ok && res.sent > 0) {
        toast(`Telegram alert sent to ${res.sent} subscriber${res.sent > 1 ? "s" : ""}`, { tone: "success" });
      } else if (res.ok) {
        toast(`Open ${botHandle} & tap Start first to receive alerts`);
      } else {
        toast(res.reason || "Telegram bot not configured", { tone: "error" });
      }
    } catch (e) {
      toast(errorMessage(e), { tone: "error" });
    } finally {
      setSending(false);
    }
  };

  return (
    <motion.div
      whileHover={{ y: -1 }}
      transition={{ duration: 0.2 }}
      className={cn(
        "relative overflow-hidden rounded-[24px] bg-surface p-4 hairline shadow-[var(--shadow-soft)]",
        compact ? "p-3.5" : "p-4 sm:p-5",
        className,
      )}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -right-10 -top-10 size-32 rounded-full bg-[#229ED9]/12 blur-2xl"
      />
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[#229ED9]/12 text-[#229ED9]">
            <Send className="size-4.5 -translate-x-0.5 translate-y-0.5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="truncate text-[14px] font-semibold text-ink">Telegram Alerts</p>
              <span className="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2 py-0.5 text-[10.5px] font-semibold text-ok">
                <span className="size-1.5 rounded-full bg-ok" />
                {activeCount > 0 ? `${activeCount} live` : botHandle}
              </span>
            </div>
            <p className="mt-0.5 truncate text-[12px] text-ink-3">
              Instant Hindi &amp; English alerts for pool fills, escrow &amp; QR payouts
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={sendTest}
            disabled={sending}
            className="inline-flex h-8.5 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-[12px] font-medium text-ink-2 hairline transition hover:bg-surface-3 hover:text-ink disabled:opacity-50"
          >
            <BellRing className="size-3.5" />
            {sending ? "Sending…" : "Test"}
          </button>
          <a
            href={deepLink}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8.5 items-center gap-1.5 rounded-full bg-[#229ED9] px-3.5 text-[12px] font-semibold text-white shadow-[0_6px_16px_-6px_rgba(34,158,217,0.65)] transition hover:brightness-105 active:scale-[0.97]"
          >
            Connect
            <ExternalLink className="size-3" />
          </a>
        </div>
      </div>
    </motion.div>
  );
}
