/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock of the "Live mode & onboarding" API (docs/API_CONTRACT.md). Hooked into ./server.ts.
// Onboarding, geo, schemes and start-a-pool work in both mock modes; with `?live=1` the mock also behaves
// like DEMO_MODE=false: /health.demo_mode=false, no demo accounts, and merchant/ops reads only see real
// (mock-signed-up) shops, distributors and pools.

import { MOCK_USER_PREFIX, mockLiveEnabled } from "./flags";

export const LIVE_NOT_MINE = Symbol("live-not-mine");

const MIN_POOL_SHOPS = 2;
const MAROL = { lat: 19.1136, lng: 72.8797 };
const HEX_KM = 1.22; // ~ H3 res-7 edge length
const SQ3 = Math.sqrt(3);

const SHOP_CATEGORIES = [
  { id: "kirana", label_en: "Kirana / general store", label_hi: "किराना", emoji: "🛒" },
  { id: "chai", label_en: "Chai & snacks stall", label_hi: "चाय-नाश्ता", emoji: "☕" },
  { id: "pharmacy", label_en: "Pharmacy", label_hi: "मेडिकल", emoji: "💊" },
  { id: "sweets", label_en: "Sweet shop", label_hi: "मिठाई", emoji: "🍬" },
  { id: "dairy", label_en: "Dairy", label_hi: "डेयरी", emoji: "🥛" },
  { id: "bakery", label_en: "Bakery", label_hi: "बेकरी", emoji: "🍞" },
];
const PRODUCT_CATEGORIES = [
  { id: "cold_drinks", label_en: "Cold drinks", label_hi: "ठंडे पेय", emoji: "🥤" },
  { id: "snacks", label_en: "Snacks", label_hi: "नमकीन / चिप्स", emoji: "🍟" },
  { id: "staples", label_en: "Staples", label_hi: "राशन", emoji: "🌾" },
  { id: "oil_ghee", label_en: "Oil & ghee", label_hi: "तेल-घी", emoji: "🛢️" },
  { id: "dairy", label_en: "Dairy", label_hi: "डेयरी", emoji: "🥛" },
  { id: "bakery", label_en: "Bakery", label_hi: "बेकरी", emoji: "🍞" },
  { id: "tea_coffee", label_en: "Tea & coffee", label_hi: "चाय-कॉफ़ी", emoji: "🍵" },
  { id: "personal_care", label_en: "Personal care", label_hi: "साबुन-शैम्पू", emoji: "🧴" },
  { id: "sweets", label_en: "Sweets", label_hi: "मिठाई", emoji: "🍬" },
];
// shop type → product categories it usually stocks (for "stocking" reach)
const STOCKS: Record<string, string[]> = {
  kirana: ["staples", "oil_ghee", "cold_drinks", "snacks", "dairy", "bakery", "tea_coffee", "personal_care", "sweets"],
  chai: ["tea_coffee", "snacks", "bakery", "cold_drinks", "dairy"],
  pharmacy: ["personal_care", "cold_drinks", "snacks"],
  sweets: ["sweets", "dairy", "snacks", "cold_drinks"],
  dairy: ["dairy", "sweets", "bakery", "cold_drinks", "tea_coffee"],
  bakery: ["bakery", "snacks", "cold_drinks", "dairy"],
};
const LOCALITIES = [
  { name: "Marol, Andheri East", lat: 19.1136, lng: 72.8797 },
  { name: "Chakala, Andheri East", lat: 19.1105, lng: 72.8605 },
  { name: "Saki Naka", lat: 19.1032, lng: 72.8878 },
  { name: "JB Nagar, Andheri East", lat: 19.1067, lng: 72.8668 },
  { name: "Powai", lat: 19.1176, lng: 72.906 },
  { name: "Seepz, Andheri East", lat: 19.1269, lng: 72.8737 },
  { name: "Vile Parle East", lat: 19.0996, lng: 72.8493 },
];
const SKU_CATS: Record<string, string> = {
  "🥤": "cold_drinks", "🍟": "snacks", "🛢️": "oil_ghee", "🍚": "staples", "🍵": "tea_coffee", "🧺": "personal_care", "💧": "cold_drinks",
};
const NAME_HI: Record<string, string> = {
  "Cola 2L": "कोला 2 लीटर", "Masala Chips 50g": "मसाला चिप्स 50g", "Sunflower Oil 1L": "सूरजमुखी तेल 1L", "Basmati Rice 5kg": "बासमती चावल 5kg",
  "Tea Leaves 1kg": "चाय पत्ती 1kg", "Detergent 1kg": "डिटर्जेंट 1kg", "Mineral Water 1L": "पानी की बोतल 1L",
};

/* ------------------------------------------------------------------ fake H3 (flat hex grid around Marol) */

const kmLat = 110.574;
const kmLng = 111.32 * Math.cos((MAROL.lat * Math.PI) / 180);
const toKm = (lat: number, lng: number) => ({ x: (lng - MAROL.lng) * kmLng, y: (lat - MAROL.lat) * kmLat });
const toLL = (x: number, y: number) => ({ lat: MAROL.lat + y / kmLat, lng: MAROL.lng + x / kmLng });
const cellId = (q: number, r: number) => `mock7_${q}_${r}`;
function parseCell(id: string): [number, number] | null {
  const m = /^mock7_(-?\d+)_(-?\d+)$/.exec(id);
  return m ? [Number(m[1]), Number(m[2])] : null;
}
function cellCenter(q: number, r: number) {
  return toLL(HEX_KM * SQ3 * (q + r / 2), HEX_KM * 1.5 * r);
}
function cellOf(lat: number, lng: number): string {
  const { x, y } = toKm(lat, lng);
  const qf = ((SQ3 / 3) * x - y / 3) / HEX_KM;
  const rf = ((2 / 3) * y) / HEX_KM;
  let q = Math.round(qf);
  let r = Math.round(rf);
  const s = Math.round(-qf - rf);
  const dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(s - (-qf - rf));
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return cellId(q, r);
}
function distKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const A = toKm(a.lat, a.lng), B = toKm(b.lat, b.lng);
  return Math.hypot(A.x - B.x, A.y - B.y);
}
function cellView(s: any, id: string) {
  const qr = parseCell(id);
  if (!qr) return null;
  const c = cellCenter(qr[0], qr[1]);
  const { x, y } = toKm(c.lat, c.lng);
  const boundary = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i - 30);
    const p = toLL(x + HEX_KM * Math.cos(a), y + HEX_KM * Math.sin(a));
    return [Number(p.lat.toFixed(6)), Number(p.lng.toFixed(6))] as [number, number];
  });
  const merchants = realMerchants(s).filter((m: any) => (m.h3_r7 ?? cellOf(m.lat, m.lng)) === id).length;
  return { h3: id, center: { lat: Number(c.lat.toFixed(6)), lng: Number(c.lng.toFixed(6)) }, boundary, merchants };
}
function cellsAround(s: any, lat: number, lng: number, radius: number) {
  const home = parseCell(cellOf(lat, lng))!;
  const span = Math.ceil(radius / (HEX_KM * 1.5)) + 1;
  const out: any[] = [];
  for (let dq = -span; dq <= span; dq++)
    for (let dr = -span; dr <= span; dr++) {
      const q = home[0] + dq, r = home[1] + dr;
      const c = cellCenter(q, r);
      if ((dq === 0 && dr === 0) || distKm(c, { lat, lng }) <= radius) out.push(cellView(s, cellId(q, r)));
    }
  return out;
}

/* ------------------------------------------------------------------ state helpers */

interface SchemeRec {
  id: string;
  distributor_id: string;
  sku_id: string;
  case_price_paise: number;
  slabs: { min_cases: number; disc_bps: number }[];
  valid_from: string;
  valid_to: string;
  pool_ids: string[];
}
interface LiveState {
  merchants: string[];
  distributors: string[];
  pools: string[];
  schemes: SchemeRec[];
  since: number | null;
}
function L(s: any): LiveState {
  return (s.live ??= { merchants: [], distributors: [], pools: [], schemes: [], since: null });
}
const realMerchants = (s: any) => s.merchants.filter((m: any) => L(s).merchants.includes(m.id));
const realPools = (s: any) => s.pools.filter((p: any) => L(s).pools.includes(p.id));
const today = (ms: number) => new Date(ms + 5.5 * 3600000).toISOString().slice(0, 10);

export interface LiveCtx {
  s: any;
  method: string;
  path: string;
  M: (m: string, pattern: string) => Record<string, string> | null;
  query: URLSearchParams;
  body: any;
  token: string | null;
  now: number;
  h: {
    poolView: (s: any, p: any, viewer: any) => any;
    visible: (s: any, p: any) => any[];
    poolPrice: (p: any) => number;
    addTx: (s: any, kind: string) => { id: string };
    txRef: (s: any, id: string | null) => any;
    newId: () => string;
    randHex: (n: number) => string;
    iso: (ms: number) => string;
    error: (status: number, detail: string) => Error;
  };
}

function meResp(s: any, p: any) {
  const m = p.merchant_id ? s.merchants.find((x: any) => x.id === p.merchant_id) : null;
  return {
    profile: { id: p.id, role: p.role, display_name: p.display_name, lang: p.lang },
    merchant: m ? { ...m, lang: p.lang } : null,
    distributor: p.distributor_id ? s.distributors.find((d: any) => d.id === p.distributor_id) ?? null : null,
  };
}

function schemeView(c: LiveCtx, sc: SchemeRec) {
  const { s, now, h } = c;
  const sku = s.skus.find((k: any) => k.id === sc.sku_id);
  const openPool = sc.pool_ids.map((id) => s.pools.find((p: any) => p.id === id)).find((p: any) => p && p.status === "open");
  const t = today(now);
  return {
    id: sc.id,
    sku: { ...sku, name_hi: NAME_HI[sku.name] ?? sku.name },
    case_price_paise: sc.case_price_paise,
    slabs: sc.slabs,
    valid_from: sc.valid_from,
    valid_to: sc.valid_to,
    active: sc.valid_from <= t && sc.valid_to >= t,
    open_pool: openPool
      ? {
          id: openPool.id, status: openPool.status, target_cases: openPool.target_cases, deadline: h.iso(openPool.deadline),
          committed_cases: h.visible(s, openPool).reduce((a: number, m: any) => a + m.cases, 0),
        }
      : null,
    pools_started: sc.pool_ids.length,
  };
}

function skuCategory(sku: any): string {
  return sku.category ?? SKU_CATS[sku.emoji] ?? "staples";
}

function reachOf(c: LiveCtx, sc: SchemeRec) {
  const { s, now } = c;
  const d = s.distributors.find((x: any) => x.id === sc.distributor_id);
  const cover = new Set<string>(d?.coverage_h3 ?? []);
  const sku = s.skus.find((k: any) => k.id === sc.sku_id);
  const cat = skuCategory(sku);
  const inCover = realMerchants(s).filter((m: any) => cover.has(m.h3_r7 ?? cellOf(m.lat, m.lng)));
  const stocking = inCover.filter((m: any) => (STOCKS[m.category] ?? []).includes(cat));
  const invite = stocking.length ? stocking : inCover;
  const t = today(now);
  const active = sc.valid_from <= t && sc.valid_to >= t;
  const open = sc.pool_ids.some((id) => s.pools.find((p: any) => p.id === id)?.status === "open");
  const reason = !active
    ? "This scheme isn't valid today"
    : open
      ? "This scheme already has an open pool"
      : invite.length < MIN_POOL_SHOPS
        ? `Needs at least ${MIN_POOL_SHOPS} shops in your coverage (found ${invite.length})`
        : null;
  return {
    reach: { merchants: inCover.length, stocking: stocking.length, will_invite: invite.length, min_pool_shops: MIN_POOL_SHOPS, can_start: !reason, reason },
    invite,
    sku,
  };
}

function startPool(c: LiveCtx, sc: SchemeRec, target: number, hours: number, deliveryDays: number) {
  const { s, now, h } = c;
  const { reach, invite, sku } = reachOf(c, sc);
  if (!reach.can_start) throw h.error(409, reach.reason!);
  if (!sc.slabs.some((x) => x.min_cases === target)) throw h.error(422, "Target must be one of the scheme's slabs");
  const lat = invite.reduce((a: number, m: any) => a + m.lat, 0) / invite.length;
  const lng = invite.reduce((a: number, m: any) => a + m.lng, 0) / invite.length;
  const area = invite[0]?.area_name ?? "Your area";
  const per = Math.max(1, Math.round(target / Math.max(invite.length, 1)));
  const rec = {
    id: h.newId(), sku_id: sku.id, distributor_id: sc.distributor_id, target_cases: target, slabs: sc.slabs, base_price: sc.case_price_paise,
    deadline: now + hours * 3600000, delivery_deadline: now + hours * 3600000 + deliveryDays * 86400000, status: "open",
    center: { lat, lng, area_name: area }, pool_id_hex: h.randHex(32), create_tx_id: h.addTx(s, "create_pool").id, members: [],
    invites: invite.map((m: any) => ({ merchant_id: m.id, suggested_cases: per, reason: { event: "", uplift: 1, stock_units: 0, need_cases: per } })),
    reason: null,
  };
  s.pools.push(rec);
  sc.pool_ids.push(rec.id);
  L(s).pools.push(rec.id);
  const dist = s.distributors.find((x: any) => x.id === sc.distributor_id);
  const disc = Math.max(...sc.slabs.filter((x) => x.min_cases <= target).map((x) => x.disc_bps), 0) / 100;
  for (const m of invite)
    s.nudges.push({
      id: h.newId(), kind: "pool_invite", audio_url: null, pool_id: rec.id, created: now, heard: false, merchant_id: m.id,
      text_hi: `${dist?.name ?? "Distributor"} ने ${sku.name} का pool शुरू किया — ${target} case पर ${disc}% छूट। आपके लिए ${per} case सही रहेंगे।`,
      text_en: `${dist?.name ?? "A distributor"} started a ${sku.name} pool — ${disc}% off at ${target} cases. ${per} cases would suit you.`,
    });
  return rec;
}

/* ------------------------------------------------------------------ public (before auth) */

export function routeLivePublic(c: LiveCtx): any {
  const { s, M, token } = c;
  const live = mockLiveEnabled();
  if (token?.startsWith(MOCK_USER_PREFIX) && !s.profiles[token])
    s.profiles[token] = { id: c.h.newId(), role: null, display_name: "", lang: "hi", merchant_id: null, distributor_id: null };
  if (!live) return LIVE_NOT_MINE;
  if (M("GET", "/health")) return { status: "ok", auth_mode: "dev", chain_mode: "sepolia", llm: false, stt: false, demo_mode: false, min_pool_shops: MIN_POOL_SHOPS };
  if (M("GET", "/demo/accounts")) return [];
  if (M("GET", "/demo/state")) return { now: c.h.iso(c.now), demo_mode: false, clock_offset_minutes: 0 };
  if (c.method === "POST" && c.path.startsWith("/demo/")) throw c.h.error(404, "Not Found");
  return LIVE_NOT_MINE;
}

/** Mock pincode lookup: any valid PIN lands on one of the Mumbai mock localities (stable per PIN). */
function mockPincode(h: any, pin: string) {
  if (!/^[1-9][0-9]{5}$/.test(pin)) throw h.error(422, `'${pin.slice(0, 10)}' is not a 6-digit Indian pincode`);
  const n = [...pin].reduce((a, ch) => a * 31 + Number(ch), 7);
  const loc = LOCALITIES[Math.abs(n) % LOCALITIES.length];
  return {
    pincode: pin, lat: loc.lat, lng: loc.lng, radius_km: 2.5, area_name: `${loc.name}, Mumbai`, localities: [loc.name],
    district: "Mumbai", state: "Maharashtra", h3_r7: cellOf(loc.lat, loc.lng), source: "mock",
  };
}

/* ------------------------------------------------------------------ authenticated */

export function routeLive(c: LiveCtx, me: any): any {
  const { s, M, body, query, now, h } = c;
  const live = mockLiveEnabled();
  let a: Record<string, string> | null;
  const need = (role: string) => {
    if (me.role !== role) throw h.error(403, `This needs the ${role} role`);
  };

  /* onboarding & geo */
  if (M("GET", "/onboarding/options"))
    return { demo_mode: !live, ops_allowed: true, min_pool_shops: MIN_POOL_SHOPS, shop_categories: SHOP_CATEGORIES, product_categories: PRODUCT_CATEGORIES, default_center: MAROL };
  if (live && M("GET", "/onboarding/shops")) return [];
  if (live && M("POST", "/onboarding") && body?.role !== "ops") throw h.error(409, "In live mode use POST /onboarding/merchant or /onboarding/distributor");
  if (M("GET", "/geo/reverse")) {
    const lat = Number(query.get("lat")), lng = Number(query.get("lng"));
    const near = [...LOCALITIES].sort((x, y) => distKm(x, { lat, lng }) - distKm(y, { lat, lng }))[0];
    const far = distKm(near, { lat, lng }) > 6;
    const cell = cellOf(lat, lng);
    const postcode = far ? null : `4000${String(50 + LOCALITIES.indexOf(near)).padStart(2, "0")}`;
    return { lat, lng, h3_r7: cell, h3_r8: cell.replace("mock7", "mock8"), area_name: far ? null : near.name, postcode, source: far ? "none" : "osm" };
  }
  if (c.method === "GET" && c.path.startsWith("/geo/pincode/")) return mockPincode(h, decodeURIComponent(c.path.slice("/geo/pincode/".length)));
  if (M("GET", "/geo/cells")) {
    const ids = query.get("cells");
    if (ids) return ids.split(",").filter(Boolean).map((id) => cellView(s, id)).filter(Boolean);
    const pins = query.get("pincodes");
    if (pins) {
      const seen = new Map<string, any>();
      for (const p of pins.split(",").filter(Boolean)) {
        const info = mockPincode(h, p);
        for (const cell of cellsAround(s, info.lat, info.lng, info.radius_km)) seen.set(cell.h3, cell);
      }
      return [...seen.values()];
    }
    const r = Math.min(15, Math.max(0.5, Number(query.get("radius_km") ?? 3)));
    return cellsAround(s, Number(query.get("lat")), Number(query.get("lng")), r);
  }
  if (M("POST", "/onboarding/merchant")) {
    if (me.role && me.role !== "merchant") throw h.error(409, `This account is already a ${me.role}`);
    const b = body ?? {};
    if (!b.shop_name || !b.owner_name || !b.category || typeof b.lat !== "number") throw h.error(422, "Shop name, owner, type and location are needed");
    if (b.phone && !/^\+91[6-9]\d{9}$/.test(b.phone)) throw h.error(422, "Enter a valid Indian mobile number");
    let m = me.merchant_id && L(s).merchants.includes(me.merchant_id) ? s.merchants.find((x: any) => x.id === me.merchant_id) : null;
    if (!m) {
      m = { id: h.newId(), wallet_address: "0x" + h.randHex(20).slice(2), is_simulated: false };
      s.merchants.push(m);
      L(s).merchants.push(m.id);
      L(s).since ??= Date.now();
    }
    const cell = cellOf(b.lat, b.lng);
    Object.assign(m, {
      name: b.shop_name, owner_name: b.owner_name, category: b.category, lat: b.lat, lng: b.lng, lang: b.lang ?? "hi",
      h3_r8: cell.replace("mock7", "mock8"), h3_r7: cell, area_name: b.area_name || "Your area", pincode: b.pincode ?? null,
    });
    s.wallet[m.id] ??= 0;
    Object.assign(me, { role: "merchant", merchant_id: m.id, distributor_id: null, display_name: b.owner_name, lang: b.lang ?? "hi" });
    if (b.phone) (s.contacts ??= {})[m.id] = { phone: b.phone, consent_at: b.consent ? Date.now() : null, lang: b.lang ?? "hi", updated: Date.now() };
    s.nudges.push({
      id: h.newId(), kind: "trust", audio_url: null, pool_id: null, created: now, heard: false, merchant_id: m.id,
      text_hi: `${b.owner_name.split(" ")[0]} जी, Mohalla में स्वागत है! जब आपके इलाके का distributor कोई pool शुरू करेगा, मैं आपको यहीं बताऊँगा।`,
      text_en: `Welcome to Mohalla, ${b.owner_name.split(" ")[0]} ji! When a distributor near you starts a pool, I'll tell you right here.`,
    });
    return meResp(s, me);
  }
  if (M("POST", "/onboarding/distributor") || M("PATCH", "/d/profile")) {
    const isPatch = c.method === "PATCH";
    if (isPatch) need("distributor");
    else if (me.role && me.role !== "distributor") throw h.error(409, `This account is already a ${me.role}`);
    const b = body ?? {};
    if (!isPatch && !b.company_name) throw h.error(422, "Company name is needed");
    if (b.wallet_address && !/^0x[0-9a-fA-F]{40}$/.test(b.wallet_address)) throw h.error(422, "Invalid wallet address");
    let d = me.distributor_id && L(s).distributors.includes(me.distributor_id) ? s.distributors.find((x: any) => x.id === me.distributor_id) : null;
    if (!d) {
      d = { id: h.newId(), wallet_address: "0x" + h.randHex(20).slice(2), coverage_h3: [], categories: [], phone: null, is_simulated: false, name: "" };
      s.distributors.push(d);
      L(s).distributors.push(d.id);
      L(s).since ??= Date.now();
    }
    let cover: string[] | undefined = b.coverage_h3?.length ? b.coverage_h3 : undefined;
    if (!cover && b.center) cover = cellsAround(s, b.center.lat, b.center.lng, b.radius_km ?? 3).map((x: any) => x.h3);
    Object.assign(d, {
      ...(b.company_name ? { name: b.company_name } : {}),
      ...(b.phone !== undefined ? { phone: b.phone || null } : {}),
      ...(cover ? { coverage_h3: cover } : {}),
      ...(b.categories ? { categories: b.categories } : {}),
      ...(b.pincodes ? { pincodes: b.pincodes } : {}),
      ...(b.wallet_address ? { wallet_address: b.wallet_address } : {}),
    });
    if (!isPatch) Object.assign(me, { role: "distributor", distributor_id: d.id, merchant_id: null, display_name: d.name, lang: "en" });
    return isPatch ? { distributor: d, coverage: d.coverage_h3.map((id: string) => cellView(s, id)).filter(Boolean) } : meResp(s, me);
  }
  if (M("GET", "/d/profile")) {
    need("distributor");
    const d = s.distributors.find((x: any) => x.id === me.distributor_id);
    const full = { phone: null, coverage_h3: [], categories: [], pincodes: [], is_simulated: !L(s).distributors.includes(d.id), ...d };
    return { distributor: full, coverage: full.coverage_h3.map((id: string) => cellView(s, id)).filter(Boolean) };
  }

  /* schemes */
  if (M("GET", "/d/catalogue")) return s.skus.map((k: any) => ({ ...k, category: skuCategory(k), name_hi: NAME_HI[k.name] ?? k.name }));
  const mine = () => L(s).schemes.filter((x) => me.role === "ops" || x.distributor_id === me.distributor_id);
  const own = (id: string) => {
    const sc = L(s).schemes.find((x) => x.id === id);
    if (!sc || (me.role !== "ops" && sc.distributor_id !== me.distributor_id)) throw h.error(404, "Scheme not found");
    return sc;
  };
  const validate = (b: any, partial: boolean) => {
    if (!partial && !s.skus.some((k: any) => k.id === b.sku_id)) throw h.error(422, "Pick an item from the catalogue");
    if (b.slabs) {
      const sl = b.slabs;
      if (!Array.isArray(sl) || sl.length < 1 || sl.length > 4) throw h.error(422, "Add 1 to 4 discount slabs");
      for (let i = 0; i < sl.length; i++) {
        if (!(sl[i].min_cases >= 1) || !(sl[i].disc_bps >= 1 && sl[i].disc_bps <= 3000)) throw h.error(422, "Each slab needs cases ≥ 1 and a discount between 0.01% and 30%");
        if (i && sl[i].min_cases <= sl[i - 1].min_cases) throw h.error(422, "Slabs must have increasing case counts");
      }
    }
    if (b.valid_from && b.valid_to && b.valid_to < b.valid_from) throw h.error(422, "Validity ends before it starts");
  };
  if (M("GET", "/d/schemes")) {
    const t = today(now);
    return mine()
      .map((x) => schemeView(c, x))
      .sort((x, y) => Number(y.active) - Number(x.active) || (y.valid_to > x.valid_to ? 1 : -1))
      .map((v) => ({ ...v, active: v.valid_from <= t && v.valid_to >= t }));
  }
  if (M("POST", "/d/schemes")) {
    need("distributor");
    const b = body ?? {};
    validate(b, false);
    const sku = s.skus.find((k: any) => k.id === b.sku_id);
    const sc: SchemeRec = {
      id: h.newId(), distributor_id: me.distributor_id, sku_id: b.sku_id, case_price_paise: b.case_price_paise || sku.base_case_price_paise,
      slabs: b.slabs, valid_from: b.valid_from, valid_to: b.valid_to, pool_ids: [],
    };
    L(s).schemes.push(sc);
    return schemeView(c, sc);
  }
  if ((a = M("PATCH", "/d/schemes/:id"))) {
    const sc = own(a.id);
    validate({ ...sc, ...body }, true);
    Object.assign(sc, Object.fromEntries(Object.entries(body ?? {}).filter(([k]) => ["sku_id", "case_price_paise", "slabs", "valid_from", "valid_to"].includes(k))));
    return schemeView(c, sc);
  }
  if ((a = M("DELETE", "/d/schemes/:id"))) {
    const sc = own(a.id);
    if (sc.pool_ids.some((id) => s.pools.find((p: any) => p.id === id)?.status === "open")) throw h.error(409, "This scheme has an open pool — wait for it to close");
    if (sc.pool_ids.length) sc.valid_to = today(now - 86400000);
    else L(s).schemes = L(s).schemes.filter((x) => x.id !== sc.id);
    return { ok: true };
  }
  if ((a = M("GET", "/d/schemes/:id/reach"))) return reachOf(c, own(a.id)).reach;
  if ((a = M("POST", "/d/schemes/:id/start-pool"))) {
    const sc = own(a.id);
    const b = body ?? {};
    const hours = Number(b.deadline_hours);
    if (!(hours >= 0.25 && hours <= 72)) throw h.error(422, "Deadline must be between 15 minutes and 72 hours");
    const rec = startPool(c, sc, Number(b.target_cases), hours, Number(b.delivery_days ?? 2));
    return { pool: h.poolView(s, rec, me), invited: rec.invites.length };
  }
  if (M("POST", "/ops/run-pool-engine")) {
    need("ops");
    const created: any[] = [];
    for (const sc of L(s).schemes) {
      const { reach } = reachOf(c, sc);
      if (!reach.can_start) continue;
      const slab = [...sc.slabs].sort((x, y) => x.min_cases - y.min_cases)[0];
      created.push(startPool(c, sc, slab.min_cases, 2, 2));
    }
    return { created: created.map((p) => h.poolView(s, p, me)) };
  }

  if (!live) return LIVE_NOT_MINE;

  /* live-mode reads: only real rows */
  const isReal = me.merchant_id && L(s).merchants.includes(me.merchant_id);
  if (M("GET", "/m/home") && isReal) {
    need("merchant");
    const mid = me.merchant_id;
    const merchant = { ...s.merchants.find((m: any) => m.id === mid), lang: me.lang };
    const views = realPools(s).map((p: any) => h.poolView(s, p, me));
    const joined = realPools(s).filter((p: any) => p.status !== "failed" && p.members.some((m: any) => m.merchant_id === mid));
    return {
      merchant,
      nudges: s.nudges
        .filter((x: any) => x.merchant_id === mid)
        .sort((x: any, y: any) => y.created - x.created)
        .slice(0, 10)
        .map(({ created, merchant_id: _m, ...rest }: any) => ({ ...rest, created_at: h.iso(created) })), // eslint-disable-line @typescript-eslint/no-unused-vars
      forecasts: [],
      invites: views.filter((p: any) => p.status === "open" && p.mine?.invited && p.mine.committed_cases === 0),
      active_pools: views.filter((p: any) => (p.status === "open" || p.status === "funded") && (p.mine?.committed_cases ?? 0) > 0),
      savings: {
        total_paise: joined.reduce((x: number, p: any) => x + (p.base_price - h.poolPrice(p)) * p.members.find((m: any) => m.merchant_id === mid).cases, 0),
        pools_joined: joined.length,
      },
      trust: { score: 570, band: "Building" },
      wallet: { balance_paise: s.wallet[mid] ?? 0 },
    };
  }
  if (M("GET", "/trust/me") && isReal)
    return {
      score: 570, band: "Building", components: { honoured_rate: 0.7, pools_joined: 0, sales_stability: 0.5, tenure_months: 0 },
      history: [{ date: today(now), score: 570 }], attestations: [],
    };
  if (M("GET", "/pools")) {
    const scope = query.get("scope") ?? "near";
    let list = realPools(s);
    if (scope === "mine" && me.merchant_id) list = list.filter((p: any) => p.members.some((m: any) => m.merchant_id === me.merchant_id) || p.invites.some((i: any) => i.merchant_id === me.merchant_id));
    if (scope === "near") list = list.filter((p: any) => p.status === "open" || p.status === "funded");
    return list.map((p: any) => h.poolView(s, p, me));
  }
  if ((a = M("GET", "/pools/:id")) && !L(s).pools.includes(a.id)) throw h.error(404, "Pool not found");
  if (M("GET", "/ops/pools")) {
    need("ops");
    return realPools(s).map((p: any) => h.poolView(s, p, me));
  }
  if (M("GET", "/ops/kpis")) {
    need("ops");
    const ps = realPools(s).filter((p: any) => p.status !== "failed");
    const mem = ps.flatMap((p: any) => h.visible(s, p).map((m: any) => ({ m, p })));
    const gmv = mem.reduce((x: number, { m }: any) => x + m.amount_paise, 0);
    const sav = mem.reduce((x: number, { m, p }: any) => x + m.cases * (p.base_price - h.poolPrice(p)), 0);
    const loanIds = new Set(mem.map(({ m }: any) => m.loan_id).filter(Boolean));
    const series = Array.from({ length: 30 }, (_, i) => ({ day: today(now - (29 - i) * 86400000), gmv_paise: 0, savings_paise: 0 }));
    series[29] = { ...series[29], gmv_paise: gmv, savings_paise: sav };
    return {
      pooled_gmv_paise: gmv, merchant_savings_paise: sav,
      loans_paise: s.loans.filter((l: any) => loanIds.has(l.id)).reduce((x: number, l: any) => x + l.amount_paise, 0),
      fee_revenue_paise: mem.filter(({ m }: any) => m.delivery === "delivered").reduce((x: number, { m }: any) => x + Math.floor(m.amount_paise / 100), 0),
      active_pools: realPools(s).filter((p: any) => p.status === "open").length,
      funded_pools: realPools(s).filter((p: any) => p.status === "funded" || p.status === "settled").length,
      merchants: realMerchants(s).length, avg_trust: realMerchants(s).length ? 570 : 0, series, simulated: false,
    };
  }
  if (M("GET", "/ops/hexes")) {
    need("ops");
    const by = new Map<string, number>();
    for (const m of realMerchants(s)) by.set(m.h3_r7, (by.get(m.h3_r7) ?? 0) + 1);
    return [...by.keys()].map((id) => {
      const v = cellView(s, id)!;
      const active = realPools(s).filter((p: any) => (p.status === "open" || p.status === "funded") && cellOf(p.center.lat, p.center.lng) === id).length;
      return { h3: id, center: v.center, boundary: v.boundary, demand_index: 0.5, merchants: v.merchants, active_pools: active };
    });
  }
  if (M("GET", "/ops/txs")) {
    need("ops");
    const since = L(s).since;
    if (since == null) return [];
    return s.txs
      .filter((t: any) => t.created_real >= since)
      .sort((x: any, y: any) => y.created_real - x.created_real)
      .slice(0, 20)
      .map((t: any) => h.txRef(s, t.id));
  }
  return LIVE_NOT_MINE;
}
