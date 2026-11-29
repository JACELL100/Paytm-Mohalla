"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { clearDevToken, getToken, homeFor, signOut } from "@/lib/auth";
import { setMockFlag } from "@/lib/config";
import { clearQueries, useQuery } from "@/lib/query";
import { useLang } from "@/lib/i18n";
import type { MeResponse, Role } from "@/lib/types";

const ROLE_NAME: Record<Role, string> = { merchant: "a merchant", distributor: "a distributor", ops: "a Paytm ops" };

const MeCtx = createContext<MeResponse | null>(null);
export const useMe = () => useContext(MeCtx);

/**
 * Guards an area (/m, /d, /ops): needs a token, a profile with the right role,
 * else routes to /login, /onboarding or the user's own home.
 */
export function RoleGate({ role, children, fallback }: { role: Role; children: React.ReactNode; fallback?: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { tx } = useLang();
  const [hasToken, setHasToken] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    getToken().then((t) => {
      if (!alive) return;
      if (!t) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      setHasToken(!!t);
    });
    return () => {
      alive = false;
    };
  }, [router, pathname]);

  const me = useQuery<MeResponse>(hasToken ? `me:${role}` : null, api.me, { staleMs: 30000 });

  useEffect(() => {
    if (me.error instanceof ApiError && me.error.status === 401) {
      clearDevToken(role);
      clearQueries(); // else the cached 401 sends us straight back to /login after /login signs us in again
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
    if (me.data) {
      const r = me.data.profile.role;
      if (!r) router.replace("/onboarding");
    }
  }, [me.data, me.error, role, router, pathname]);

  if (!me.data && me.error && !(me.error instanceof ApiError && me.error.status === 401)) {
    return (
      <div className="grid min-h-[60vh] place-items-center p-8 text-center">
        <div className="surface-card max-w-sm px-7 py-8">
          <p className="text-[17px] font-semibold tracking-[-0.015em] text-ink">{tx("Can’t load your profile", "आपकी profile नहीं खुली")}</p>
          <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">{me.error instanceof Error ? me.error.message : tx("Server unreachable", "Server से संपर्क नहीं")}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button onClick={() => void me.refresh()} className="press h-10 rounded-full bg-navy px-5 text-sm font-medium text-white hover:bg-navy-2">
              {tx("Try again", "फिर कोशिश करें")}
            </button>
            <button
              onClick={() => {
                setMockFlag(true);
                window.location.reload();
              }}
              className="press h-10 rounded-full bg-surface-2 px-5 text-sm font-medium text-ink hairline"
            >
              {tx("Use offline demo", "ऑफ़लाइन डेमो")}
            </button>
          </div>
        </div>
      </div>
    );
  }
  const signedInAs = me.data?.profile.role;
  if (me.data && signedInAs && signedInAs !== role) {
    // Live mode has one Google session per browser, so a merchant opening /ops in a new tab lands here.
    // Say so instead of silently bouncing back to their own app (which looks like the page crashed).
    const name = me.data.profile.display_name;
    return (
      <div className="grid min-h-dvh place-items-center bg-bg p-8 text-center">
        <div className="max-w-sm">
          <p className="text-[17px] font-semibold text-ink">This page needs {ROLE_NAME[role]} account</p>
          <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">
            You are signed in{name ? ` as ${name}` : ""}, which is {ROLE_NAME[signedInAs]} account. To keep this app
            open and use both, open this page in a private (incognito) window or another browser profile and sign in
            with {ROLE_NAME[role]} account there.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button onClick={() => router.replace(homeFor(signedInAs))} className="h-10 rounded-full bg-navy px-5 text-sm font-medium text-white">
              Open my app
            </button>
            <button
              onClick={async () => {
                await signOut(role);
                router.replace(`/login?next=${encodeURIComponent(pathname)}`);
              }}
              className="h-10 rounded-full bg-surface-2 px-5 text-sm font-medium text-ink hairline"
            >
              Switch account
            </button>
          </div>
          <p className="mt-3 text-[12px] text-ink-3">Switching signs this browser out of the other tabs too.</p>
        </div>
      </div>
    );
  }
  if (!me.data || signedInAs !== role) return <>{fallback ?? null}</>;
  return <MeCtx.Provider value={me.data}>{children}</MeCtx.Provider>;
}
