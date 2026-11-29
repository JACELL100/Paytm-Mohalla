"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, LayoutDashboard, Store, Truck, WifiOff, Mail, Lock, Loader2 } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { getSupabaseToken, homeFor, setDevToken } from "@/lib/auth";
import { getSupabase } from "@/lib/supabase";
import { SUPABASE_ENABLED, mocksEnabled, setMockFlag } from "@/lib/config";
import { clearQueries, useQuery } from "@/lib/query";
import { cn } from "@/lib/format";
import { Logo } from "@/components/ui/Logo";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/primitives";
import { Toaster, toast } from "@/components/ui/Toaster";
import { newMockUserToken } from "@/lib/mock/flags";
import type { DemoAccount, Health, Role } from "@/lib/types";

const roleMeta: Record<Role, { icon: typeof Store; tint: string; ring: string; label: string; area: string }> = {
  merchant: { icon: Store, tint: "from-[#22C6FF] to-[#0A6BD6]", ring: "group-hover:shadow-[0_0_0_4px_rgba(0,186,242,0.18)]", label: "Merchant", area: "Phone app · हिंदी" },
  distributor: { icon: Truck, tint: "from-[#34D399] to-[#0E8F57]", ring: "group-hover:shadow-[0_0_0_4px_rgba(18,161,80,0.18)]", label: "Distributor", area: "Orders & delivery QR" },
  ops: { icon: LayoutDashboard, tint: "from-[#3D5AFE] to-[#002E6E]", ring: "group-hover:shadow-[0_0_0_4px_rgba(0,46,110,0.2)]", label: "Paytm Ops", area: "Command centre" },
};

function nextParam(): string | null {
  if (typeof window === "undefined") return null;
  const n = new URLSearchParams(window.location.search).get("next");
  return n && n.startsWith("/") && !n.startsWith("//") ? n : null;
}

const FALLBACK_ACCOUNTS: DemoAccount[] = [
  { token: "dev-merchant", role: "merchant", display_name: "Ramesh Gupta", subtitle: "Ramesh General Store · kirana · Marol" },
  { token: "dev-distributor", role: "distributor", display_name: "Shree Ganesh Distributors", subtitle: "Cold drinks, snacks & dairy · Andheri East" },
  { token: "dev-ops", role: "ops", display_name: "Paytm Ops", subtitle: "Mohalla ops console + Demo Director" },
];

export function LoginView() {
  const router = useRouter();
  const health = useQuery<Health>("health", api.health, { staleMs: 10000 });
  const accounts = useQuery<DemoAccount[]>(health.data?.demo_mode ? "demo-accounts" : null, api.demoAccounts);
  const [busy, setBusy] = useState<string | null>(null);
  const [mocksOn, setMocksOn] = useState(false);
  useEffect(() => {
    setMocksOn(mocksEnabled());
  }, []);
  const supabaseMode = health.data?.auth_mode === "supabase" && SUPABASE_ENABLED;
  const offline = !!health.error && !health.data;

  // Returning from OAuth or already signed in with Supabase → route by role.
  useEffect(() => {
    if (!SUPABASE_ENABLED) return;
    let alive = true;
    (async () => {
      const t = await getSupabaseToken();
      if (!t || !alive) return;
      setBusy("supabase");
      clearQueries(); // drop any cached /me error from the area we were bounced out of
      try {
        const me = await api.me();
        if (alive) router.replace(nextParam() ?? homeFor(me.profile.role));
      } catch (e) {
        if (alive) {
          setBusy(null);
          if (e instanceof Error && /401|expired|invalid/i.test(e.message)) {
            const sb = getSupabase();
            if (sb) await sb.auth.signOut();
          } else {
            toast("Couldn't load your profile", { body: errorMessage(e), tone: "error" });
          }
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [router]);

  const pickDemo = (a: DemoAccount) => {
    setBusy(a.token);
    if (offline) setMockFlag(true);
    setDevToken(a.role, a.token);
    clearQueries();
    const n = nextParam();
    const target = n && n.startsWith(homeFor(a.role)) ? n : homeFor(a.role);
    router.push(target);
  };

  const demoList = health.data?.demo_mode ? (accounts.data ?? []) : offline ? FALLBACK_ACCOUNTS : [];

  return (
    <main className="relative grid min-h-dvh grid-cols-1 lg:grid-cols-[1.05fr_1fr]">
      <Toaster />
      <BrandPanel />
      <section className="relative isolate flex min-h-dvh min-w-0 flex-col overflow-hidden bg-bg px-5 py-6 sm:px-10">
        {/* Subtle alabaster architectural studio backdrop behind sign-in */}
        <img
          src="/art/app-light-bg.webp"
          alt=""
          role="presentation"
          className="pointer-events-none absolute inset-0 -z-20 h-full w-full object-cover opacity-55 dark:opacity-10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_50%_45%,rgba(245,246,248,0.88)_0%,rgba(245,246,248,0.68)_100%)] dark:bg-[radial-gradient(ellipse_at_50%_45%,rgba(2,6,18,0.92)_0%,rgba(2,6,18,0.82)_100%)]"
        />
        <div className="flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[13px] text-ink-2 transition hover:text-ink">
            <ArrowLeft className="size-4" /> Home
          </Link>
          <span className="lg:hidden">
            <Logo size={28} paytmPrefix />
          </span>
        </div>

        <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center py-10">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
            <h1 className="text-[34px] font-semibold leading-[1.05] tracking-[-0.035em] text-ink sm:text-[40px]">
              Welcome to <span className="text-navy dark:text-white">Pay<span className="text-brand">tm</span></span> Mohalla
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
              {health.data && !health.data.demo_mode
                ? "Sign in or create an account. New here? You'll set up your shop or distributor company in about a minute."
                : supabaseMode
                  ? "Sign in to your co-op, or jump into a demo account."
                  : "Pick a demo account — each one opens its own screen. Open them in separate tabs to run the whole story."}
            </p>
          </motion.div>

          <div className="mt-8">
            {health.loading && (
              <div className="space-y-3">
                <Skeleton className="h-[84px]" />
                <Skeleton className="h-[84px]" />
                <Skeleton className="h-[84px]" />
              </div>
            )}

            {offline && <OfflineCard onRetry={() => void health.refresh()} />}

            {supabaseMode && <SupabaseForm onBusy={setBusy} busy={busy} />}

            {(health.data?.demo_mode || offline) && (
              <div className={cn((supabaseMode || offline) && "mt-6")}>
                {(supabaseMode || offline) && (
                  <div className="mb-4 flex items-center gap-3 text-[12px] font-medium uppercase tracking-[0.08em] text-ink-3">
                    <span className="h-px flex-1 bg-line" /> {offline ? "Instant offline demo" : "Demo accounts"} <span className="h-px flex-1 bg-line" />
                  </div>
                )}
                <motion.ul
                  className="space-y-3"
                  initial="hidden"
                  animate="show"
                  variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.1 } } }}
                >
                  {demoList.map((a) => (
                    <motion.li key={a.token} variants={{ hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 300, damping: 28 } } }}>
                      <DemoCard account={a} busy={busy === a.token} disabled={!!busy} onPick={() => pickDemo(a)} />
                    </motion.li>
                  ))}
                  {health.data?.demo_mode && accounts.loading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-[84px]" />)}
                </motion.ul>
              </div>
            )}

            {health.data && !health.data.demo_mode && !supabaseMode && mocksEnabled() && (
              <Button
                size="lg"
                className="w-full"
                onClick={() => {
                  const tok = newMockUserToken();
                  (["merchant", "distributor", "ops"] as Role[]).forEach((r) => setDevToken(r, tok));
                  clearQueries();
                  router.push("/onboarding");
                }}
              >
                Create a new account (mock) <ArrowRight className="size-4" />
              </Button>
            )}

            {health.data && !health.data.demo_mode && !supabaseMode && !mocksEnabled() && (
              <p className="rounded-2xl bg-warn-soft p-4 text-[14px] text-ink-2">
                Demo accounts are off and Supabase isn&apos;t configured in this build. Set <code className="font-mono text-[12px]">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
                <code className="font-mono text-[12px]">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
              </p>
            )}
          </div>

          <p className="mt-10 text-[12px] leading-relaxed text-ink-3">
            {health.data ? (
              <>
                Auth: <span className="font-medium text-ink-2">{health.data.auth_mode}</span> · Chain:{" "}
                <span className="font-medium text-ink-2">{health.data.chain_mode}</span>
                {mocksOn && <span className="ml-1.5 rounded-full bg-surface-2 px-2 py-0.5 font-medium text-ink-2">mock data</span>}
              </>
            ) : (
              " "
            )}
          </p>
        </div>
      </section>
    </main>
  );
}

function DemoCard({ account, onPick, busy, disabled }: { account: DemoAccount; onPick: () => void; busy: boolean; disabled: boolean }) {
  const m = roleMeta[account.role];
  const Icon = m.icon;
  return (
    <motion.button
      onClick={onPick}
      disabled={disabled}
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.985 }}
      transition={{ type: "spring", stiffness: 500, damping: 30 }}
      className={cn(
        "group flex w-full items-center gap-4 rounded-[22px] bg-surface p-4 text-left hairline shadow-[var(--shadow-soft)] transition-shadow duration-300 hover:shadow-[var(--shadow-lift)] disabled:opacity-60",
      )}
    >
      <span className={cn("grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white transition-shadow duration-300", m.tint, m.ring)}>
        <Icon className="size-[22px]" strokeWidth={1.8} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-[16px] font-semibold tracking-[-0.015em] text-ink">{account.display_name}</span>
        </span>
        <span className="mt-0.5 block truncate text-[13px] text-ink-2">{account.subtitle}</span>
        <span className="mt-1.5 inline-flex rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-ink-3">
          {m.label} · {m.area}
        </span>
      </span>
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-2 text-ink-2 transition group-hover:bg-navy group-hover:text-white">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />}
      </span>
    </motion.button>
  );
}

function OfflineCard({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="rounded-[22px] bg-surface p-5 hairline shadow-[var(--shadow-soft)]">
      <div className="flex items-start gap-3">
        <span className="grid size-10 place-items-center rounded-2xl bg-warn-soft text-warn">
          <WifiOff className="size-5" />
        </span>
        <div>
          <p className="text-[15px] font-semibold text-ink">Can&apos;t reach the Mohalla API</p>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-2">Start the FastAPI server, or run the full demo on built-in mock data.</p>
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
        <Button
          size="sm"
          onClick={() => {
            setMockFlag(true);
            window.location.reload();
          }}
        >
          Use mock data
        </Button>
      </div>
    </div>
  );
}

function SupabaseForm({ onBusy, busy }: { onBusy: (b: string | null) => void; busy: string | null }) {
  const router = useRouter();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);

  const google = async () => {
    const sb = getSupabase();
    if (!sb) return;
    onBusy("google");
    const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/auth/callback` } });
    if (error) {
      onBusy(null);
      toast("Google sign-in failed", { body: error.message, tone: "error" });
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const sb = getSupabase();
    if (!sb) return;
    onBusy("email");
    try {
      if (mode === "in") {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: `${window.location.origin}/auth/callback` } });
        if (error) throw error;
        if (!data.session) {
          setSent(true);
          onBusy(null);
          return;
        }
      }
      clearQueries();
      const me = await api.me();
      router.replace(nextParam() ?? homeFor(me.profile.role));
    } catch (err) {
      onBusy(null);
      toast(mode === "in" ? "Sign-in failed" : "Sign-up failed", { body: errorMessage(err), tone: "error" });
    }
  };

  return (
    <div>
      <Button variant="outline" size="lg" className="w-full" onClick={google} loading={busy === "google"} disabled={!!busy}>
        {busy !== "google" && <GoogleG />} Continue with Google
      </Button>
      <div className="my-5 flex items-center gap-3 text-[12px] text-ink-3">
        <span className="h-px flex-1 bg-line" /> or with email <span className="h-px flex-1 bg-line" />
      </div>
      <div className="relative mb-4 grid grid-cols-2 rounded-full bg-surface-2 p-1 text-[13px] font-medium">
        {(["in", "up"] as const).map((m) => (
          <button key={m} type="button" onClick={() => setMode(m)} className={cn("relative z-10 h-8 rounded-full transition-colors", mode === m ? "text-ink" : "text-ink-3")}>
            {mode === m && <motion.span layoutId="auth-tab" className="absolute inset-0 -z-10 rounded-full bg-surface shadow-[var(--shadow-soft)]" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
            {m === "in" ? "Sign in" : "Create account"}
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait">
        {sent ? (
          <motion.p key="sent" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="rounded-2xl bg-ok-soft p-4 text-[14px] text-ink">
            Check <b>{email}</b> for a confirmation link, then come back here.
          </motion.p>
        ) : (
          <motion.form key="form" onSubmit={submit} className="space-y-3" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <Field icon={Mail} type="email" label="Email" value={email} onChange={setEmail} autoComplete="email" />
            <Field icon={Lock} type="password" label="Password" value={password} onChange={setPassword} autoComplete={mode === "in" ? "current-password" : "new-password"} />
            <Button type="submit" size="lg" className="w-full" loading={busy === "email"} disabled={!!busy || !email || password.length < 6}>
              {mode === "in" ? "Sign in" : "Create account"}
            </Button>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}

function Field({
  icon: Icon,
  label,
  value,
  onChange,
  type,
  autoComplete,
}: {
  icon: typeof Mail;
  label: string;
  value: string;
  onChange: (v: string) => void;
  type: string;
  autoComplete?: string;
}) {
  return (
    <label className="flex h-12 items-center gap-3 rounded-2xl bg-surface px-4 hairline transition focus-within:shadow-[0_0_0_4px_var(--brand-soft)]">
      <Icon className="size-4 text-ink-3" aria-hidden />
      <span className="sr-only">{label}</span>
      <input
        type={type}
        required
        placeholder={label}
        value={value}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
        className="h-full w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-3"
      />
    </label>
  );
}

function GoogleG() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
    </svg>
  );
}

/** Left brand panel: Diorama composite featuring the dusk Marol corner kirana plate. */
function BrandPanel() {
  return (
    <aside className="relative isolate hidden overflow-hidden bg-[#040B1A] text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
      <img
        src="/art/login-bg.webp"
        alt="Warm-lit Mumbai corner kirana storefront diorama at dusk"
        className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover object-center opacity-95"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1] bg-[linear-gradient(180deg,rgba(4,11,26,0.9)_0%,rgba(4,11,26,0.12)_42%,rgba(4,11,26,0.18)_62%,rgba(4,11,26,0.95)_100%)]"
      />
      <div aria-hidden="true" className="bg-grain pointer-events-none absolute inset-0 z-[2] opacity-25" />
      <div className="relative z-10 flex items-center justify-between">
        <Link href="/" className="inline-flex items-center gap-2.5 rounded-xl">
          <Logo size={34} paytmPrefix tone="light" />
        </Link>
        <span className="rounded-full border border-[#00BAF2]/30 bg-[#040B1A]/75 px-3 py-1 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[#7CE0FF] backdrop-blur-md">
          Marol Cluster
        </span>
      </div>
      <div className="relative z-10 max-w-md">
        <p className="font-display text-[28px] font-bold leading-[1.12] tracking-[-0.03em]">
          One kirana is small. Fifty kiranas on one street buy like a supermarket chain.
        </p>
        <p className="lang-hi mt-3 text-[15px] text-[#7CE0FF]">एक दुकान छोटी है। पूरा मोहल्ला मिलकर बड़ा है।</p>
      </div>
    </aside>
  );
}
