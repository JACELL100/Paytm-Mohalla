"use client";

import { useRouter } from "next/navigation";
import { createElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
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
import { useLang } from "@/lib/i18n";
import { productIcon, shopIcon } from "@/lib/icons";
import { formatIndian, indianDigits, isValidIndianMobile, toE164 } from "@/lib/phone";
import { Logo } from "@/components/ui/Logo";
import { Button } from "@/components/ui/Button";
import { LangToggle } from "@/components/ui/LangToggle";
import { Segmented, Skeleton } from "@/components/ui/primitives";
import { spring } from "@/components/ui/motion";
import { Toaster, toast } from "@/components/ui/Toaster";
import { MapPicker } from "./MapPicker";
import type { Lang, MeResponse, Role } from "@/lib/types";
import type { Cell, GeoPincode, OnboardingOptions, ShopCategoryId } from "@/lib/live-types";

const slide = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: spring },
  exit: { opacity: 0, y: -6, transition: { duration: 0.16 } },
};
const WALLET_RE = /^0x[0-9a-fA-F]{40}$/;
const FALLBACK_CENTER = { lat: 19.1136, lng: 72.8797 };
const PIN_RE = /^[1-9][0-9]{5}$/;

type Pt = { lat: number; lng: number };

function useGeolocate(onFound: (p: Pt) => void) {
  const { tx } = useLang();
  const [busy, setBusy] = useState(false);
  /** `auto`: the silent first attempt when the map opens. On failure it shows no error toast, only the map hint. */
  const locate = useCallback(
    (auto = false) => {
      if (!("geolocation" in navigator)) {
        if (!auto)
          toast(tx("Location isn't available here", "यहाँ लोकेशन उपलब्ध नहीं है"), {
            body: tx("Tap the map to drop a pin instead.", "नक्शे पर टैप करके pin लगाएँ।"),
            tone: "error",
          });
        return;
      }
      setBusy(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setBusy(false);
          // Laptops have no GPS: browsers fall back to Wi-Fi or IP location, which can be another city entirely
          // (ISPs often route Mumbai traffic via Bengaluru). Trust the fix only as far as its reported accuracy.
          const acc = pos.coords.accuracy; // metres
          const km = Math.round(acc / 1000);
          if (acc > 50_000 || (auto && acc > 2_000)) {
            if (!auto)
              toast(tx("Your browser couldn't find you precisely", "ब्राउज़र आपकी सही लोकेशन नहीं ढूँढ पाया"), {
                body: tx(
                  `Its guess was off by about ${km} km. Tap the map on your shop instead (a phone with GPS works best).`,
                  `उसका अनुमान लगभग ${km} km गलत था। नक्शे पर अपनी दुकान पर टैप करें (GPS वाला फ़ोन सबसे सही रहता है)।`,
                ),
                tone: "error",
              });
            return;
          }
          onFound({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          if (acc > 2_000)
            toast(tx(`Approximate location (±${km} km)`, `अनुमानित लोकेशन (±${km} km)`), {
              body: tx("Drag the pin to your exact spot.", "pin खींचकर सही जगह पर रखें।"),
            });
        },
        (err) => {
          setBusy(false);
          if (auto) return;
          toast(
            err.code === err.PERMISSION_DENIED
              ? tx("Location permission denied", "लोकेशन की अनुमति नहीं मिली")
              : tx("Couldn't get your location", "आपकी लोकेशन नहीं मिल पाई"),
            {
              body: tx("Tap the map to drop a pin on your shop instead.", "नक्शे पर अपनी दुकान पर टैप करके pin लगाएँ।"),
              tone: "error",
            },
          );
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
      );
    },
    [onFound, tx],
  );
  return { locate, busy };
}

export function LiveOnboarding() {
  const router = useRouter();
  const { tx } = useLang();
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
      toast(tx("Couldn't finish setup", "सेटअप पूरा नहीं हो पाया"), { body: errorMessage(e), tone: "error" });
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
          className="h-full w-full object-cover object-left opacity-85 dark:opacity-15"
        />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(245,246,248,0.34)_0%,rgba(245,246,248,0.58)_55%,rgba(245,246,248,0.72)_100%)] dark:bg-[linear-gradient(180deg,rgba(2,6,18,0.88)_0%,var(--bg)_85%)]" />
      </div>
      <Toaster />
      <header className="glass-bar sticky top-0 z-[800]">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-5">
          <Logo size={30} paytmPrefix />
          <div className="flex items-center gap-4">
            {role && role !== "ops" && (
              <div className="hidden items-center gap-1.5 sm:flex" aria-label={`Step ${step + 1} of ${total}`}>
                {Array.from({ length: total }, (_, i) => (
                  <motion.span
                    key={i}
                    className={cn("h-1.5 rounded-full transition-colors duration-300", i <= step ? "bg-navy dark:bg-brand" : "bg-surface-3")}
                    animate={{ width: i === step ? 22 : 6 }}
                    transition={spring}
                  />
                ))}
              </div>
            )}
            <LangToggle />
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-3xl px-5 pb-40 pt-6 sm:pt-10">
        {!o ? (
          opts.error ? (
            <div className="surface-card mt-10 p-6">
              <p className="text-[16px] font-semibold tracking-[-0.015em] text-ink">{tx("Couldn't load sign-up", "साइन-अप लोड नहीं हुआ")}</p>
              <p className="mt-1 text-[14px] text-ink-2">{errorMessage(opts.error)}</p>
              <Button className="mt-4" size="sm" onClick={() => void opts.refresh()}>
                {tx("Try again", "फिर कोशिश करें")}
              </Button>
            </div>
          ) : (
            <div className="mt-6 space-y-3">
              <Skeleton className="h-12 w-80" />
              <div className="grid gap-3 sm:grid-cols-3">
                <Skeleton className="h-44 rounded-[22px]" />
                <Skeleton className="h-44 rounded-[22px]" />
              </div>
            </div>
          )
        ) : step === 0 || !role ? (
          <RolePick
            options={o}
            role={role}
            onPick={setRole}
            onNext={() =>
              role === "ops" ? void finish(() => api.onboarding("ops"), tx("Welcome to Paytm Ops", "Paytm Ops में स्वागत है")) : setStep(1)
            }
            saving={saving}
          />
        ) : role === "merchant" ? (
          <MerchantFlow
            options={o}
            step={step}
            setStep={setStep}
            defaultOwner={me.data?.profile.display_name ?? ""}
            saving={saving}
            onSubmit={(b) => finish(() => liveApi.onboardMerchant(b), tx("Your shop is live on Mohalla", "आपकी दुकान Mohalla पर है"))}
            onBackToRoles={() => setStep(0)}
          />
        ) : (
          <DistributorFlow
            options={o}
            step={step}
            setStep={setStep}
            saving={saving}
            onSubmit={(b) => finish(() => liveApi.onboardDistributor(b), tx("You're set up as a distributor", "आप distributor के रूप में जुड़ गए"))}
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
  const { tx } = useLang();
  const roles: { role: Role; title: string; body: string; icon: LucideIcon }[] = [
    {
      role: "merchant",
      title: tx("I run a shop", "मेरी दुकान है"),
      body: tx(
        "Join pools with nearby shops, save on every case, pay later with Pool Credit.",
        "पास की दुकानों के साथ pool में जुड़ें, हर पेटी पर बचत करें, Pool Credit से बाद में चुकाएँ।",
      ),
      icon: Store,
    },
    {
      role: "distributor",
      title: tx("I'm a distributor", "मैं distributor हूँ"),
      body: tx("Publish schemes, start pools, get paid from escrow on delivery.", "स्कीम डालें, pool शुरू करें, डिलीवरी पर escrow से भुगतान पाएँ।"),
      icon: Truck,
    },
  ];
  if (options.ops_allowed)
    roles.push({
      role: "ops",
      title: tx("Paytm team", "Paytm टीम"),
      body: tx("See the live network, KPIs and calls.", "लाइव नेटवर्क, KPI और कॉल देखें।"),
      icon: LayoutDashboard,
    });
  return (
    <motion.div key="roles" {...slide}>
      <p className="eyebrow">{tx("Welcome to Mohalla", "Mohalla में आपका स्वागत है")}</p>
      <h1 className="display mt-2 text-[34px] text-ink sm:text-[46px]">{tx("How will you use Mohalla?", "आप Mohalla कैसे इस्तेमाल करेंगे?")}</h1>
      <p className="mt-3 text-[15.5px] leading-relaxed text-ink-2">{tx("One role per account. It takes about a minute.", "हर अकाउंट का एक ही रोल। बस एक मिनट लगेगा।")}</p>
      <div className={cn("mt-9 grid gap-3", roles.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
        {roles.map((r, i) => {
          const active = role === r.role;
          return (
            <motion.button
              key={r.role}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring, delay: 0.06 + i * 0.05 }}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.985 }}
              onClick={() => onPick(r.role)}
              aria-pressed={active}
              className={cn(
                "surface-card relative flex flex-col items-start p-5 text-left transition-shadow duration-300 hover:shadow-[inset_0_0_0_1px_var(--line),var(--shadow-lift)]",
                active && "shadow-[inset_0_0_0_2px_var(--brand),var(--shadow-lift)] hover:shadow-[inset_0_0_0_2px_var(--brand),var(--shadow-lift)]",
              )}
            >
              <span
                className={cn(
                  "grid size-11 place-items-center rounded-[14px] transition-colors duration-300",
                  active ? "bg-navy text-white dark:bg-brand dark:text-[#00142e]" : "bg-surface-2 text-ink-2",
                )}
              >
                <r.icon className="size-5" strokeWidth={1.8} />
              </span>
              <span className="mt-6 text-[17px] font-semibold tracking-[-0.02em] text-ink">{r.title}</span>
              <span className="mt-1.5 text-[13.5px] leading-snug text-ink-2">{r.body}</span>
              <AnimatePresence>
                {active && (
                  <motion.span
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.6, opacity: 0 }}
                    transition={spring}
                    className="absolute right-4 top-4 grid size-6 place-items-center rounded-full bg-brand text-[#00213f]"
                  >
                    <Check className="size-3.5" strokeWidth={3} />
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.button>
          );
        })}
      </div>
      <Footer>
        <span />
        <Button size="lg" onClick={onNext} loading={saving} disabled={!role} className="min-w-40">
          {tx("Continue", "आगे बढ़ें")} <ArrowRight className="size-4" />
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
  const { lang: siteLang, tx } = useLang();
  const [shop, setShop] = useState("");
  const [owner, setOwner] = useState<string | null>(null);
  const [cat, setCat] = useState<ShopCategoryId | null>(null);
  // The shop's app & call language starts from the site language the visitor is using.
  const [shopLang, setShopLang] = useState<Lang>(siteLang);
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
    error: pincode.length === 6 && !pinValid ? tx("That isn't a valid pincode", "यह सही पिनकोड नहीं है") : (pinDone?.error ?? null),
  };
  const autoArea = useRef("");
  const pinFromMap = useRef(false);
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
          seq.current++;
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
  const can2 = !!pin && (pincode.length === 0 || PIN_RE.test(pincode));
  const can3 = phoneOk && dataOk;

  const submit = () =>
    onSubmit({
      shop_name: shop.trim(),
      owner_name: ownerName.trim(),
      category: cat!,
      lang: shopLang,
      lat: pin!.lat,
      lng: pin!.lng,
      area_name: area.trim() || undefined,
      ...(PIN_RE.test(pincode) ? { pincode } : {}),
      ...(phone.trim() ? { phone: toE164(phone), consent: callOk } : {}),
    });

  return (
    <AnimatePresence mode="wait">
      {step === 1 && (
        <motion.div key="m1" {...slide}>
          <StepTitle
            eyebrow={tx("Step 1 of 3", "चरण 1 / 3")}
            title={tx("Your shop", "आपकी दुकान")}
            sub={tx(
              "This is how nearby shops and distributors will see you. Shop names are never shown to other shops.",
              "पास की दुकानें और distributor आपको ऐसे देखेंगे। दुकान का नाम दूसरी दुकानों को कभी नहीं दिखता।",
            )}
          />
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <TextField label={tx("Shop name", "दुकान का नाम")} value={shop} onChange={setShop} placeholder={tx("e.g. Sai Kirana Stores", "जैसे साई किराना स्टोर्स")} autoFocus />
            <TextField label={tx("Owner name", "मालिक का नाम")} value={ownerName} onChange={setOwner} placeholder={tx("e.g. Suresh Patil", "जैसे सुरेश पाटिल")} />
          </div>
          <FieldLabel className="mt-8">{tx("Shop type", "दुकान का प्रकार")}</FieldLabel>
          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {options.shop_categories.map((c) => (
              <Chip key={c.id} active={cat === c.id} onClick={() => setCat(c.id)}>
                <span
                  className={cn(
                    "grid size-9 shrink-0 place-items-center rounded-xl transition-colors duration-200",
                    cat === c.id ? "bg-brand-soft text-brand-ink" : "bg-surface-2 text-ink-2",
                  )}
                  aria-hidden
                >
                  {createElement(shopIcon(c.id), { className: "size-[18px]", strokeWidth: 1.8 })}
                </span>
                <span className="min-w-0 truncate text-left text-[14.5px] font-medium tracking-[-0.01em] text-ink">{tx(c.label_en, c.label_hi)}</span>
              </Chip>
            ))}
          </div>
          <FieldLabel className="mt-8">{tx("Language for the app and calls", "ऐप और कॉल की भाषा")}</FieldLabel>
          <Segmented<Lang>
            className="mt-2.5"
            layoutId="onb-shop-lang"
            value={shopLang}
            onChange={setShopLang}
            ariaLabel={tx("Language for the app and calls", "ऐप और कॉल की भाषा")}
            options={[
              { value: "en", label: "English" },
              { value: "hi", label: <span className="lang-hi">हिंदी</span> },
            ]}
          />
          <Footer>
            <BackButton onClick={onBackToRoles}>{tx("Change role", "रोल बदलें")}</BackButton>
            <Button size="lg" onClick={() => setStep(2)} disabled={!can1} className="min-w-40">
              {tx("Next", "आगे")} <ArrowRight className="size-4" />
            </Button>
          </Footer>
        </motion.div>
      )}

      {step === 2 && (
        <motion.div key="m2" {...slide}>
          <StepTitle
            eyebrow={tx("Step 2 of 3", "चरण 2 / 3")}
            title={tx("Where is your shop?", "दुकान कहाँ है?")}
            sub={tx(
              "Enter your shop's pincode or tap your location — then drag the pin or tap the map to place it exactly on your shop.",
              "अपनी दुकान का पिनकोड डालें या लोकेशन टैप करें — फिर pin खींचकर ठीक दुकान पर रखें।",
            )}
          />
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
                <p className="text-[13px] text-ink-3">{pinLookup.busy ? tx("Finding your area…", "इलाका ढूँढ रहे हैं…") : tx("Or tap “My location” / click on the map below.", "या नीचे “मेरी लोकेशन” दबाएँ / नक्शे पर टैप करें।")}</p>
              )}
            </div>
          </div>
          <div className="relative mt-5 h-[360px] overflow-hidden rounded-[22px] shadow-[inset_0_0_0_1px_var(--line),var(--shadow-card)] sm:h-[440px]">
            <MapPicker center={pin ?? options.default_center ?? FALLBACK_CENTER} pin={pin} onPick={drop} zoom={pinInfo && !geo.cell ? 15 : 16} />
            <div className="pointer-events-none absolute inset-x-3 top-3 z-[500] flex items-start justify-between gap-2">
              <span className="glass pointer-events-auto inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[12.5px] font-medium text-ink-2 shadow-[inset_0_0_0_1px_var(--line),var(--shadow-soft)]">
                {locating && <Loader2 className="size-3.5 animate-spin" />}
                {pin
                  ? tx("Drag the pin or tap the map to adjust", "pin खींचें या नक्शे पर टैप करें")
                  : locating
                    ? tx("Finding your location…", "आपकी लोकेशन ढूँढ रहे हैं…")
                    : tx("Tap the map on your shop", "नक्शे पर अपनी दुकान पर टैप करें")}
              </span>
              <Button size="sm" variant="primary" className="pointer-events-auto" onClick={() => locate()} loading={locating}>
                {!locating && <Crosshair className="size-3.5" />} {tx("My location", "मेरी लोकेशन")}
              </Button>
            </div>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <TextField
              label={tx("Area name", "इलाका")}
              value={area}
              onChange={setArea}
              placeholder={
                pin
                  ? geo.busy
                    ? tx("Looking up the area…", "इलाका ढूँढ रहे हैं…")
                    : tx("e.g. Marol, Andheri East", "जैसे मरोल, अंधेरी ईस्ट")
                  : tx("Drop a pin first", "पहले pin लगाएँ")
              }
              icon={geo.busy ? Loader2 : MapPin}
              spin={geo.busy}
            />
            {pin && (
              <p className="pb-3.5 font-mono text-[11.5px] text-ink-3 tabular">
                {pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}
              </p>
            )}
          </div>
          {pin && geo.source === "none" && !geo.busy && (
            <p className="mt-2 text-[12.5px] text-ink-3">{tx("Couldn't look up the area name. Type it in (optional).", "इलाके का नाम नहीं मिला। खुद लिखें (ज़रूरी नहीं)।")}</p>
          )}
          {pin && geo.source === "osm" && (
            <p className="mt-2 text-[12px] text-ink-3">{tx("Area from © OpenStreetMap contributors. Edit it if it's not right.", "इलाका © OpenStreetMap contributors से। गलत हो तो बदलें।")}</p>
          )}
          <Footer>
            <BackButton onClick={() => setStep(1)}>{tx("Back", "पीछे")}</BackButton>
            <Button size="lg" onClick={() => setStep(3)} disabled={!can2} className="min-w-40">
              {tx("Next", "आगे")} <ArrowRight className="size-4" />
            </Button>
          </Footer>
        </motion.div>
      )}

      {step === 3 && (
        <motion.div key="m3" {...slide}>
          <StepTitle
            eyebrow={tx("Step 3 of 3", "चरण 3 / 3")}
            title={tx("Phone and consent", "फ़ोन और अनुमति")}
            sub={tx(
              "Mohalla Saathi, our AI assistant, can call you when a pool is closing, a delivery is coming, or a distributor is late.",
              "Mohalla साथी, हमारा AI सहायक, pool बंद होने, डिलीवरी आने या distributor के देर होने पर आपको कॉल कर सकता है।",
            )}
          />
          <div className="mt-8 max-w-md">
            <FieldLabel>{tx("Mobile number", "मोबाइल नंबर")}</FieldLabel>
            <label
              className={cn(
                "mt-2 flex h-14 items-center gap-3 rounded-2xl bg-surface px-4 shadow-[inset_0_0_0_1px_var(--line-strong)] transition-shadow duration-200 focus-within:shadow-[inset_0_0_0_1px_var(--brand),0_0_0_4px_var(--brand-soft)]",
                !phoneOk && "shadow-[inset_0_0_0_1.5px_var(--danger)]",
              )}
            >
              <Phone className="size-4 text-ink-3" aria-hidden />
              <span className="text-[16px] font-medium text-ink-2 tabular">+91</span>
              <input
                inputMode="tel"
                autoComplete="tel-national"
                value={formatIndian(phone)}
                onChange={(e) => setPhone(indianDigits(e.target.value))}
                placeholder="98765 43210"
                className="h-full w-full bg-transparent text-[18px] tracking-[0.02em] text-ink outline-none tabular placeholder:text-ink-3"
                aria-label={tx("Mobile number", "मोबाइल नंबर")}
              />
              {phone && isValidIndianMobile(phone) && <Check className="size-4 text-ok" strokeWidth={3} />}
            </label>
            {!phoneOk && <p className="mt-1.5 text-[12.5px] text-danger">{tx("Enter a 10-digit Indian mobile number.", "10 अंकों का भारतीय मोबाइल नंबर डालें।")}</p>}
            {!phone.trim() && (
              <p className="mt-1.5 text-[12.5px] text-ink-3">{tx("Optional. You can add it later from the Phone screen.", "ज़रूरी नहीं। बाद में Phone स्क्रीन से जोड़ सकते हैं।")}</p>
            )}
          </div>
          <div className="mt-7 grid gap-3">
            <Consent
              checked={callOk && !!phone.trim()}
              disabled={!phone.trim()}
              onChange={setCallOk}
              icon={Phone}
              title={tx(
                "Mohalla Saathi, an AI assistant, may call me about pools, deliveries and repayments (9 am to 8 pm).",
                "Mohalla साथी (AI) मुझे pool, डिलीवरी और किस्त के बारे में कॉल कर सकता है — सुबह 9 से रात 8 बजे तक।",
              )}
              note={tx("It never asks for OTP, PIN or card details.", "यह कभी OTP, PIN या कार्ड की जानकारी नहीं माँगता।")}
            />
            <Consent
              checked={dataOk}
              onChange={setDataOk}
              icon={ShieldCheck}
              title={tx(
                "My sales data (what I upload) may be used only to forecast my demand and decide Pool Credit.",
                "मेरी बिक्री का डेटा (जो मैं upload करूँ) सिर्फ़ मेरी माँग का अनुमान और Pool Credit तय करने में इस्तेमाल हो।",
              )}
              note={tx("Other shops never see it.", "दूसरी दुकानें इसे कभी नहीं देखतीं।")}
            />
          </div>
          <p className="mt-6 flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-3">
            <Wallet className="mt-0.5 size-3.5 shrink-0" />
            {tx(
              "A Mohalla wallet is created for your shop automatically. It starts at ₹0, and Pool Credit can cover your first order.",
              "आपकी दुकान के लिए Mohalla wallet अपने-आप बनता है। यह ₹0 से शुरू होता है, और Pool Credit आपका पहला ऑर्डर कवर कर सकता है।",
            )}
          </p>
          <Footer>
            <BackButton onClick={() => setStep(2)}>{tx("Back", "पीछे")}</BackButton>
            <Button size="lg" onClick={submit} loading={saving} disabled={!can3 || !can1 || !can2} className="min-w-44">
              {tx("Create shop", "दुकान बनाएँ")}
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
  const { tx } = useLang();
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
        .catch((e) => alive && toast(tx("Couldn't load map cells", "नक्शे के cells लोड नहीं हुए"), { body: errorMessage(e), tone: "error" }))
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
          <StepTitle
            eyebrow={tx("Step 1 of 2", "चरण 1 / 2")}
            title={tx("Your company", "आपकी कंपनी")}
            sub={tx("Shops see your company name on every pool you start.", "आपके शुरू किए हर pool पर दुकानें आपकी कंपनी का नाम देखती हैं।")}
          />
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <TextField label={tx("Company name", "कंपनी का नाम")} value={name} onChange={setName} placeholder={tx("e.g. Shree Sai Distributors", "जैसे श्री साई डिस्ट्रीब्यूटर्स")} autoFocus />
            <TextField
              label={tx("Phone (+91)", "फ़ोन (+91)")}
              value={formatIndian(phone)}
              onChange={(v) => setPhone(indianDigits(v))}
              placeholder="98765 43210"
              icon={Phone}
              inputMode="tel"
              invalid={!phoneOk}
            />
          </div>
          <FieldLabel className="mt-8">{tx("What do you supply? (optional)", "आप क्या सप्लाई करते हैं? (ज़रूरी नहीं)")}</FieldLabel>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {options.product_categories.map((c) => {
              const on = cats.has(c.id);
              return (
                <motion.button
                  key={c.id}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => toggleCat(c.id)}
                  aria-pressed={on}
                  className={cn(
                    "inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13.5px] font-medium tracking-[-0.01em] transition-[background-color,color,box-shadow] duration-200",
                    on
                      ? "bg-navy text-white dark:bg-brand dark:text-[#00142e]"
                      : "bg-surface text-ink-2 shadow-[inset_0_0_0_1px_var(--line-strong)] hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  {createElement(productIcon(c.id), { className: "size-4", strokeWidth: 1.8, "aria-hidden": true })}
                  {tx(c.label_en, c.label_hi)}
                </motion.button>
              );
            })}
          </div>
          <div className="mt-8 max-w-xl">
            <TextField
              label={tx("Payout wallet address (optional)", "भुगतान wallet पता (ज़रूरी नहीं)")}
              value={wallet}
              onChange={setWallet}
              placeholder={tx("0x… Leave empty and we create one for you", "0x… खाली छोड़ें, हम आपके लिए बना देंगे")}
              icon={Wallet}
              invalid={!walletOk}
              mono
            />
            {!walletOk && (
              <p className="mt-1.5 text-[12.5px] text-danger">{tx("That isn't a valid 0x address (42 characters).", "यह सही 0x पता नहीं है (42 अक्षर)।")}</p>
            )}
          </div>
          <Footer>
            <BackButton onClick={onBackToRoles}>{tx("Change role", "रोल बदलें")}</BackButton>
            <Button size="lg" onClick={() => setStep(2)} disabled={!can1} className="min-w-40">
              {tx("Next: coverage", "आगे: कवरेज")} <ArrowRight className="size-4" />
            </Button>
          </Footer>
        </motion.div>
      )}
      {step === 2 && (
        <motion.div key="d2" {...slide}>
          <StepTitle
            eyebrow={tx("Step 2 of 2", "चरण 2 / 2")}
            title={tx("Where do you deliver?", "आप कहाँ डिलीवर करते हैं?")}
            sub={tx(
              "Drop a pin on your warehouse and set a radius. Tap a hexagon to add or remove it. Pools only invite shops inside your coverage.",
              "अपने गोदाम पर pin लगाएँ और दायरा चुनें। किसी hexagon को जोड़ने या हटाने के लिए टैप करें। Pool सिर्फ़ आपके कवरेज की दुकानों को बुलाते हैं।",
            )}
          />
          <div className="relative mt-7 h-[400px] overflow-hidden rounded-[22px] shadow-[inset_0_0_0_1px_var(--line),var(--shadow-card)] sm:h-[460px]">
            <MapPicker center={pin ?? center} pin={pin ?? center} onPick={setPin} cells={cells} selected={selected} onToggleCell={toggleCell} radiusKm={radius} zoom={13} />
            <div className="pointer-events-none absolute inset-x-3 top-3 z-[500] flex items-start justify-between gap-2">
              <span className="glass pointer-events-auto inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[12.5px] font-medium text-ink-2 tabular shadow-[inset_0_0_0_1px_var(--line),var(--shadow-soft)]">
                {loadingCells && <Loader2 className="size-3.5 animate-spin" />}
                {selected.size} {selected.size === 1 ? tx("cell", "cell") : tx("cells", "cells")} · {shops}{" "}
                {shops === 1 ? tx("Mohalla shop today", "Mohalla दुकान आज") : tx("Mohalla shops today", "Mohalla दुकानें आज")}
              </span>
              <Button size="sm" className="pointer-events-auto" onClick={() => locate()} loading={locating}>
                {!locating && <Crosshair className="size-3.5" />} {tx("My location", "मेरी लोकेशन")}
              </Button>
            </div>
          </div>
          <div className="surface-card mt-5 max-w-xl p-5">
            <div className="flex items-center justify-between">
              <FieldLabel>{tx("Delivery radius", "डिलीवरी का दायरा")}</FieldLabel>
              <span className="text-[17px] font-semibold tracking-[-0.02em] text-ink tabular">{radius.toFixed(1)} km</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={15}
              step={0.5}
              value={radius}
              onChange={(e) => setRadius(Number(e.target.value))}
              className="mt-3 w-full accent-[var(--brand)]"
              aria-label={tx("Delivery radius in kilometres", "डिलीवरी का दायरा, किलोमीटर में")}
            />
            <div className="mt-1 flex justify-between text-[11.5px] text-ink-3 tabular">
              <span>0.5 km</span>
              <span>15 km</span>
            </div>
          </div>
          <Footer>
            <BackButton onClick={() => setStep(1)}>{tx("Back", "पीछे")}</BackButton>
            <Button
              size="lg"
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
              {tx("Finish setup", "सेटअप पूरा करें")}
            </Button>
          </Footer>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ------------------------------------------------------------------ bits */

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
      <span className="eyebrow mb-2 block">पिनकोड · Pincode</span>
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

function StepTitle({ eyebrow, title, sub }: { eyebrow: string; title: string; sub: string }) {
  return (
    <div>
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="display mt-2 text-[32px] text-ink sm:text-[42px]">{title}</h1>
      <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-ink-2">{sub}</p>
    </div>
  );
}

function FieldLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-[13px] font-medium tracking-[-0.005em] text-ink-2", className)}>{children}</p>;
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
      <span className="mb-2 block text-[13px] font-medium tracking-[-0.005em] text-ink-2">{label}</span>
      <span
        className={cn(
          "flex h-12 items-center gap-3 rounded-2xl bg-surface px-4 shadow-[inset_0_0_0_1px_var(--line-strong)] transition-shadow duration-200 focus-within:shadow-[inset_0_0_0_1px_var(--brand),0_0_0_4px_var(--brand-soft)]",
          invalid && "shadow-[inset_0_0_0_1.5px_var(--danger)]",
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
      whileTap={{ scale: 0.975 }}
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "relative flex items-center gap-3 rounded-2xl bg-surface p-3 pr-7 transition-shadow duration-200",
        active
          ? "shadow-[inset_0_0_0_2px_var(--brand),var(--shadow-soft)]"
          : "shadow-[inset_0_0_0_1px_var(--line-strong)] hover:shadow-[inset_0_0_0_1px_var(--line-strong),var(--shadow-soft)]",
        className,
      )}
    >
      {children}
      <AnimatePresence>
        {active && (
          <motion.span
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.5, opacity: 0 }}
            transition={spring}
            className="absolute right-2.5 top-2.5 grid size-4 place-items-center rounded-full bg-brand text-[#00213f]"
          >
            <Check className="size-2.5" strokeWidth={3.5} />
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}

function Consent({
  checked,
  onChange,
  title,
  note,
  icon: Icon,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  title: string;
  note: string;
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
        "press flex items-start gap-3.5 rounded-[20px] bg-surface p-4 text-left disabled:opacity-50",
        checked ? "shadow-[inset_0_0_0_2px_var(--brand),var(--shadow-soft)]" : "shadow-[inset_0_0_0_1px_var(--line-strong)]",
      )}
    >
      <span
        className={cn(
          "mt-0.5 grid size-[22px] shrink-0 place-items-center rounded-[7px] transition-colors duration-200",
          checked ? "bg-brand text-[#00213f]" : "shadow-[inset_0_0_0_1.5px_var(--line-strong)]",
        )}
      >
        {checked && <Check className="size-3.5" strokeWidth={3.5} />}
      </span>
      <span className="min-w-0">
        <span className="flex items-start gap-2 text-[14.5px] font-medium leading-snug tracking-[-0.01em] text-ink">
          <Icon className="mt-0.5 size-4 shrink-0 text-brand-ink" aria-hidden /> {title}
        </span>
        <span className="mt-1 block pl-6 text-[12.5px] leading-snug text-ink-3">{note}</span>
      </span>
    </button>
  );
}

function BackButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="press inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[14px] font-medium text-ink-2 hover:bg-surface-2 hover:text-ink">
      <ArrowLeft className="size-4" /> {children}
    </button>
  );
}

function Footer({ children }: { children: React.ReactNode }) {
  return (
    <div className="glass fixed inset-x-0 bottom-0 z-[700] shadow-[inset_0_1px_0_var(--line)]">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
    </div>
  );
}
