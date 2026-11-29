/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock of "Delivery QR (on-chain)" (docs/API_CONTRACT.md). Hooked into ./server.ts before the auth check,
// because GET /verify/{hash} is public. Tx statuses age lazily (pending → sent → confirmed), so `?mocks=1`
// walks issue → scan → decide → release exactly like Sepolia would.

import type { LiveCtx } from "./live";

export const DELIVERY_NOT_MINE = Symbol("delivery-not-mine");

const FEE_BPS = 100;
const TTL_MIN = 24 * 60;
const LEDGER = "0x7De1E7a3B2c94F0aD5e1C0b8A6f3E9d2C4b1A0f7";
const POOLS = "0x4d0A11a2A1E8b6E0c3F5b1C9d2E7a3F8b6C1d9E4";
const ADDR = (a: string) => `https://sepolia.etherscan.io/address/${a}`;
const NAME_HI: Record<string, string> = {
  "Cola 2L": "कोला 2 लीटर", "Masala Chips 50g": "मसाला चिप्स 50g", "Sunflower Oil 1L": "सूरजमुखी तेल 1L", "Basmati Rice 5kg": "बासमती चावल 5kg",
  "Tea Leaves 1kg": "चाय पत्ती 1kg", "Detergent 1kg": "डिटर्जेंट 1kg", "Mineral Water 1L": "पानी की बोतल 1L",
};

interface VoucherRec {
  id: string; hash: string; pool_id: string; merchant_id: string; distributor_id: string;
  cases: number; amount_paise: number; created: number; expires: number;
  issue_tx_id: string; cancel_tx_id: string | null; cancelled: boolean;
  decision: "received" | "partial" | "not_received" | null; cases_received: number | null; note: string | null; decided: number | null;
  decision_tx_id: string | null; release_tx_id: string | null; issue_id: string | null;
}

const origin = () => (typeof window !== "undefined" ? window.location.origin : "https://paytm-mohalla.vercel.app");
const list = (s: any): VoucherRec[] => (s.vouchers ??= []);
const norm = (h: string) => (h.startsWith("0x") || h.startsWith("0X") ? "0x" + h.slice(2) : `0x${h}`).toLowerCase();
const newest = (a: VoucherRec, b: VoucherRec) => b.created - a.created;
const hexOf = (uuid: string) => "0x" + uuid.replace(/-/g, "").padEnd(64, "0");
const noteHash = (n: string | null) => (n ? "0x" + Array.from(n).reduce((a, c) => ((a * 31 + c.charCodeAt(0)) >>> 0), 7).toString(16).padStart(64, "a").slice(0, 64) : "0x" + "0".repeat(64));

function fail(ctx: LiveCtx, status: number, code: string, detail: string) {
  const e = ctx.h.error(status, detail) as any;
  e.code = code;
  return e;
}

/** Payload → voucher hash, or throws not_mohalla_qr. */
function hashFrom(ctx: LiveCtx, qr: unknown) {
  const v = String(qr ?? "").trim();
  const m = v.match(/\/v\/((0x)?[0-9a-f]{64})(?:[/?#]|$)/i) ?? v.match(/^((0x)?[0-9a-f]{64})$/i);
  if (!m) throw fail(ctx, 400, "not_mohalla_qr", "This isn't a Mohalla delivery QR");
  return norm(m[1]);
}

function statusOf(ctx: LiveCtx, v: VoucherRec) {
  if (v.decision) return v.decision;
  if (v.cancelled) return "cancelled";
  if (ctx.now > v.expires) return "expired";
  return "issued";
}

function parts(ctx: LiveCtx, v: VoucherRec) {
  const { s, h } = ctx;
  const p = s.pools.find((x: any) => x.id === v.pool_id);
  const sku = p ? s.skus.find((k: any) => k.id === p.sku_id) : null;
  const m = s.merchants.find((x: any) => x.id === v.merchant_id);
  const d = s.distributors.find((x: any) => x.id === v.distributor_id);
  const tx = (id: string | null) => h.txRef(s, id);
  const issue_tx = tx(v.issue_tx_id), decision_tx = tx(v.decision_tx_id), release_tx = tx(v.release_tx_id);
  return {
    p, m, d, issue_tx, decision_tx, release_tx,
    sku: sku ? { id: sku.id, name: sku.name, name_hi: NAME_HI[sku.name] ?? sku.name, emoji: sku.emoji, case_size: sku.case_size } : { name: "Order", name_hi: "ऑर्डर", emoji: "📦", case_size: 1 },
    explorer_urls: { issue_tx: issue_tx?.explorer_url ?? null, decision_tx: decision_tx?.explorer_url ?? null, release_tx: release_tx?.explorer_url ?? null, delivery_ledger: ADDR(LEDGER), pools: ADDR(POOLS) },
    contracts: { network: "sepolia", chain_id: 11155111, delivery_ledger: LEDGER, pools: POOLS },
  };
}

function view(ctx: LiveCtx, v: VoucherRec) {
  const { h } = ctx;
  const x = parts(ctx, v);
  const shop = x.m?.name ?? "Shop";
  return {
    id: v.id, voucher_hash: v.hash, qr_url: `${origin()}/v/${v.hash}`, status: statusOf(ctx, v),
    pool: { id: v.pool_id, status: x.p?.status ?? "funded", chain_pool_id: x.p?.pool_id_hex ?? "0x", delivery_deadline: h.iso(x.p?.delivery_deadline ?? v.expires), sku: x.sku },
    merchant: { id: v.merchant_id, shop_name: shop, area_name: x.p?.center?.area_name ?? "" },
    distributor: { id: v.distributor_id, name: x.d?.name ?? "Distributor", wallet: x.d?.wallet_address ?? "0x" },
    identity: { merchant_id: v.merchant_id, merchant_id_hex: hexOf(v.merchant_id), shop_name: shop, wallet: x.m?.wallet_address ?? "0x", registered: true, tx: null, explorer_url: null },
    cases: v.cases, amount_paise: v.amount_paise,
    decision: v.decision, cases_received: v.cases_received, note: v.note, note_hash: v.decision ? noteHash(v.note) : null,
    issued_at: h.iso(v.created), expires_at: h.iso(v.expires), decided_at: v.decided ? h.iso(v.decided) : null,
    issue_tx: x.issue_tx, decision_tx: x.decision_tx, release_tx: x.release_tx, cancel_tx: h.txRef(ctx.s, v.cancel_tx_id), issue_id: v.issue_id,
    explorer_urls: x.explorer_urls, contracts: x.contracts,
  };
}

function verifyView(ctx: LiveCtx, v: VoucherRec) {
  const { h } = ctx;
  const x = parts(ctx, v);
  const st = statusOf(ctx, v);
  return {
    valid: x.issue_tx?.status !== "failed", voucher_hash: v.hash, status: st, decision: v.decision,
    cases: v.cases, cases_received: v.cases_received, amount_paise: v.amount_paise, sku: x.sku,
    pool: { id: v.pool_id, chain_pool_id: x.p?.pool_id_hex ?? "0x", status: x.p?.status ?? "funded" },
    shop: { merchant_id: v.merchant_id, merchant_id_hex: hexOf(v.merchant_id), shop_name: x.m?.name ?? "Shop", area_name: x.p?.center?.area_name ?? "", wallet: x.m?.wallet_address ?? "0x", identity_registered: true },
    distributor: { name: x.d?.name ?? "Distributor", wallet: x.d?.wallet_address ?? "0x" },
    issued_at: h.iso(v.created), expires_at: h.iso(v.expires), decided_at: v.decided ? h.iso(v.decided) : null, note_hash: v.decision ? noteHash(v.note) : null,
    issue_tx: x.issue_tx, decision_tx: x.decision_tx, release_tx: x.release_tx,
    attestation_url: (v as any).attestation_url ?? null,
    explorer_urls: x.explorer_urls, contracts: x.contracts,
    on_chain: { status: v.decision ? "decided" : v.cancelled ? "cancelled" : "issued", decision: v.decision, cases_received: v.cases_received, merchant: x.m?.wallet_address ?? "0x", distributor: x.d?.wallet_address ?? "0x" },
  };
}

/** Merchant-side checks shared by scan + decide. */
function checkFor(ctx: LiveCtx, me: any, qr: unknown) {
  const v = list(ctx.s).find((x) => x.hash === hashFrom(ctx, qr));
  if (!v) throw fail(ctx, 404, "unknown_voucher", "This QR isn't recorded on Sepolia — it may be forged");
  if (v.merchant_id !== me.merchant_id) throw fail(ctx, 403, "wrong_shop", "This delivery QR belongs to another shop");
  const st = statusOf(ctx, v);
  if (st === "cancelled") throw fail(ctx, 409, "cancelled", "The distributor cancelled this QR");
  if (st === "expired") throw fail(ctx, 410, "expired", "This QR has expired — ask for a fresh one");
  if (st !== "issued") throw fail(ctx, 409, "already_used", "A decision for this delivery is already recorded");
  const p = ctx.s.pools.find((x: any) => x.id === v.pool_id);
  const mem = p?.members.find((x: any) => x.merchant_id === v.merchant_id);
  if (mem && mem.delivery !== "pending") throw fail(ctx, 409, "delivery_closed", "This delivery is already settled");
  const it = ctx.h.txRef(ctx.s, v.issue_tx_id);
  if (it && (it.status === "pending" || it.status === "sent")) throw fail(ctx, 409, "pending_on_chain", "This QR is still being recorded on Sepolia — try again in a few seconds");
  return { v, p, mem };
}

export function routeDelivery(ctx: LiveCtx): any {
  const { s, M, body, token, now, h } = ctx;
  let a: Record<string, string> | null;

  /* public: anyone with the QR */
  if ((a = M("GET", "/verify/:hash"))) {
    const v = list(s).find((x) => x.hash === norm(a!.hash));
    if (!v) throw fail(ctx, 404, "unknown_voucher", "No voucher with this hash was ever issued");
    return verifyView(ctx, v);
  }

  if (!/^\/(d|m|ops)\/vouchers/.test(ctx.path)) return DELIVERY_NOT_MINE;
  const me = token ? s.profiles[token] : null;
  if (!me) throw h.error(401, "Not signed in");

  /* distributor (+ ops) */
  if (M("POST", "/d/vouchers")) {
    if (me.role !== "distributor" && me.role !== "ops") throw h.error(403, "This needs the distributor role");
    const p = s.pools.find((x: any) => x.id === body?.pool_id);
    if (!p) throw fail(ctx, 404, "not_found", "Pool not found");
    if (me.role === "distributor" && p.distributor_id !== me.distributor_id) throw fail(ctx, 403, "not_your_pool", "This pool belongs to another distributor");
    if (p.status !== "funded") throw fail(ctx, 409, "pool_not_funded", "This pool isn't funded yet");
    const mem = p.members.find((x: any) => x.merchant_id === body?.merchant_id);
    if (!mem) throw fail(ctx, 404, "not_found", "Shop not in this pool");
    if (mem.delivery !== "pending") throw fail(ctx, 409, "delivery_closed", "This shop's delivery is already settled");
    const active = list(s).filter((v) => v.pool_id === p.id && v.merchant_id === mem.merchant_id).sort(newest)[0];
    if (active && statusOf(ctx, active) === "issued") return view(ctx, active);
    const v: VoucherRec = {
      id: h.newId(), hash: h.randHex(32).toLowerCase(), pool_id: p.id, merchant_id: mem.merchant_id, distributor_id: p.distributor_id,
      cases: mem.cases, amount_paise: mem.amount_paise, created: now, expires: now + TTL_MIN * 60000,
      issue_tx_id: h.addTx(s, "issue_voucher").id, cancel_tx_id: null, cancelled: false,
      decision: null, cases_received: null, note: null, decided: null, decision_tx_id: null, release_tx_id: null, issue_id: null,
    };
    list(s).push(v);
    return view(ctx, v);
  }
  if (M("GET", "/d/vouchers")) {
    if (me.role !== "distributor" && me.role !== "ops") throw h.error(403, "This needs the distributor role");
    const pool = ctx.query.get("pool_id");
    const st = ctx.query.get("status");
    return [...list(s)]
      .filter((v) => (me.role === "ops" || v.distributor_id === me.distributor_id) && (!pool || v.pool_id === pool) && (!st || statusOf(ctx, v) === st))
      .sort(newest).slice(0, 100).map((v) => view(ctx, v));
  }
  if ((a = M("POST", "/d/vouchers/:hash/cancel"))) {
    const v = list(s).find((x) => x.hash === norm(a!.hash));
    if (!v) throw fail(ctx, 404, "unknown_voucher", "Voucher not found");
    if (me.role === "distributor" && v.distributor_id !== me.distributor_id) throw fail(ctx, 403, "not_your_pool", "Not your voucher");
    if (statusOf(ctx, v) !== "issued") throw fail(ctx, 409, v.decision ? "already_used" : "cancelled", "Only an active voucher can be cancelled");
    v.cancelled = true;
    v.cancel_tx_id = h.addTx(s, "cancel_voucher").id;
    return view(ctx, v);
  }

  /* ops: "Delivery proofs" */
  if (M("GET", "/ops/vouchers")) {
    if (me.role !== "ops") throw h.error(403, "This needs the ops role");
    const lim = Math.min(500, Number(ctx.query.get("limit")) || 200);
    return [...list(s)].sort(newest).slice(0, lim).map((v) => view(ctx, v));
  }

  /* merchant */
  if (me.role !== "merchant" && /^\/m\//.test(ctx.path)) throw h.error(403, "This needs the merchant role");
  if (M("GET", "/m/vouchers")) {
    const all = ctx.query.get("status") === "all";
    return [...list(s)]
      .filter((v) => v.merchant_id === me.merchant_id)
      .filter((v) => {
        if (all) return true;
        const p = s.pools.find((x: any) => x.id === v.pool_id);
        const mem = p?.members.find((x: any) => x.merchant_id === v.merchant_id);
        return statusOf(ctx, v) === "issued" && (!mem || mem.delivery === "pending");
      })
      .sort(newest).map((v) => view(ctx, v));
  }
  if (M("POST", "/m/vouchers/scan")) {
    const { v } = checkFor(ctx, me, body?.qr);
    const it = h.txRef(s, v.issue_tx_id);
    return {
      voucher: view(ctx, v),
      checks: { on_chain: it?.status === "simulated" ? "simulated" : "confirmed", bound_to_you: true, not_expired: true, unused: true, pool_funded: true, expires_in_seconds: Math.round((v.expires - now) / 1000) },
      can_decide: true,
    };
  }
  if (M("POST", "/m/vouchers/decide")) {
    const { v, p, mem } = checkFor(ctx, me, body?.qr);
    const kind = body?.decision;
    if (kind !== "received" && kind !== "partial" && kind !== "not_received") throw fail(ctx, 422, "bad_decision", "decision must be received, partial or not_received");
    const cr = kind === "received" ? v.cases : kind === "not_received" ? 0 : Math.floor(Number(body?.cases_received));
    if (kind === "partial" && !(cr >= 1 && cr < v.cases)) throw fail(ctx, 422, "bad_decision", `cases_received must be between 1 and ${v.cases - 1}`);
    const note = typeof body?.note === "string" && body.note.trim() ? body.note.trim().slice(0, 280) : null;
    v.decision = kind;
    v.cases_received = cr;
    v.note = note;
    v.decided = now;
    v.decision_tx_id = h.addTx(s, "record_decision").id;
    const sku = p ? s.skus.find((k: any) => k.id === p.sku_id) : null;
    let trust: { score: number; delta: number } | null = null;
    let payout: number | null = null;
    let fee: number | null = null;
    let attestation: string | null = null;
    let issue: { id: string; kind: string } | null = null;
    if (kind === "received") {
      fee = Math.floor((v.amount_paise * FEE_BPS) / 10000);
      payout = v.amount_paise - fee;
      v.release_tx_id = h.addTx(s, "deliver").id;
      const att = h.addTx(s, "attest") as any;
      attestation = `https://sepolia.easscan.org/attestation/view/${att.hash ?? h.randHex(32)}`;
      (v as any).attestation_url = attestation;
      if (mem) mem.delivery = "delivered";
      const delta = 14;
      s.trust.score = Math.min(900, s.trust.score + delta);
      s.trust.history.push({ date: h.iso(now), score: s.trust.score });
      s.trust.attestations.unshift({ kind: "MohallaDelivery", pool_id: v.pool_id, url: attestation, created_at: h.iso(now) });
      trust = { score: s.trust.score, delta };
    } else {
      issue = { id: h.newId(), kind: kind === "partial" ? "short_stock" : "cannot_deliver" };
      v.issue_id = issue.id;
    }
    if (sku) {
      s.nudges.push({
        id: h.newId(), kind: kind === "received" ? "trust" : "delivery", audio_url: null, pool_id: v.pool_id, created: now, heard: false, merchant_id: v.merchant_id,
        text_hi: kind === "received" ? `${sku.name} के ${cr} case मिल गए — Sepolia पर दर्ज। Trust Score +14।` : `${sku.name}: ${kind === "partial" ? `${v.cases} में से ${cr} case मिले` : "माल नहीं मिला"} — Sepolia पर दर्ज। पैसा escrow में सुरक्षित है।`,
        text_en: kind === "received" ? `${cr} cases of ${sku.name} received — recorded on Sepolia. Trust Score +14.` : `${sku.name}: ${kind === "partial" ? `${cr} of ${v.cases} cases received` : "not received"} — recorded on Sepolia. Your money stays safe in escrow.`,
      });
    }
    return {
      voucher: view(ctx, v), pool: p ? h.poolView(s, p, me) : null,
      decision_tx: h.txRef(s, v.decision_tx_id), release_tx: h.txRef(s, v.release_tx_id),
      payout_paise: payout, fee_paise: fee, attestation_url: attestation, trust, issue,
    };
  }

  return DELIVERY_NOT_MINE;
}
