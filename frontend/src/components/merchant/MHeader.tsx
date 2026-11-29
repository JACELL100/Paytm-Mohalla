"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronLeft, LogOut } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { signOut } from "@/lib/auth";
import { clearQueries } from "@/lib/query";
import { cn } from "@/lib/format";
import { useMerchantLayout } from "@/lib/merchant-view";

export { LangToggle } from "@/components/ui/LangToggle";
import { LangToggle } from "@/components/ui/LangToggle";

export function MHeader({
  title,
  subtitle,
  back,
  right,
  large,
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  back?: boolean;
  right?: React.ReactNode;
  large?: boolean;
}) {
  const router = useRouter();
  const layout = useMerchantLayout();
  const { tx } = useLang();
  const goBack = () => (window.history.length > 1 ? router.back() : router.push("/m"));
  if (layout === "desktop") {
    // Page title row under the desktop top bar (which already holds the language toggle).
    return (
      <header className="mb-8">
        {back && (
          <button
            onClick={goBack}
            className="group mb-5 inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-2 pl-2.5 pr-3.5 text-[13px] font-medium text-ink-2 transition hover:bg-surface-3 hover:text-ink active:scale-[0.97]"
          >
            <ArrowLeft className="size-3.5 transition-transform group-hover:-translate-x-0.5" aria-hidden />
            <span>{tx("Back", "वापस")}</span>
          </button>
        )}
        <div className="flex items-end justify-between gap-4">
          <div className="min-w-0">
            {subtitle && <p className="truncate text-[14px] text-ink-3">{subtitle}</p>}
            {title && (
              <h1 className={cn("mt-1 truncate font-semibold leading-[1.1] tracking-[-0.04em] text-ink", large ? "text-[34px]" : "text-[30px]")}>{title}</h1>
            )}
          </div>
          {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
        </div>
      </header>
    );
  }
  return (
    <header className="flex items-start justify-between gap-3 px-5 pb-3 pt-4">
      <div className="flex min-w-0 items-center gap-2">
        {back && (
          <button
            onClick={goBack}
            aria-label={tx("Back", "वापस")}
            className="-ml-2 grid size-10 shrink-0 place-items-center rounded-full text-ink transition hover:bg-surface-2 active:scale-95"
          >
            <ChevronLeft className="size-6" />
          </button>
        )}
        <div className="min-w-0">
          {subtitle && <p className="truncate text-[13px] text-ink-3">{subtitle}</p>}
          {title && (
            <h1 className={cn("truncate font-semibold tracking-[-0.03em] text-ink", large ? "text-[28px] leading-tight" : "text-[20px] leading-tight")}>{title}</h1>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 pt-1">{right ?? <LangToggle />}</div>
    </header>
  );
}

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      aria-label="Sign out"
      onClick={async () => {
        await signOut("merchant");
        clearQueries();
        router.push("/login");
      }}
      className="grid size-8 place-items-center rounded-full bg-surface-2 text-ink-3 transition hover:text-ink active:scale-95"
    >
      <LogOut className="size-4" />
    </button>
  );
}
