"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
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
import { Segmented, Skeleton } from "@/components/ui/primitives";
import { Toaster, toast } from "@/components/ui/Toaster";
import { LangToggle } from "@/components/ui/LangToggle";
import { spring } from "@/components/ui/motion";
import { useLang } from "@/lib/i18n";
import { stripEmoji } from "@/lib/icons";
import { newMockUserToken } from "@/lib/mock/flags";
import type { DemoAccount, Health, Role } from "@/lib/types";

const roleMeta: Record<Role, { icon: typeof Store; tint: string; label: [string, string]; area: [string, string] }> = {
  merchant: { icon: Store, tint: "bg-brand-soft text-brand-ink", label: ["Merchant", "दुकानदार"], area: ["Phone app, voice first", "Phone app, बोलकर"] },
  distributor: { icon: Truck, tint: "bg-ok-soft text-ok", label: ["Distributor", "Distributor"], area: ["Orders and delivery QR", "Orders और delivery QR"] },
  ops: { icon: LayoutDashboard, tint: "bg-navy text-white", label: ["Paytm Ops", "Paytm Ops"], area: ["Command centre", "Command centre"] },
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
  const { tx } = useLang();
  const health = useQuery<Health>("health", api.health, { staleMs: 10000 });
  const accounts = useQuery<DemoAccount[]>(health.data?.demo_mode ? "demo-accounts" : null, api.demoAccounts);
  const [busy, setBusy] = useState<string | null>(null);
  const mocksOn = useSyncExternalStore(
    () => () => {},
    mocksEnabled,
    () => false,
  );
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
            toast(tx("Couldn't load your profile", "आपकी profile नहीं खुली"), { body: errorMessage(e), tone: "error" });
          }
        }
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount; tx only labels the toast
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
        {/* Visible sunlit Mumbai street architectural backdrop behind sign-in */}
        <img
          src="/art/app-light-bg.webp"
          alt=""
          role="presentation"
          className="pointer-events-none absolute inset-0 -z-20 h-full w-full object-cover object-left opacity-90 dark:opacity-15"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(245,246,248,0.62)_0%,rgba(245,246,248,0.45)_55%,rgba(245,246,248,0.72)_100%)] dark:bg-[radial-gradient(ellipse_at_50%_45%,rgba(2,6,18,0.92)_0%,rgba(2,6,18,0.82)_100%)]"
        />
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="press -ml-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13.5px] text-ink-2 hover:bg-surface/80 hover:text-ink">
            <ArrowLeft className="size-4" /> {tx("Home", "होम")}
          </Link>
          <div className="flex items-center gap-3">
            <span className="lg:hidden">
              <Logo size={28} paytmPrefix />
            </span>
            <LangToggle />
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center py-10">
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
            <h1 className="display text-[34px] text-ink sm:text-[40px]">
              {tx("Welcome to ", "स्वागत है — ")}
              <span className="text-navy dark:text-white">
                Pay<span className="text-brand">tm</span>
              </span>{" "}
              Mohalla
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
              {health.data && !health.data.demo_mode
                ? tx(
                    "Sign in or create an account. New here? You'll set up your shop or distributor company in about a minute.",
                    "Sign in करें या नया account बनाएँ। नए हैं? लगभग एक मिनट में अपनी दुकान या distributor company जोड़ें।",
                  )
                : supabaseMode
                  ? tx("Sign in to your co-op, or jump into a demo account.", "अपने co-op में sign in करें, या demo account खोलें।")
                  : tx(
                      "Pick a demo account. Each one opens its own screen; open them in separate tabs to run the whole story.",
                      "एक demo account चुनें। हर account अपनी screen खोलता है; पूरी कहानी के लिए अलग tabs में खोलें।",
                    )}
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
              <div className={cn((supabaseMode || offline) && "mt-8")}>
                {(supabaseMode || offline) && (
                  <div className="mb-4 flex items-center gap-3 text-[12.5px] font-medium text-ink-3">
                    <span className="h-px flex-1 bg-line" /> {offline ? tx("Instant offline demo", "ऑफ़लाइन डेमो") : tx("Demo accounts", "Demo accounts")} <span className="h-px flex-1 bg-line" />
                  </div>
                )}
                <motion.ul
                  className="space-y-3"
                  initial="hidden"
                  animate="show"
                  variants={{ hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: 0.08 } } }}
                >
                  {demoList.map((a) => (
                    <motion.li key={a.token} variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0, transition: spring } }}>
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
                {tx("Create a new account (mock)", "नया account बनाएँ (mock)")} <ArrowRight className="size-4" />
              </Button>
            )}

            {health.data && !health.data.demo_mode && !supabaseMode && !mocksEnabled() && (
              <p className="rounded-2xl bg-warn-soft p-4 text-[14px] text-ink-2">
                {tx("Demo accounts are off and Supabase isn't configured in this build. Set", "Demo accounts बंद हैं और इस build में Supabase सेट नहीं है। Set करें")} <code className="font-mono text-[12px]">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
                <code className="font-mono text-[12px]">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>.
              </p>
            )}
          </div>

          <p className="mt-10 text-[12px] leading-relaxed text-ink-3">
            {health.data ? (
              <>
                Auth: <span className="font-medium text-ink-2">{health.data.auth_mode}</span> · Chain:{" "}
                <span className="font-medium text-ink-2">{health.data.chain_mode}</span>
                {mocksOn && <span className="ml-1.5 rounded-full bg-surface-2 px-2 py-0.5 font-medium text-ink-2">{tx("mock data", "mock data")}</span>}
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
  const { lang } = useLang();
  const i = lang === "hi" ? 1 : 0;
  return (
    <motion.button
      onClick={onPick}
      disabled={disabled}
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.985 }}
      transition={{ type: "spring", stiffness: 500, damping: 34 }}
      className={cn(
        "group flex w-full items-center gap-4 rounded-[22px] bg-surface p-4 text-left shadow-[inset_0_0_0_1px_var(--line),var(--shadow-card)] transition-shadow duration-300 hover:shadow-[inset_0_0_0_1px_var(--line),var(--shadow-lift)] disabled:opacity-60",
      )}
    >
      <span className={cn("grid size-12 shrink-0 place-items-center rounded-[16px]", m.tint)}>
        <Icon className="size-[21px]" strokeWidth={1.8} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-[16px] font-semibold tracking-[-0.015em] text-ink">{stripEmoji(account.display_name)}</span>
        </span>
        <span className="mt-0.5 block truncate text-[13px] text-ink-2">{stripEmoji(account.subtitle)}</span>
        <span className="mt-1 block truncate text-[12px] text-ink-3">
          {m.label[i]} · {m.area[i]}
        </span>
      </span>
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-surface-2 text-ink-2 transition-colors duration-200 group-hover:bg-navy group-hover:text-white">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />}
      </span>
    </motion.button>
  );
}

function OfflineCard({ onRetry }: { onRetry: () => void }) {
  const { tx } = useLang();
  return (
    <div className="surface-card p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 place-items-center rounded-2xl bg-warn-soft text-warn">
          <WifiOff className="size-5" />
        </span>
        <div>
          <p className="text-[15px] font-semibold tracking-[-0.01em] text-ink">{tx("Can't reach the Mohalla API", "Mohalla API से जुड़ नहीं पा रहे")}</p>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{tx("Start the FastAPI server, or run the full demo on built-in mock data.", "FastAPI server चालू करें, या built-in mock data पर पूरा demo चलाएँ।")}</p>
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <Button variant="outline" size="sm" onClick={onRetry}>
          {tx("Retry", "फिर कोशिश करें")}
        </Button>
        <Button
          size="sm"
          onClick={() => {
            setMockFlag(true);
            window.location.reload();
          }}
        >
          {tx("Use mock data", "Mock data इस्तेमाल करें")}
        </Button>
      </div>
    </div>
  );
}

function SupabaseForm({ onBusy, busy }: { onBusy: (b: string | null) => void; busy: string | null }) {
  const router = useRouter();
  const { tx } = useLang();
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
      toast(tx("Google sign-in failed", "Google sign-in नहीं हुआ"), { body: error.message, tone: "error" });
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
      toast(mode === "in" ? tx("Sign-in failed", "Sign-in नहीं हुआ") : tx("Sign-up failed", "Sign-up नहीं हुआ"), { body: errorMessage(err), tone: "error" });
    }
  };

  return (
    <div>
      <Button variant="outline" size="lg" className="w-full" onClick={google} loading={busy === "google"} disabled={!!busy}>
        {busy !== "google" && <GoogleG />} {tx("Continue with Google", "Google से आगे बढ़ें")}
      </Button>
      <div className="my-5 flex items-center gap-3 text-[12px] text-ink-3">
        <span className="h-px flex-1 bg-line" /> {tx("or with email", "या email से")} <span className="h-px flex-1 bg-line" />
      </div>
      <Segmented
        full
        className="mb-4"
        layoutId="auth-tab"
        ariaLabel={tx("Account", "Account")}
        value={mode}
        onChange={setMode}
        options={[
          { value: "in", label: tx("Sign in", "Sign in") },
          { value: "up", label: tx("Create account", "Account बनाएँ") },
        ]}
      />
      <AnimatePresence mode="wait">
        {sent ? (
          <motion.p key="sent" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="rounded-2xl bg-ok-soft p-4 text-[14px] text-ink">
            {tx("Check", "अपना")} <b>{email}</b> {tx("for a confirmation link, then come back here.", "देखें, confirmation link खोलें और फिर यहाँ लौटें।")}
          </motion.p>
        ) : (
          <motion.form key="form" onSubmit={submit} className="space-y-3" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <Field icon={Mail} type="email" label={tx("Email", "Email")} value={email} onChange={setEmail} autoComplete="email" />
            <Field icon={Lock} type="password" label={tx("Password", "Password")} value={password} onChange={setPassword} autoComplete={mode === "in" ? "current-password" : "new-password"} />
            <Button type="submit" size="lg" className="w-full" loading={busy === "email"} disabled={!!busy || !email || password.length < 6}>
              {mode === "in" ? tx("Sign in", "Sign in") : tx("Create account", "Account बनाएँ")}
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
    <label className="flex h-12 items-center gap-3 rounded-full bg-surface px-5 shadow-[inset_0_0_0_1px_var(--line-strong)] transition-shadow duration-200 focus-within:shadow-[inset_0_0_0_1px_var(--brand),0_0_0_4px_var(--brand-soft)]">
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
  const { tx } = useLang();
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
          {tx(
            "One kirana is small. Fifty kiranas on one street buy like a supermarket chain.",
            "एक दुकान छोटी है। एक गली की पचास दुकानें मिलकर बड़ी चेन की तरह खरीदती हैं।",
          )}
        </p>
        <p className="lang-hi mt-3 text-[15px] text-[#7CE0FF]">{tx("Many shops, one roof.", "एक दुकान छोटी है। पूरा मोहल्ला मिलकर बड़ा है।")}</p>
      </div>
    </aside>
  );
}
