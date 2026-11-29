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
  Plus,
  ShieldCheck,
  Store,
  Truck,
  Wallet,
  X,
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
import type { Cell, GeoPincode, OnboardingOptions, ShopCategoryId } from "@/lib/live-types";

const ease = [0.16, 1, 0.3, 1] as const;
const slide = {
  initial: { opacity: 0, x: 16 },
  animate: { opacity: 1, x: 0, transition: { duration: 0.4, ease } },
  exit: { opacity: 0, x: -16, transition: { duration: 0.2 } },
};
const WALLET_RE = /^0x[0-9a-fA-F]{40}$/;
const FALLBACK_CENTER = { lat: 19.1136, lng: 72.8797 };

type Pt = { lat: number; lng: number };

const PIN_RE = /^[1-9][0-9]{5}$/;
/** Every 6-digit PIN in a typed or pasted string ("400059, 400072" → both). */
const pinsIn = (text: string) => [...new Set((text.match(/\d{6}/g) ?? []).filter((p) => PIN_RE.test(p)))];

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
    <main className="relative isolate min-h-dvh overflow-hidden bg-bg">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10">
        <img
          src="/art/app-light-bg.webp"
          alt=""
          role="presentation"
          className="h-full w-full object-cover opacity-55 dark:opacity-10"
        />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(245,246,248,0.7)_0%,var(--bg)_85%)] dark:bg-[linear-gradient(180deg,rgba(2,6,18,0.88)_0%,var(--bg)_85%)]" />
      </div>
      <Toaster />
      <header className="mx-auto flex max-w-3xl items-center justify-between px-5 py-6">
        <Logo size={30} paytmPrefix />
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
  const [pincode, setPincode] = useState("");
  const [pinRes, setPinRes] = useState<{ code: string; info?: GeoPincode; error?: string } | null>(null);
  const pinValid = PIN_RE.test(pincode);
  const pinDone = pinRes?.code === pincode ? pinRes : null;
  const pinInfo = pinDone?.info ?? null;
  const pinLookup = {
    busy: pinValid && !pinDone,
    error: pincode.length === 6 && !pinValid ? "That isn't a valid pincode" : (pinDone?.error ?? null),
  };
  const autoArea = useRef(""); // the last area name we filled in (replaced on the next lookup unless edited)
  const pinFromMap = useRef(false); // pincode came from the map spot: don't move the pin back to the PIN centre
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
        if (r.area_name) {
          setArea((a) => (a.trim() === "" || a === autoArea.current ? r.area_name! : a));
          autoArea.current = r.area_name;
        }
        if (r.postcode) {
          // fill the pincode from the spot only when the shopkeeper hasn't typed one
          setPincode((cur) => {
            if (cur) return cur;
            pinFromMap.current = true;
            return r.postcode!;
          });
        }
        setGeo({ busy: false, source: r.source, cell: r.h3_r8 });
      })
      .catch(() => my === seq.current && setGeo({ busy: false, source: "none", cell: null }));
  }, []);
  const { locate, busy: locating } = useGeolocate(drop);

  // Opening the map step: try the device location once if no pincode/pin was set yet.
  const autoTried = useRef(false);
  useEffect(() => {
    if (step === 2 && !pin && !PIN_RE.test(pincode) && !autoTried.current) {
      autoTried.current = true;
      locate(true);
    }
  }, [step, pin, pincode, locate]);

  // a complete pincode → look it up, put the pin at its centre and suggest the area name
  useEffect(() => {
    if (!PIN_RE.test(pincode)) return;
    let alive = true;
    liveApi
      .pincode(pincode)
      .then((info) => {
        if (!alive) return;
        setPinRes({ code: pincode, info });
        if (!pinFromMap.current) {
          seq.current++; // drop any reverse lookup still in flight
          setPin({ lat: info.lat, lng: info.lng });
          setGeo({ busy: false, source: null, cell: null });
        }
        pinFromMap.current = false;
        if (info.area_name) {
          setArea((a) => (a.trim() === "" || a === autoArea.current ? info.area_name! : a));
          autoArea.current = info.area_name;
        }
      })
      .catch((e) => alive && setPinRes({ code: pincode, error: errorMessage(e) }));
    return () => {
      alive = false;
    };
  }, [pincode]);

  const phoneOk = phone.trim() === "" || isValidIndianMobile(phone);
  const can1 = shop.trim().length >= 2 && ownerName.trim().length >= 2 && !!cat;
  const can2 = !!pin && PIN_RE.test(pincode);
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
      pincode,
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
          <StepTitle hi="दुकान कहाँ है?" en="Where is your shop?" sub="Enter your shop's pincode — we find your area and put a pin there. Then drag the pin or tap the map on your shop to place it exactly. Pools are formed between shops in the same neighbourhood." />
          <div className="mt-6 grid gap-3 sm:grid-cols-[minmax(0,240px)_1fr] sm:items-start">
            <PincodeField value={pincode} onChange={(v) => { pinFromMap.current = false; setPincode(v); }} busy={pinLookup.busy} ok={!!pinInfo} error={pinLookup.error} autoFocus />
            <div className="min-h-12 sm:pt-7">
              {pinInfo ? (
                <div>
                  <p className="flex items-center gap-1.5 text-[14px] font-medium text-ink">
                    <MapPin className="size-4 text-brand-ink" /> {[pinInfo.district, pinInfo.state].filter(Boolean).join(", ") || pinInfo.area_name}
                  </p>
                  {pinInfo.localities.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Pick your locality">
                      {pinInfo.localities.slice(0, 8).map((l) => {
                        const v = [l, pinInfo.district].filter(Boolean).join(", ").slice(0, 80);
                        const on = area === v;
                        return (
                          <button key={l} type="button" onClick={() => { setArea(v); autoArea.current = v; }} aria-pressed={on} className={cn("h-8 rounded-full px-3 text-[12.5px] font-medium transition", on ? "bg-navy text-white dark:bg-brand dark:text-[#00142e]" : "bg-surface text-ink-2 hairline hover:bg-surface-2")}>
                            {l}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-[13px] text-ink-3">{pinLookup.busy ? "Finding your area…" : "Don't know it? Tap “मेरी लोकेशन” and we'll fill it in."}</p>
              )}
            </div>
          </div>
          <div className="relative mt-5 h-[340px] overflow-hidden rounded-[24px] hairline shadow-[var(--shadow-soft)] sm:h-[400px]">
            <MapPicker center={pin ?? options.default_center ?? FALLBACK_CENTER} pin={pin} onPick={drop} zoom={pinInfo && !geo.cell ? 15 : 16} />
            <div className="pointer-events-none absolute inset-x-3 top-3 z-[500] flex justify-between gap-2">
              <span className="glass pointer-events-auto rounded-full px-3 py-1.5 text-[12.5px] font-medium text-ink-2 hairline">
                {!pin ? (locating ? "Finding your location…" : "Enter your pincode or tap the map on your shop") : geo.cell ? "Pin on your shop · drag or tap to move it" : "Pin at the pincode centre · drag or tap your shop to place it exactly"}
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
              placeholder={pin ? (geo.busy ? "Looking up the area…" : "e.g. Marol, Andheri East") : "Enter your pincode first"}
              icon={geo.busy ? Loader2 : MapPin}
              spin={geo.busy}
            />
            {pin && (
              <p className="pb-3 text-[12px] text-ink-3 tabular">
                {pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}
              </p>
            )}
          </div>
          {pin && geo.source === "none" && !geo.busy && !area && (
            <p className="mt-2 text-[12.5px] text-ink-3">Couldn&apos;t look up the area name — type it in (optional).</p>
          )}
          {(pinInfo || geo.source === "osm") && <p className="mt-2 text-[12px] text-ink-3">Places from © OpenStreetMap contributors{pinInfo?.localities.length ? " and India Post" : ""}. Edit the area if it&apos;s not right.</p>}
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
  const [pins, setPins] = useState<PinEntry[]>([]);
  const [draft, setDraft] = useState("");
  const [focus, setFocus] = useState<Pt | null>(null);
  const [cov, setCov] = useState<{ key: string; cells: Cell[] }>({ key: "", cells: [] });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const center = options.default_center ?? FALLBACK_CENTER;
  const ready = useMemo(() => pins.filter((p) => p.info).map((p) => p.code), [pins]);
  const readyKey = ready.join(",");
  const cells = useMemo(() => (readyKey && cov.key === readyKey ? cov.cells : []), [cov, readyKey]);
  const loadingCells = !!readyKey && cov.key !== readyKey;
  const chosen = useMemo(() => cells.filter((c) => selected.has(c.h3)), [cells, selected]);

  const addPins = useCallback((text: string) => {
    const found = pinsIn(text);
    if (!found.length) {
      if (text.trim()) toast("Enter 6-digit pincodes", { body: "e.g. 400059 — add several with commas.", tone: "error" });
      return;
    }
    setDraft("");
    setPins((cur) => {
      const have = new Set(cur.map((p) => p.code));
      const fresh = found.filter((c) => !have.has(c)).slice(0, Math.max(0, 30 - cur.length));
      fresh.forEach((code) =>
        liveApi
          .pincode(code)
          .then((info) => {
            setPins((ps) => ps.map((p) => (p.code === code ? { code, info } : p)));
            setFocus({ lat: info.lat, lng: info.lng });
          })
          .catch((e) => setPins((ps) => ps.map((p) => (p.code === code ? { code, error: errorMessage(e) } : p)))),
      );
      return [...cur, ...fresh.map((code) => ({ code }))];
    });
  }, []);
  const removePin = (code: string) => setPins((ps) => ps.filter((p) => p.code !== code));

  // tap the map (or use my location) → add the pincode of that spot
  const addSpot = useCallback(
    (p: Pt) => {
      liveApi
        .reverse(p.lat, p.lng)
        .then((r) => (r.postcode ? addPins(r.postcode) : toast("No pincode found here", { body: "Type the pincode instead.", tone: "error" })))
        .catch((e) => toast("Couldn't look up this spot", { body: errorMessage(e), tone: "error" }));
    },
    [addPins],
  );
  const { locate, busy: locating } = useGeolocate(addSpot);

  // coverage = the map cells over every pincode (everything selected; tap a hexagon to drop it)
  useEffect(() => {
    if (step !== 2 || !readyKey) return;
    let alive = true;
    liveApi
      .cellsForPincodes(readyKey.split(","))
      .then((cs) => {
        if (!alive) return;
        setCov({ key: readyKey, cells: cs });
        setSelected(new Set(cs.map((c) => c.h3)));
      })
      .catch((e) => {
        if (!alive) return;
        setCov({ key: readyKey, cells: [] });
        toast("Couldn't load your coverage", { body: errorMessage(e), tone: "error" });
      });
    return () => {
      alive = false;
    };
  }, [readyKey, step]);

  const shops = useMemo(() => chosen.reduce((a, c) => a + c.merchants, 0), [chosen]);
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
          <StepTitle hi="आप किन पिनकोड में डिलीवर करते हैं?" en="Which pincodes do you deliver to?" sub="Add every pincode you serve — we cover each one's area. Tap the map to add the pincode of that spot, or tap a hexagon to drop it. Pools only invite shops inside your coverage." />
          <div className="mt-6">
            <FieldLabel>Pincodes</FieldLabel>
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-2xl bg-surface p-2 hairline focus-within:shadow-[0_0_0_4px_var(--brand-soft)]">
              <AnimatePresence initial={false}>
                {pins.map((p) => (
                  <motion.span
                    key={p.code}
                    layout
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    className={cn("inline-flex h-9 max-w-full items-center gap-2 rounded-full pl-3 pr-1.5 text-[13px]", p.error ? "bg-danger-soft text-danger" : "bg-surface-2 text-ink")}
                    title={p.error ?? p.info?.area_name ?? undefined}
                  >
                    {!p.info && !p.error && <Loader2 className="size-3.5 animate-spin text-ink-3" />}
                    <span className="font-semibold tabular">{p.code}</span>
                    {p.info && <span className="truncate text-ink-2">{p.info.area_name ?? p.info.district}</span>}
                    {p.error && <span className="truncate">not found</span>}
                    <button type="button" onClick={() => removePin(p.code)} aria-label={`Remove ${p.code}`} className="grid size-6 place-items-center rounded-full text-ink-3 transition hover:bg-surface-3 hover:text-ink">
                      <X className="size-3.5" />
                    </button>
                  </motion.span>
                ))}
              </AnimatePresence>
              <input
                value={draft}
                inputMode="numeric"
                onChange={(e) => {
                  const v = e.target.value;
                  if (/[\s,;]/.test(v) || pinsIn(v).length > 1) addPins(v);
                  else setDraft(v.replace(/\D/g, "").slice(0, 6));
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addPins(draft);
                  } else if (e.key === "Backspace" && !draft && pins.length) removePin(pins[pins.length - 1].code);
                }}
                onPaste={(e) => {
                  const t = e.clipboardData.getData("text");
                  if (pinsIn(t).length) {
                    e.preventDefault();
                    addPins(t);
                  }
                }}
                placeholder={pins.length ? "Add another" : "e.g. 400059"}
                className="h-9 min-w-[120px] flex-1 bg-transparent px-2 text-[15px] tracking-[0.04em] text-ink outline-none tabular placeholder:text-ink-3"
                aria-label="Add a pincode"
                autoFocus
              />
              <Button size="sm" variant="primary" onClick={() => addPins(draft)} disabled={!PIN_RE.test(draft)}>
                <Plus className="size-3.5" /> Add
              </Button>
            </div>
            <p className="mt-1.5 text-[12.5px] text-ink-3">Press Enter after each pincode, or paste a list like “400059, 400072, 400093”.</p>
          </div>
          <div className="relative mt-5 h-[380px] overflow-hidden rounded-[24px] hairline shadow-[var(--shadow-soft)] sm:h-[440px]">
            <MapPicker center={focus ?? center} pin={focus} onPick={addSpot} cells={cells} selected={selected} onToggleCell={toggleCell} zoom={13} />
            <div className="pointer-events-none absolute inset-x-3 top-3 z-[500] flex justify-between gap-2">
              <span className="glass pointer-events-auto inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[12.5px] font-medium text-ink-2 hairline">
                {loadingCells && <Loader2 className="size-3.5 animate-spin" />}
                {ready.length} {ready.length === 1 ? "pincode" : "pincodes"} · {chosen.length} {chosen.length === 1 ? "cell" : "cells"} · {shops} Mohalla {shops === 1 ? "shop" : "shops"} today
              </span>
              <Button size="sm" className="pointer-events-auto" onClick={() => locate()} loading={locating}>
                {!locating && <Crosshair className="size-3.5" />} My location
              </Button>
            </div>
          </div>
          <Footer>
            <BackButton onClick={() => setStep(1)}>Back</BackButton>
            <Button
              size="lg"
              variant="brand"
              loading={saving}
              disabled={chosen.length === 0 || ready.length === 0 || loadingCells}
              className="min-w-44"
              onClick={() =>
                onSubmit({
                  company_name: name.trim(),
                  ...(phone.trim() ? { phone: toE164(phone) } : {}),
                  coverage_h3: chosen.map((c) => c.h3),
                  pincodes: ready,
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

type PinEntry = { code: string; info?: GeoPincode; error?: string };

function PincodeField({
  value,
  onChange,
  busy,
  ok,
  error,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  busy: boolean;
  ok: boolean;
  error: string | null;
  autoFocus?: boolean;
}) {
  return (
    <label className="block">
      <span className="lang-hi mb-2 block text-[12.5px] font-semibold uppercase tracking-[0.06em] text-ink-3">पिनकोड · Pincode</span>
      <span
        className={cn(
          "flex h-12 items-center gap-3 rounded-2xl bg-surface px-4 hairline transition focus-within:shadow-[0_0_0_4px_var(--brand-soft)]",
          error && "shadow-[0_0_0_2px_var(--danger)]",
        )}
      >
        <MapPin className="size-4 shrink-0 text-ink-3" aria-hidden />
        <input
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          autoComplete="postal-code"
          placeholder="400059"
          autoFocus={autoFocus}
          className="h-full w-full bg-transparent text-[18px] tracking-[0.12em] text-ink outline-none tabular placeholder:text-ink-3 placeholder:tracking-[0.12em]"
          aria-label="Pincode"
          aria-invalid={!!error}
        />
        {busy ? <Loader2 className="size-4 shrink-0 animate-spin text-ink-3" /> : ok ? <Check className="size-4 shrink-0 text-ok" strokeWidth={3} /> : null}
      </span>
      {error && <span className="mt-1.5 block text-[12.5px] text-danger">{error}</span>}
    </label>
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
