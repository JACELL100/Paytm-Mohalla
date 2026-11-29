"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  Check,
  Crosshair,
  LayoutDashboard,
  Loader2,
  MapPin,
  Phone,
  ShieldCheck,
  Store,
  Truck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { liveApi } from "@/lib/live";
import { homeFor } from "@/lib/auth";
import { clearQueries, useQuery } from "@/lib/query";
import { cn } from "@/lib/format";
import { formatIndian, indianDigits, isValidIndianMobile, toE164 } from "@/lib/phone";
import { Logo } from "@/components/ui/Logo";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/primitives";
import { Toaster, toast } from "@/components/ui/Toaster";
import { MapPicker } from "./MapPicker";
import type { Lang, MeResponse, Role } from "@/lib/types";
import type { Cell, OnboardingOptions, ShopCategoryId } from "@/lib/live-types";

const ease = [0.16, 1, 0.3, 1] as const;
const slide = {
  initial: { opacity: 0, x: 16 },
  animate: { opacity: 1, x: 0, transition: { duration: 0.4, ease } },
  exit: { opacity: 0, x: -16, transition: { duration: 0.2 } },
};
const WALLET_RE = /^0x[0-9a-fA-F]{40}$/;
const FALLBACK_CENTER = { lat: 19.1136, lng: 72.8797 };

type Pt = { lat: number; lng: number };

function useGeolocate(onFound: (p: Pt) => void) {
  const [busy, setBusy] = useState(false);
  /** `auto`: the silent first attempt when the map opens. On failure it shows no error toast, only the map hint. */
  const locate = useCallback((auto = false) => {
    if (!("geolocation" in navigator)) {
      if (!auto) toast("Location isn't available here", { body: "Tap the map to drop a pin instead.", tone: "error" });
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBusy(false);
        onFound({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      (err) => {
        setBusy(false);
        if (auto) return;
        toast(err.code === err.PERMISSION_DENIED ? "Location permission denied" : "Couldn't get your location", {
          body: "Tap the map to drop a pin on your shop instead.",
          tone: "error",
        });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }, [onFound]);
  return { locate, busy };
}

export function LiveOnboarding() {
  const router = useRouter();
  const opts = useQuery<OnboardingOptions>("onb:options", liveApi.options, { staleMs: 60000 });
  const me = useQuery<MeResponse>("onb:me", api.me, { staleMs: 30000 });
  const [role, setRole] = useState<Role | null>(null);
  const [step, setStep] = useState(0); // 0 = role, then 1..n inside a role
  const [saving, setSaving] = useState(false);

  // already onboarded → go home
  useEffect(() => {
    const r = me.data?.profile.role;
    if (r) router.replace(homeFor(r));
  }, [me.data, router]);

  const finish = async (fn: () => Promise<MeResponse>, okTitle: string) => {
    setSaving(true);
    try {
      const res = await fn();
      clearQueries();
      toast(okTitle, { tone: "success" });
      router.replace(homeFor(res.profile.role));
    } catch (e) {
      setSaving(false);
      toast("Couldn't finish setup", { body: errorMessage(e), tone: "error" });
    }
  };

  const total = role === "merchant" ? 4 : role === "distributor" ? 3 : 1;
  const o = opts.data;

  return (
    <main className="min-h-dvh bg-bg">
      <Toaster />
      <header className="mx-auto flex max-w-3xl items-center justify-between px-5 py-6">
        <Logo size={28} />
        {role && role !== "ops" && (
          <div className="flex items-center gap-1.5" aria-label={`Step ${step + 1} of ${total}`}>
            {Array.from({ length: total }, (_, i) => (
              <motion.span
                key={i}
                className={cn("h-1.5 rounded-full", i <= step ? "bg-brand" : "bg-surface-3")}
                animate={{ width: i === step ? 22 : 8 }}
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
              />
            ))}
          </div>
        )}
      </header>
      <div className="mx-auto max-w-3xl px-5 pb-36">
        {!o ? (
          opts.error ? (
            <div className="mt-10 rounded-[22px] bg-surface p-6 hairline">
              <p className="text-[16px] font-semibold text-ink">Couldn&apos;t load sign-up</p>
              <p className="mt-1 text-[14px] text-ink-2">{errorMessage(opts.error)}</p>
              <Button className="mt-4" size="sm" onClick={() => void opts.refresh()}>
                Try again
              </Button>
            </div>
          ) : (
            <div className="mt-6 space-y-3">
              <Skeleton className="h-12 w-80" />
              <div className="grid gap-3 sm:grid-cols-3">
                <Skeleton className="h-44 rounded-[24px]" />
                <Skeleton className="h-44 rounded-[24px]" />
              </div>
            </div>
          )
        ) : step === 0 || !role ? (
          <RolePick
            options={o}
            role={role}
            onPick={setRole}
            onNext={() => (role === "ops" ? void finish(() => api.onboarding("ops"), "Welcome to Paytm Ops") : setStep(1))}
            saving={saving}
          />
        ) : role === "merchant" ? (
          <MerchantFlow
            options={o}
            step={step}
            setStep={setStep}
            defaultOwner={me.data?.profile.display_name ?? ""}
            saving={saving}
            onSubmit={(b) => finish(() => liveApi.onboardMerchant(b), "आपकी दुकान Mohalla पर है! · Your shop is live")}
            onBackToRoles={() => setStep(0)}
          />
        ) : (
          <DistributorFlow
            options={o}
            step={step}
            setStep={setStep}
            saving={saving}
            onSubmit={(b) => finish(() => liveApi.onboardDistributor(b), "You're set up as a distributor")}
            onBackToRoles={() => setStep(0)}
          />
        )}
      </div>
    </main>
  );
}

/* ------------------------------------------------------------------ role pick */

function RolePick({
  options,
  role,
  onPick,
  onNext,
  saving,
}: {
  options: OnboardingOptions;
  role: Role | null;
  onPick: (r: Role) => void;
  onNext: () => void;
  saving: boolean;
}) {
  const roles: { role: Role; title: string; hi: string; body: string; icon: LucideIcon }[] = [
    { role: "merchant", title: "I run a shop", hi: "मेरी दुकान है", body: "Join pools with nearby shops, save on every case, pay later with Pool Credit.", icon: Store },
    { role: "distributor", title: "I'm a distributor", hi: "मैं distributor हूँ", body: "Publish schemes, start pools, get paid from escrow on delivery.", icon: Truck },
  ];
  if (options.ops_allowed) roles.push({ role: "ops", title: "Paytm team", hi: "Paytm टीम", body: "See the live network, KPIs and calls.", icon: LayoutDashboard });
  return (
    <motion.div key="roles" {...slide}>
      <h1 className="mt-6 text-[34px] font-semibold leading-[1.08] tracking-[-0.035em] text-ink sm:text-[44px]">
        <span className="lang-hi block text-[22px] font-medium tracking-[-0.01em] text-ink-2 sm:text-[26px]">Mohalla में आपका स्वागत है</span>
        How will you use Mohalla?
      </h1>
      <p className="mt-3 text-[15px] text-ink-2">One role per account. It takes about a minute.</p>
      <div className={cn("mt-8 grid gap-3", roles.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
        {roles.map((r) => {
          const active = role === r.role;
          return (
            <motion.button
              key={r.role}
              whileHover={{ y: -3 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onPick(r.role)}
              aria-pressed={active}
              className={cn(
                "relative flex flex-col items-start rounded-[24px] bg-surface p-5 text-left hairline shadow-[var(--shadow-soft)] transition-shadow hover:shadow-[var(--shadow-lift)]",
                active && "shadow-[0_0_0_2px_var(--brand),var(--shadow-lift)]",
              )}
            >
              <span className={cn("grid size-11 place-items-center rounded-2xl transition-colors", active ? "bg-brand text-[#00213f]" : "bg-surface-2 text-ink-2")}>
                <r.icon className="size-5" />
              </span>
              <span className="lang-hi mt-5 text-[17px] font-semibold tracking-[-0.01em] text-ink">{r.hi}</span>
              <span className="text-[13px] text-ink-3">{r.title}</span>
              <span className="mt-2 text-[13.5px] leading-snug text-ink-2">{r.body}</span>
              {active && (
                <motion.span layoutId="live-role-check" className="absolute right-4 top-4 grid size-6 place-items-center rounded-full bg-brand text-[#00213f]">
                  <Check className="size-3.5" strokeWidth={3} />
                </motion.span>
              )}
            </motion.button>
          );
        })}
      </div>
      <Footer>
        <span />
        <Button size="lg" onClick={onNext} loading={saving} disabled={!role} className="min-w-40">
          Continue
        </Button>
      </Footer>
    </motion.div>
  );
}

/* ------------------------------------------------------------------ merchant */

function MerchantFlow({
  options,
  step,
  setStep,
  defaultOwner,
  saving,
  onSubmit,
  onBackToRoles,
}: {
  options: OnboardingOptions;
  step: number;
  setStep: (n: number) => void;
  defaultOwner: string;
  saving: boolean;
  onSubmit: (b: Parameters<typeof liveApi.onboardMerchant>[0]) => void;
  onBackToRoles: () => void;
}) {
  const [shop, setShop] = useState("");
  const [owner, setOwner] = useState<string | null>(null);
  const [cat, setCat] = useState<ShopCategoryId | null>(null);
  const [lang, setLang] = useState<Lang>("hi");
  const [pin, setPin] = useState<Pt | null>(null);
  const [area, setArea] = useState("");
  const [geo, setGeo] = useState<{ busy: boolean; source: "osm" | "none" | null; cell: string | null }>({ busy: false, source: null, cell: null });
  const [phone, setPhone] = useState("");
  const [callOk, setCallOk] = useState(true);
  const [dataOk, setDataOk] = useState(false);
  const ownerName = owner ?? defaultOwner;
  const seq = useRef(0);

  const drop = useCallback((p: Pt) => {
    setPin(p);
    const my = ++seq.current;
    setGeo((g) => ({ ...g, busy: true }));
    liveApi
      .reverse(p.lat, p.lng)
      .then((r) => {
        if (my !== seq.current) return;
        if (r.area_name) setArea(r.area_name);
        setGeo({ busy: false, source: r.source, cell: r.h3_r8 });
      })
      .catch(() => my === seq.current && setGeo({ busy: false, source: "none", cell: null }));
  }, []);
  const { locate, busy: locating } = useGeolocate(drop);

  // Opening the map step: try the device location once, so the pin starts on the shop. The owner can then drag it,
  // tap elsewhere on the map, or press "मेरी लोकेशन" again. If permission is refused they just tap the map.
  const autoTried = useRef(false);
  useEffect(() => {
    if (step === 2 && !pin && !autoTried.current) {
      autoTried.current = true;
      locate(true);
    }
  }, [step, pin, locate]);

  const phoneOk = phone.trim() === "" || isValidIndianMobile(phone);
  const can1 = shop.trim().length >= 2 && ownerName.trim().length >= 2 && !!cat;
  const can2 = !!pin;
  const can3 = phoneOk && dataOk;

  const submit = () =>
    onSubmit({
      shop_name: shop.trim(),
      owner_name: ownerName.trim(),
      category: cat!,
      lang,
      lat: pin!.lat,
      lng: pin!.lng,
      area_name: area.trim() || undefined,
      ...(phone.trim() ? { phone: toE164(phone), consent: callOk } : {}),
    });

  return (
    <AnimatePresence mode="wait">
      {step === 1 && (
        <motion.div key="m1" {...slide}>
          <StepTitle hi="आपकी दुकान" en="Your shop" sub="This is how nearby shops and distributors will see you (shop names are never shown to other shops)." />
          <div className="mt-7 grid gap-3 sm:grid-cols-2">
            <TextField label="दुकान का नाम · Shop name" value={shop} onChange={setShop} placeholder="e.g. Sai Kirana Stores" autoFocus />
            <TextField label="मालिक का नाम · Owner name" value={ownerName} onChange={setOwner} placeholder="e.g. Suresh Patil" />
          </div>
          <FieldLabel className="mt-6">दुकान का प्रकार · Shop type</FieldLabel>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {options.shop_categories.map((c) => (
              <Chip key={c.id} active={cat === c.id} onClick={() => setCat(c.id)}>
                <span className="text-[22px] leading-none">{c.emoji}</span>
                <span className="min-w-0 text-left">
                  <span className="lang-hi block truncate text-[14.5px] font-semibold text-ink">{c.label_hi}</span>
                  <span className="block truncate text-[12px] text-ink-3">{c.label_en}</span>
                </span>
              </Chip>
            ))}
          </div>
          <FieldLabel className="mt-6">भाषा · Language for the app & calls</FieldLabel>
          <div className="mt-2 grid max-w-sm grid-cols-2 gap-2">
            {(["hi", "en"] as const).map((l) => (
              <Chip key={l} active={lang === l} onClick={() => setLang(l)} className="justify-center">
                <span className={cn("text-[15px] font-semibold text-ink", l === "hi" && "lang-hi")}>{l === "hi" ? "हिंदी" : "English"}</span>
              </Chip>
            ))}
          </div>
          <Footer>
            <BackButton onClick={onBackToRoles}>Change role</BackButton>
            <Button size="lg" onClick={() => setStep(2)} disabled={!can1} className="min-w-40">
              आगे · Next
            </Button>
          </Footer>
        </motion.div>
      )}

      {step === 2 && (
        <motion.div key="m2" {...slide}>
          <StepTitle hi="दुकान कहाँ है?" en="Where is your shop?" sub="Pools are formed between shops in the same neighbourhood. We start from your current location; drag the pin or tap the map to put it exactly on your shop." />
          <div className="relative mt-6 h-[360px] overflow-hidden rounded-[24px] hairline shadow-[var(--shadow-soft)] sm:h-[420px]">
            <MapPicker center={pin ?? options.default_center ?? FALLBACK_CENTER} pin={pin} onPick={drop} zoom={16} />
            <div className="pointer-events-none absolute inset-x-3 top-3 z-[500] flex justify-between gap-2">
              <span className="glass pointer-events-auto rounded-full px-3 py-1.5 text-[12.5px] font-medium text-ink-2 hairline">
                {pin ? "Drag the pin or tap the map to adjust" : locating ? "Finding your location…" : "Tap the map on your shop"}
              </span>
              <Button size="sm" variant="primary" className="pointer-events-auto" onClick={() => locate()} loading={locating}>
                {!locating && <Crosshair className="size-3.5" />} मेरी लोकेशन
              </Button>
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <TextField
              label="इलाका · Area name"
              value={area}
              onChange={setArea}
              placeholder={pin ? (geo.busy ? "Looking up the area…" : "e.g. Marol, Andheri East") : "Drop a pin first"}
              icon={geo.busy ? Loader2 : MapPin}
              spin={geo.busy}
            />
            {pin && (
              <p className="pb-3 text-[12px] text-ink-3 tabular">
                {pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}
              </p>
            )}
          </div>
          {pin && geo.source === "none" && !geo.busy && (
            <p className="mt-2 text-[12.5px] text-ink-3">Couldn&apos;t look up the area name — type it in (optional).</p>
          )}
          {pin && geo.source === "osm" && <p className="mt-2 text-[12px] text-ink-3">Area from © OpenStreetMap contributors. Edit it if it&apos;s not right.</p>}
          <Footer>
            <BackButton onClick={() => setStep(1)}>Back</BackButton>
            <Button size="lg" onClick={() => setStep(3)} disabled={!can2} className="min-w-40">
              आगे · Next
            </Button>
          </Footer>
        </motion.div>
      )}

      {step === 3 && (
        <motion.div key="m3" {...slide}>
          <StepTitle hi="फ़ोन और अनुमति" en="Phone & consent" sub="Mohalla Saathi (our AI assistant) can call you when a pool is closing, a delivery is coming, or a distributor is late." />
          <div className="mt-7 max-w-md">
            <FieldLabel>मोबाइल नंबर · Mobile number</FieldLabel>
            <label className={cn("mt-2 flex h-14 items-center gap-3 rounded-2xl bg-surface px-4 hairline transition focus-within:shadow-[0_0_0_4px_var(--brand-soft)]", !phoneOk && "shadow-[0_0_0_2px_var(--danger)]")}>
              <Phone className="size-4 text-ink-3" aria-hidden />
              <span className="text-[16px] font-medium text-ink-2">+91</span>
              <input
                inputMode="tel"
                autoComplete="tel-national"
                value={formatIndian(phone)}
                onChange={(e) => setPhone(indianDigits(e.target.value))}
                placeholder="98765 43210"
                className="h-full w-full bg-transparent text-[18px] tracking-[0.02em] text-ink outline-none tabular placeholder:text-ink-3"
                aria-label="Mobile number"
              />
              {phone && isValidIndianMobile(phone) && <Check className="size-4 text-ok" strokeWidth={3} />}
            </label>
            {!phoneOk && <p className="mt-1.5 text-[12.5px] text-danger">Enter a 10-digit Indian mobile number.</p>}
            {!phone.trim() && <p className="mt-1.5 text-[12.5px] text-ink-3">Optional — you can add it later from the Phone screen.</p>}
          </div>
          <div className="mt-6 grid gap-3">
            <Consent
              checked={callOk && !!phone.trim()}
              disabled={!phone.trim()}
              onChange={setCallOk}
              icon={Phone}
              hi="Mohalla साथी (AI) मुझे pool, delivery और किस्त के बारे में कॉल कर सकता है — सुबह 9 से रात 8 बजे तक।"
              en="Mohalla Saathi, an AI assistant, may call me about pools, deliveries and repayments (9 am – 8 pm). It never asks for OTP, PIN or card details."
            />
            <Consent
              checked={dataOk}
              onChange={setDataOk}
              icon={ShieldCheck}
              hi="मेरी बिक्री का डेटा (जो मैं upload करूँ) सिर्फ़ मेरी माँग का अनुमान और Pool Credit तय करने में इस्तेमाल हो।"
              en="My sales data (what I upload) may be used only to forecast my demand and decide Pool Credit. Other shops never see it."
            />
          </div>
          <p className="mt-5 flex items-center gap-2 text-[12.5px] text-ink-3">
            <Wallet className="size-3.5" /> A Mohalla wallet is created for your shop automatically. It starts at ₹0 — Pool Credit can cover your first order.
          </p>
          <Footer>
            <BackButton onClick={() => setStep(2)}>Back</BackButton>
            <Button size="lg" variant="brand" onClick={submit} loading={saving} disabled={!can3 || !can1 || !can2} className="min-w-44">
              दुकान बनाएँ · Create shop
            </Button>
          </Footer>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------ distributor */

function DistributorFlow({
  options,
  step,
  setStep,
  saving,
  onSubmit,
  onBackToRoles,
}: {
  options: OnboardingOptions;
  step: number;
  setStep: (n: number) => void;
  saving: boolean;
  onSubmit: (b: Parameters<typeof liveApi.onboardDistributor>[0]) => void;
  onBackToRoles: () => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [cats, setCats] = useState<Set<string>>(new Set());
  const [wallet, setWallet] = useState("");
  const [pin, setPin] = useState<Pt | null>(null);
  const [radius, setRadius] = useState(3);
  const [cells, setCells] = useState<Cell[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loadingCells, setLoadingCells] = useState(false);
  const { locate, busy: locating } = useGeolocate(setPin);
  const center = options.default_center ?? FALLBACK_CENTER;

  // cells within the radius of the pin (debounced); everything selected by default
  useEffect(() => {
    if (step !== 2) return;
    const p = pin ?? center;
    let alive = true;
    const id = setTimeout(() => {
      setLoadingCells(true);
      liveApi
        .cellsAround(p.lat, p.lng, radius)
        .then((cs) => {
          if (!alive) return;
          setCells(cs);
          setSelected(new Set(cs.map((c) => c.h3)));
        })
        .catch((e) => alive && toast("Couldn't load map cells", { body: errorMessage(e), tone: "error" }))
        .finally(() => alive && setLoadingCells(false));
    }, 320);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [pin, radius, step]); // eslint-disable-line react-hooks/exhaustive-deps

  const shops = useMemo(() => cells.filter((c) => selected.has(c.h3)).reduce((a, c) => a + c.merchants, 0), [cells, selected]);
  const phoneOk = phone.trim() === "" || isValidIndianMobile(phone);
  const walletOk = wallet.trim() === "" || WALLET_RE.test(wallet.trim());
  const can1 = name.trim().length >= 2 && phoneOk && walletOk;

  const toggleCat = (id: string) =>
    setCats((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const toggleCell = (h3: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(h3)) n.delete(h3);
      else n.add(h3);
      return n;
    });

  return (
    <AnimatePresence mode="wait">
      {step === 1 && (
        <motion.div key="d1" {...slide}>
          <StepTitle hi="आपकी कंपनी" en="Your company" sub="Shops see your company name on every pool you start." />
          <div className="mt-7 grid gap-3 sm:grid-cols-2">
            <TextField label="Company name" value={name} onChange={setName} placeholder="e.g. Shree Sai Distributors" autoFocus />
            <TextField
              label="Phone (+91)"
              value={formatIndian(phone)}
              onChange={(v) => setPhone(indianDigits(v))}
              placeholder="98765 43210"
              icon={Phone}
              inputMode="tel"
              invalid={!phoneOk}
            />
          </div>
          <FieldLabel className="mt-6">What do you supply? (optional)</FieldLabel>
          <div className="mt-2 flex flex-wrap gap-2">
            {options.product_categories.map((c) => {
              const on = cats.has(c.id);
              return (
                <motion.button
                  key={c.id}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => toggleCat(c.id)}
                  aria-pressed={on}
                  className={cn(
                    "inline-flex h-10 items-center gap-2 rounded-full px-3.5 text-[13.5px] font-medium transition",
                    on ? "bg-navy text-white dark:bg-brand dark:text-[#00142e]" : "bg-surface text-ink-2 hairline hover:bg-surface-2",
                  )}
                >
                  <span>{c.emoji}</span> {c.label_en}
                </motion.button>
              );
            })}
          </div>
          <div className="mt-6 max-w-xl">
            <TextField
              label="Payout wallet address (optional)"
              value={wallet}
              onChange={setWallet}
              placeholder="0x… — leave empty and we create one for you"
              icon={Wallet}
              invalid={!walletOk}
              mono
            />
            {!walletOk && <p className="mt-1.5 text-[12.5px] text-danger">That isn&apos;t a valid 0x address (42 characters).</p>}
          </div>
          <Footer>
            <BackButton onClick={onBackToRoles}>Change role</BackButton>
            <Button size="lg" onClick={() => setStep(2)} disabled={!can1} className="min-w-40">
              Next: coverage
            </Button>
          </Footer>
        </motion.div>
      )}
      {step === 2 && (
        <motion.div key="d2" {...slide}>
          <StepTitle hi="आप कहाँ डिलीवर करते हैं?" en="Where do you deliver?" sub="Drop a pin on your warehouse and set a radius. Tap a hexagon to add or remove it. Pools only invite shops inside your coverage." />
          <div className="relative mt-6 h-[400px] overflow-hidden rounded-[24px] hairline shadow-[var(--shadow-soft)] sm:h-[460px]">
            <MapPicker center={pin ?? center} pin={pin ?? center} onPick={setPin} cells={cells} selected={selected} onToggleCell={toggleCell} radiusKm={radius} zoom={13} />
            <div className="pointer-events-none absolute inset-x-3 top-3 z-[500] flex justify-between gap-2">
              <span className="glass pointer-events-auto inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[12.5px] font-medium text-ink-2 hairline">
                {loadingCells && <Loader2 className="size-3.5 animate-spin" />}
                {selected.size} {selected.size === 1 ? "cell" : "cells"} · {shops} Mohalla {shops === 1 ? "shop" : "shops"} today
              </span>
              <Button size="sm" className="pointer-events-auto" onClick={() => locate()} loading={locating}>
                {!locating && <Crosshair className="size-3.5" />} My location
              </Button>
            </div>
          </div>
          <div className="mt-5 max-w-xl">
            <div className="flex items-center justify-between">
              <FieldLabel>Delivery radius</FieldLabel>
              <span className="text-[15px] font-semibold text-ink tabular">{radius.toFixed(1)} km</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={15}
              step={0.5}
              value={radius}
              onChange={(e) => setRadius(Number(e.target.value))}
              className="mt-3 w-full accent-[var(--brand)]"
              aria-label="Delivery radius in kilometres"
            />
            <div className="mt-1 flex justify-between text-[11.5px] text-ink-3">
              <span>0.5 km</span>
              <span>15 km</span>
            </div>
          </div>
          <Footer>
            <BackButton onClick={() => setStep(1)}>Back</BackButton>
            <Button
              size="lg"
              variant="brand"
              loading={saving}
              disabled={selected.size === 0}
              className="min-w-44"
              onClick={() =>
                onSubmit({
                  company_name: name.trim(),
                  ...(phone.trim() ? { phone: toE164(phone) } : {}),
                  coverage_h3: [...selected],
                  center: pin ?? center,
                  radius_km: radius,
                  categories: [...cats],
                  ...(wallet.trim() ? { wallet_address: wallet.trim() } : {}),
                })
              }
            >
              Finish setup
            </Button>
          </Footer>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------ bits */

function StepTitle({ hi, en, sub }: { hi: string; en: string; sub: string }) {
  return (
    <div className="mt-4">
      <p className="lang-hi text-[15px] font-medium text-brand-ink">{hi}</p>
      <h1 className="mt-1 text-[32px] font-semibold leading-[1.08] tracking-[-0.035em] text-ink sm:text-[40px]">{en}</h1>
      <p className="mt-2 max-w-xl text-[14.5px] leading-relaxed text-ink-2">{sub}</p>
    </div>
  );
}

function FieldLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-[12.5px] font-semibold uppercase tracking-[0.06em] text-ink-3", className)}>{children}</p>;
}

function TextField({
  label,
  value,
  onChange,
  placeholder,
  icon: Icon,
  spin,
  autoFocus,
  inputMode,
  invalid,
  mono,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  icon?: LucideIcon;
  spin?: boolean;
  autoFocus?: boolean;
  inputMode?: "tel" | "text";
  invalid?: boolean;
  mono?: boolean;
}) {
  return (
    <label className="block">
      <span className="lang-hi mb-2 block text-[12.5px] font-semibold uppercase tracking-[0.06em] text-ink-3">{label}</span>
      <span
        className={cn(
          "flex h-12 items-center gap-3 rounded-2xl bg-surface px-4 hairline transition focus-within:shadow-[0_0_0_4px_var(--brand-soft)]",
          invalid && "shadow-[0_0_0_2px_var(--danger)]",
        )}
      >
        {Icon && <Icon className={cn("size-4 shrink-0 text-ink-3", spin && "animate-spin")} aria-hidden />}
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoFocus={autoFocus}
          inputMode={inputMode}
          className={cn("h-full w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-3", mono && "font-mono text-[13px]")}
        />
      </span>
    </label>
  );
}

function Chip({ active, onClick, children, className }: { active: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <motion.button
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "relative flex items-center gap-3 rounded-2xl bg-surface p-3.5 hairline transition-shadow",
        active ? "shadow-[0_0_0_2px_var(--brand)]" : "hover:shadow-[var(--shadow-soft)]",
        className,
      )}
    >
      {children}
      {active && (
        <span className="absolute right-2.5 top-2.5 grid size-4 place-items-center rounded-full bg-brand text-[#00213f]">
          <Check className="size-2.5" strokeWidth={3.5} />
        </span>
      )}
    </motion.button>
  );
}

function Consent({
  checked,
  onChange,
  hi,
  en,
  icon: Icon,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  hi: string;
  en: string;
  icon: LucideIcon;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "flex items-start gap-3.5 rounded-[20px] bg-surface p-4 text-left hairline transition-shadow disabled:opacity-50",
        checked && "shadow-[0_0_0_2px_var(--brand)]",
      )}
    >
      <span className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-lg border-2 transition-colors", checked ? "border-brand bg-brand text-[#00213f]" : "border-line-strong")}>
        {checked && <Check className="size-3.5" strokeWidth={3.5} />}
      </span>
      <span className="min-w-0">
        <span className="lang-hi flex items-start gap-2 text-[14.5px] font-medium leading-snug text-ink">
          <Icon className="mt-0.5 size-4 shrink-0 text-brand-ink" aria-hidden /> {hi}
        </span>
        <span className="mt-1 block text-[12.5px] leading-snug text-ink-3">{en}</span>
      </span>
    </button>
  );
}

function BackButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="inline-flex items-center gap-1.5 rounded-full px-2 py-2 text-[14px] text-ink-2 transition hover:text-ink">
      <ArrowLeft className="size-4" /> {children}
    </button>
  );
}

function Footer({ children }: { children: React.ReactNode }) {
  return (
    <div className="glass fixed inset-x-0 bottom-0 z-[700] border-t border-line">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
    </div>
  );
}
