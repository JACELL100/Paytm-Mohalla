/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock routes for "Real data" (statements, sales entry, bill reader, test top-up) so `?mocks=1` works.
// State lives in its own localStorage key; the shop's wallet balance is the main mock state's `wallet`.
import type { LiveCtx } from "./live";
import type { Bill, BillLine, BillSku, SalesUpload, Topup } from "../data-types";

export const DATA_NOT_MINE = Symbol("data-not-mine");
const KEY = "mohalla.mock.data.v1";
const DEMO_SHOP = "7a1c0000-0000-4000-8000-000000000001";
const DAY = 86400000;
const CAP = 5_000_000;

interface ShopData {
  sales: Record<string, number>;
  uploads: SalesUpload[];
  bills: Record<string, Bill>;
  topups: Topup[];
}
type Store = Record<string, ShopData>;

let mem: Store | null = null;
function store(): Store {
  if (mem) return mem;
  try {
    mem = JSON.parse(window.localStorage.getItem(KEY) || "{}") as Store;
  } catch {
    mem = {};
  }
  return mem!;
}
function persist() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(mem ?? {}));
  } catch {
    /* ignore */
  }
}

const dayIso = (ms: number) => new Date(ms + 5.5 * 3600000).toISOString().slice(0, 10);

function rand(seed: number) {
  let x = seed || 1;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

function genDays(endMs: number, n: number, seed: number, base = 980000): Record<string, number> {
  const r = rand(seed);
  const wk = [1.12, 0.93, 0.95, 0.97, 0.98, 1.03, 1.1]; // Sun..Sat
  const out: Record<string, number> = {};
  for (let i = n - 1; i >= 0; i--) {
    const ms = endMs - i * DAY;
    const d = new Date(ms);
    out[dayIso(ms)] = Math.round(base * wk[d.getDay()] * (d.getDate() <= 7 ? 1.1 : 1) * (0.85 + r() * 0.3));
  }
  return out;
}

function shop(mid: string, now: number): ShopData {
  const st = store();
  if (!st[mid]) {
    st[mid] = { sales: mid === DEMO_SHOP ? genDays(now - DAY, 60, 7) : {}, uploads: [], bills: {}, topups: [] };
    persist();
  }
  return st[mid];
}

function daysOfSales(d: ShopData, now: number) {
  const lo = dayIso(now - 120 * DAY);
  const today = dayIso(now);
  return Object.entries(d.sales).filter(([k, v]) => k >= lo && k <= today && v > 0).length;
}
const basisOf = (d: ShopData, now: number) => (daysOfSales(d, now) >= 14 ? "your_sales" : "estimate");

function inr(p: number) {
  return "₹" + Math.round(p / 100).toLocaleString("en-IN");
}

function explanation(basis: string, n: number, labelHi: string, labelEn: string, daily: number) {
  if (basis === "your_sales")
    return {
      explanation_hi: `आपकी पिछले ${Math.min(n, 90)} दिन की बिक्री और कल की बारिश के अनुमान पर: इस हफ़्ते रोज़ लगभग ${inr(daily)} की ${labelHi} बिकेगी।`,
      explanation_en: `Based on your last ${Math.min(n, 90)} days of sales and the rain forecast for tomorrow: about ${inr(daily)} a day of ${labelEn.toLowerCase()} this week.`,
    };
  return {
    explanation_hi: `अनुमान: आपके इलाके की ऐसी ही दुकानों की बिक्री के आधार पर रोज़ लगभग ${inr(daily)} की ${labelHi}। अपनी Paytm स्टेटमेंट अपलोड करें, तो अनुमान आपकी बिक्री पर बनेगा।`,
    explanation_en: `Estimate from similar shops near you: about ${inr(daily)} a day of ${labelEn.toLowerCase()}. Upload your Paytm statement for a forecast from your own sales.`,
  };
}

function overview(d: ShopData, now: number, nDays = 60) {
  const lo = dayIso(now - nDays * DAY);
  const days = Object.entries(d.sales)
    .filter(([k]) => k >= lo)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([day, amount_paise]) => ({ day, amount_paise, txn_count: Math.max(1, Math.round(amount_paise / 14000)) }));
  const amounts = days.map((x) => x.amount_paise);
  const last7 = days.filter((x) => x.day >= dayIso(now - 7 * DAY)).map((x) => x.amount_paise);
  const n = daysOfSales(d, now);
  const files = d.uploads.filter((u) => u.source.startsWith("paytm_") || u.source.startsWith("sample_"));
  return {
    days,
    total_paise: amounts.reduce((a, b) => a + b, 0),
    avg_daily_paise: amounts.length ? Math.round(amounts.reduce((a, b) => a + b, 0) / amounts.length) : 0,
    last7_avg_paise: last7.length ? Math.round(last7.reduce((a, b) => a + b, 0) / last7.length) : 0,
    basis: n >= 14 ? "your_sales" : "estimate",
    days_of_sales: n,
    days_needed: Math.max(0, 14 - n),
    last_upload: files[0] ?? null,
    recent: d.uploads.slice(0, 5),
    is_demo_shop: false,
  };
}

const SKUS: BillSku[] = [
  { id: "sku-cola", name: "Cola 2L", name_hi: "कोला 2 लीटर", emoji: "🥤", category: "cold_drinks", case_size: 9 },
  { id: "sku-chips", name: "Masala Chips 50g", name_hi: "मसाला चिप्स 50g", emoji: "🍟", category: "snacks", case_size: 48 },
  { id: "sku-dal", name: "Toor Dal 1kg", name_hi: "तूर दाल 1kg", emoji: "🫘", category: "staples", case_size: 10 },
  { id: "sku-oil", name: "Sunflower Oil 1L", name_hi: "सूरजमुखी तेल 1L", emoji: "🛢️", category: "oil_ghee", case_size: 12 },
  { id: "sku-salt", name: "Iodised Salt 1kg", name_hi: "नमक 1kg", emoji: "🧂", category: "staples", case_size: 25 },
  { id: "sku-bread", name: "Bread 400g", name_hi: "ब्रेड 400g", emoji: "🍞", category: "bakery", case_size: 12 },
];

function line(i: number, name: string, qty: number, unit: string, rate: number, sku: BillSku | null, score: number): BillLine {
  const inCases = unit === "case";
  return {
    line: i, name, qty, unit, rate_paise: rate * 100, amount_paise: rate * qty * 100, sku_id: sku?.id ?? null,
    sku_name: sku?.name ?? null, sku_emoji: sku?.emoji ?? null, category: sku?.category ?? null, match_score: score,
    qty_units: sku && inCases ? qty * sku.case_size : qty, in_cases: inCases,
  };
}

/** A sample Paytm statement (CSV) for the mock download / "try a sample" button. */
export function mockSampleCsv(): string {
  const now = Date.now();
  const days = genDays(now - DAY, 60, 3);
  const rows = ["Date,Time,Transaction ID,Order ID,Customer VPA,Payment Mode,Amount (Rs.),Status,Settlement Date"];
  let n = 0;
  for (const [day, total] of Object.entries(days)) {
    const [y, m, d] = day.split("-");
    let left = total;
    while (left > 0) {
      const amt = Math.min(left, 5000 + ((n * 7919) % 25000));
      left -= amt;
      n++;
      rows.push(`${d}/${m}/${y},${String(8 + (n % 14)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}:00,T${n},MOH${n},98${n}@ybl,UPI,${(amt / 100).toFixed(2)},SUCCESS,`);
    }
  }
  return rows.join("\r\n");
}

export function routeData(c: LiveCtx, me: any): any {
  const { s, M, body, now, h, query } = c;
  let a: Record<string, string> | null;
  const isMine =
    c.path.startsWith("/m/sales") || c.path.startsWith("/invoices") || c.path.startsWith("/m/wallet") || c.path === "/m/paytm-link";
  if (!isMine) return DATA_NOT_MINE;
  if (me.role !== "merchant" || !me.merchant_id) throw h.error(403, "This needs the merchant role");
  const mid = me.merchant_id as string;
  const d = shop(mid, now);

  if (M("GET", "/m/sales")) return overview(d, now, Number(query.get("days") || 60));
  if (M("POST", "/m/sales/upload")) {
    const sample = (query.get("sample") || "") === "true";
    const days = genDays(now - DAY, 60, Object.keys(d.sales).length + 11);
    Object.assign(d.sales, days);
    const total = Object.values(days).reduce((x, y) => x + y, 0);
    const keys = Object.keys(days).sort();
    const up: SalesUpload = {
      id: h.newId(), source: `${sample ? "sample" : "paytm"}_csv`, filename: "paytm_statement.csv", rows: 4618, rows_used: 4400,
      days: 60, period_start: keys[0], period_end: keys[keys.length - 1], total_paise: total,
      summary: { format: "csv", columns: { date: "Date", time: "Time", amount: "Amount (Rs.)", status: "Status" },
                 skipped: { not_successful: 218 }, avg_daily_paise: Math.round(total / 60), best_day: keys[keys.length - 3] },
      created_at: h.iso(now),
    };
    d.uploads.unshift(up);
    persist();
    return { upload: up, forecasts: [], basis: basisOf(d, now), days_of_sales: daysOfSales(d, now), avg_daily_paise: Math.round(total / 60) };
  }
  if (M("POST", "/m/sales/entry")) {
    const amt = Math.round(Number(body?.amount_paise) || 0);
    if (amt < 100) throw h.error(400, "Amount must be at least ₹1");
    const day = body?.day === "yesterday" ? dayIso(now - DAY) : body?.day && body.day !== "today" ? String(body.day) : dayIso(now);
    d.sales[day] = amt;
    d.uploads.unshift({ id: h.newId(), source: "manual", filename: null, rows: 1, rows_used: 1, days: 1, period_start: day, period_end: day, total_paise: amt, summary: {}, created_at: h.iso(now) });
    persist();
    const n = daysOfSales(d, now);
    const need = Math.max(0, 14 - n);
    const when = day === dayIso(now) ? ["आज", "today"] : ["कल", "yesterday"];
    return {
      day, amount_paise: amt, basis: n >= 14 ? "your_sales" : "estimate", days_of_sales: n, days_needed: need,
      reply_hi: `ठीक है, ${when[0]} की बिक्री ${inr(amt)} लिख ली। ${need ? `${need} दिन और लिखिए, फिर अनुमान आपकी अपनी बिक्री पर बनेगा।` : "अब अनुमान आपकी बिक्री पर बनेगा।"}`,
      reply_en: `Done, recorded ${inr(amt)} of sales for ${when[1]}. ${need ? `${need} more days and forecasts will use your own sales.` : "Forecasts now use your own sales."}`,
    };
  }

  if (M("POST", "/invoices")) {
    const id = h.newId();
    const bill: Bill = {
      id, status: "parsed", created_at: h.iso(now), supplier: "Shree Ganesh Distributors", bill_no: "SGD/2611/0457",
      date: dayIso(now - 2 * DAY), total_paise: 827190,
      items: [
        line(0, "Cola 2 Ltr PET", 3, "case", 900, SKUS[0], 86),
        line(1, "Masala Chips 50g", 2, "case", 864, SKUS[1], 100),
        line(2, "Toor Dal 1 Kg", 10, "pcs", 160, SKUS[2], 96),
        line(3, "Kesar Elaichi Rusk", 6, "pcs", 45, null, 0),
      ],
      applied: null,
    };
    d.bills[id] = bill;
    persist();
    return { ...bill, skus: SKUS };
  }
  if (M("GET", "/invoices")) return Object.values(d.bills).sort((x, y) => ((x.created_at ?? "") < (y.created_at ?? "") ? 1 : -1));
  if ((a = M("GET", "/invoices/:id"))) {
    const b = d.bills[a.id];
    if (!b) throw h.error(404, "Bill not found");
    return { ...b, skus: SKUS };
  }
  if ((a = M("POST", "/invoices/:id/apply"))) {
    const b = d.bills[a.id];
    if (!b) throw h.error(404, "Bill not found");
    if (b.status === "applied") throw h.error(409, "This bill was already applied");
    const edits: { line: number; sku_id: string | null; qty_units: number }[] = body?.items ?? b.items;
    const added = edits
      .map((e) => ({ e, sku: SKUS.find((k) => k.id === e.sku_id) }))
      .filter((x) => x.sku && x.e.qty_units > 0)
      .map((x) => ({ sku_id: x.sku!.id, name: x.sku!.name, emoji: x.sku!.emoji, units: x.e.qty_units }));
    if (!added.length) throw h.error(400, "Nothing to apply: match at least one line to a product");
    b.status = "applied";
    b.applied = { at: h.iso(now), units: Object.fromEntries(added.map((x) => [x.sku_id, x.units])) };
    persist();
    return {
      invoice: b, stock_added: added,
      category_mix: [
        { category: "staples", label_en: "Staples (atta, dal, rice)", label_hi: "राशन (आटा, दाल, चावल)", share: 0.26 },
        { category: "cold_drinks", label_en: "Cold drinks", label_hi: "कोल्ड ड्रिंक", share: 0.16 },
        { category: "snacks", label_en: "Snacks & namkeen", label_hi: "नमकीन-स्नैक्स", share: 0.14 },
      ],
    };
  }

  const label = { en: "Test money — no real payment", hi: "टेस्ट पैसे — कोई असली भुगतान नहीं" };
  const todayStart = dayIso(now);
  const usedToday = () => d.topups.filter((t) => t.status === "done" && dayIso(Date.parse(t.created_at)) === todayStart).reduce((x, t) => x + t.amount_paise, 0);
  if (M("GET", "/m/wallet"))
    return {
      balance_paise: s.wallet[mid] ?? 0, daily_cap_paise: CAP, left_today_paise: Math.max(0, CAP - usedToday()),
      topups: d.topups.map((t) => ({ ...t, tx: t.tx ? h.txRef(s, t.tx.id) : null })), paytm_checkout: false, paytm_mid: null, ...label,
    };
  if (M("POST", "/m/wallet/topup")) {
    const amt = Math.round(Number(body?.amount_paise) || 0);
    if (amt < 100 || amt > CAP) throw h.error(422, "Amount must be between ₹1 and ₹50,000");
    if (amt > CAP - usedToday()) throw h.error(400, `Daily test top-up limit is ₹50,000; ${inr(Math.max(0, CAP - usedToday()))} left today`);
    s.wallet[mid] = (s.wallet[mid] ?? 0) + amt;
    const tx = h.addTx(s, "mint");
    const t: Topup = { id: h.newId(), amount_paise: amt, source: "test", status: "done", order_id: null, created_at: h.iso(now), label: label.en, label_hi: label.hi, tx: h.txRef(s, tx.id) };
    d.topups.unshift(t);
    persist();
    return { topup: t, wallet: { balance_paise: s.wallet[mid] }, left_today_paise: Math.max(0, CAP - usedToday()), ...label };
  }
  if (M("POST", "/m/wallet/paytm/initiate"))
    throw h.error(503, "Paytm staging checkout is not configured (set PAYTM_MID and PAYTM_MERCHANT_KEY). Use the test top-up instead.");
  if (M("PUT", "/m/paytm-link")) return { mid: String(body?.mid ?? ""), merchant_id: mid };
  return DATA_NOT_MINE;
}

/** Add `basis` (+ matching reasons) to mock forecast responses, from this shop's mock sales. */
export function decorateData(path: string, method: string, result: any, s: any, token: string | null, now: number): any {
  if (method !== "GET" || !result || typeof result !== "object") return result;
  const me = token ? s.profiles?.[token] : null;
  if (!me?.merchant_id) return result;
  const d = shop(me.merchant_id, now);
  const n = daysOfSales(d, now);
  const basis = n >= 14 ? "your_sales" : "estimate";
  if (path === "/m/home" && Array.isArray(result.forecasts)) {
    result.forecasts = result.forecasts.map((f: any) => ({
      ...f, basis, basis_days: n, ...explanation(basis, n, f.label_hi, f.label_en, f.p50_daily_paise),
    }));
  } else if (path.startsWith("/forecasts/") && result.reason) {
    const daily = result.forecast?.[0]?.p50_paise ?? 0;
    const ex = explanation(basis, n, result.label_hi, result.label_en, daily);
    result.basis = basis;
    result.basis_days = n;
    result.reason = { ...result.reason, basis, ...(basis === "estimate" ? ex : {}) };
  }
  return result;
}
