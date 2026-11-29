"use client";

// Delivery QR (on-chain): tamper-proof delivery vouchers anchored on Sepolia (DeliveryLedger).
// docs/API_CONTRACT.md → "Delivery QR (on-chain)". Mocked in ./mock/delivery.ts (`?mocks=1`).
// The API sends `RawVoucher` / `RawVerify`; screens use the normalised `Voucher` below (see `toVoucher`, `fromVerify`).
import { ApiError, apiRequest } from "./api";
import type { Pool, TxRef } from "./types";

/** API statuses + "issuing" (derived on the client: issued but the issue tx is still being mined). */
export type VoucherStatus = "issuing" | "issued" | "received" | "partial" | "not_received" | "expired" | "cancelled";
export type DecisionKind = "received" | "partial" | "not_received";

const FEE_BPS = 100;

/* ------------------------------------------------------------ API shapes */

interface Explorer { issue_tx: string | null; decision_tx: string | null; release_tx: string | null; delivery_ledger: string | null; pools: string | null }
interface Contracts { network: "off" | "local" | "sepolia"; chain_id: number | null; delivery_ledger: string | null; pools: string | null }
interface RawSku { id?: string; name: string; name_hi: string; emoji: string; case_size: number }

export interface ChainIdentity {
  merchant_id: string; merchant_id_hex: string; shop_name: string; wallet: string;
  registered: boolean; tx: TxRef | null; explorer_url: string | null;
}

export interface RawVoucher {
  id: string; voucher_hash: string; qr_url: string;
  status: Exclude<VoucherStatus, "issuing">;
  pool: { id: string; status: Pool["status"]; chain_pool_id: string; delivery_deadline: string; sku: RawSku };
  merchant: { id: string; shop_name: string; area_name: string };
  distributor: { id: string; name: string; wallet: string };
  identity: ChainIdentity;
  cases: number; amount_paise: number;
  decision: DecisionKind | null; cases_received: number | null;
  note: string | null; note_hash: string | null;
  issued_at: string; expires_at: string; decided_at: string | null;
  issue_tx: TxRef | null; decision_tx: TxRef | null; release_tx: TxRef | null; cancel_tx: TxRef | null;
  issue_id: string | null;
  explorer_urls: Explorer; contracts: Contracts;
}

export interface RawVerify {
  valid: boolean; voucher_hash: string; status: Exclude<VoucherStatus, "issuing">; decision: DecisionKind | null;
  cases: number; cases_received: number | null; amount_paise: number;
  sku: RawSku;
  pool: { id: string; chain_pool_id: string; status: Pool["status"] };
  shop: { merchant_id: string; merchant_id_hex: string; shop_name: string; area_name: string; wallet: string; identity_registered: boolean };
  distributor: { name: string; wallet: string };
  issued_at: string; expires_at: string; decided_at: string | null; note_hash: string | null;
  issue_tx: TxRef | null; decision_tx: TxRef | null; release_tx: TxRef | null;
  attestation_url?: string | null;
  explorer_urls: Explorer; contracts: Contracts;
  on_chain: { status: "none" | "issued" | "decided" | "cancelled"; decision: DecisionKind | null; cases_received: number | null; merchant: string; distributor: string } | null;
}

export interface ScanResult {
  voucher: RawVoucher;
  checks: { on_chain: "confirmed" | "simulated" | "pending"; bound_to_you: true; not_expired: true; unused: true; pool_funded: true; expires_in_seconds: number };
  can_decide: true;
}

export interface DecideResult {
  voucher: RawVoucher; pool: Pool;
  decision_tx: TxRef; release_tx: TxRef | null;
  payout_paise: number | null; fee_paise: number | null;
  attestation_url: string | null; trust: { score: number; delta: number } | null;
  issue: { id: string; kind: string } | null;
}

/* ------------------------------------------------------- normalised view */

export interface VoucherSku { id?: string; name: string; name_hi?: string; emoji: string; case_size?: number }

export interface Voucher {
  id: string | null;
  voucher_hash: string;
  qr_url: string;
  status: VoucherStatus;
  valid: boolean;
  pool: { id: string; status?: Pool["status"]; chain_pool_id?: string; sku: VoucherSku; area_name?: string | null };
  merchant: { id: string; name: string };
  distributor: { id?: string; name: string; wallet_address: string | null };
  cases: number;
  amount_paise: number;
  expires_at: string;
  created_at: string | null;
  issue_tx: TxRef | null;
  decision_tx: TxRef | null;
  release_tx: TxRef | null;
  identity: { merchant_id: string; merchant_id_hex?: string; shop_name: string; wallet: string | null; registered?: boolean };
  decision: { decision: DecisionKind; cases_received: number; note: string | null; note_hash: string | null; at: string } | null;
  chain: { network: string; chain_id: number | null; contract_address: string | null; contract_url: string | null; pools_address: string | null; pools_url: string | null };
  released_paise: number | null;
  on_chain: RawVerify["on_chain"] | null;
  issue_id: string | null;
  /** EAS delivery attestation (public verify only, `received` once mined). */
  attestation_url: string | null;
}

const withUrl = (tx: TxRef | null | undefined, url: string | null | undefined): TxRef | null => (tx ? { ...tx, explorer_url: tx.explorer_url ?? url ?? null } : null);
const busyTx = (t: TxRef | null | undefined) => !!t && (t.status === "pending" || t.status === "sent");
const liveStatus = (s: Exclude<VoucherStatus, "issuing">, issue: TxRef | null): VoucherStatus => (s === "issued" && busyTx(issue) ? "issuing" : s);
const released = (decision: DecisionKind | null, amount: number, release: TxRef | null) =>
  decision === "received" && release ? amount - Math.floor((amount * FEE_BPS) / 10000) : null;
const chainOf = (c: Contracts | undefined, e: Explorer | undefined): Voucher["chain"] => ({
  network: c?.network ?? "sepolia", chain_id: c?.chain_id ?? null,
  contract_address: c?.delivery_ledger ?? null, contract_url: e?.delivery_ledger ?? null,
  pools_address: c?.pools ?? null, pools_url: e?.pools ?? null,
});

export function toVoucher(r: RawVoucher): Voucher {
  const issue = withUrl(r.issue_tx, r.explorer_urls?.issue_tx);
  const release = withUrl(r.release_tx, r.explorer_urls?.release_tx);
  return {
    id: r.id, voucher_hash: r.voucher_hash, qr_url: r.qr_url, status: liveStatus(r.status, issue), valid: true,
    pool: { id: r.pool.id, status: r.pool.status, chain_pool_id: r.pool.chain_pool_id, sku: r.pool.sku, area_name: r.merchant.area_name ?? null },
    merchant: { id: r.merchant.id, name: r.merchant.shop_name },
    distributor: { id: r.distributor.id, name: r.distributor.name, wallet_address: r.distributor.wallet ?? null },
    cases: r.cases, amount_paise: r.amount_paise, expires_at: r.expires_at, created_at: r.issued_at ?? null,
    issue_tx: issue, decision_tx: withUrl(r.decision_tx, r.explorer_urls?.decision_tx), release_tx: release,
    identity: {
      merchant_id: r.identity?.merchant_id ?? r.merchant.id, merchant_id_hex: r.identity?.merchant_id_hex,
      shop_name: r.identity?.shop_name ?? r.merchant.shop_name, wallet: r.identity?.wallet ?? null, registered: r.identity?.registered,
    },
    decision: r.decision
      ? { decision: r.decision, cases_received: r.cases_received ?? (r.decision === "received" ? r.cases : 0), note: r.note, note_hash: r.note_hash, at: r.decided_at ?? r.issued_at }
      : null,
    chain: chainOf(r.contracts, r.explorer_urls),
    released_paise: released(r.decision, r.amount_paise, release),
    on_chain: null,
    issue_id: r.issue_id ?? null,
    attestation_url: null,
  };
}

export function fromVerify(r: RawVerify): Voucher {
  const issue = withUrl(r.issue_tx, r.explorer_urls?.issue_tx);
  const release = withUrl(r.release_tx, r.explorer_urls?.release_tx);
  return {
    id: null, voucher_hash: r.voucher_hash, qr_url: typeof window !== "undefined" ? `${window.location.origin}/v/${r.voucher_hash}` : `/v/${r.voucher_hash}`,
    status: liveStatus(r.status, issue), valid: r.valid,
    pool: { id: r.pool.id, status: r.pool.status, chain_pool_id: r.pool.chain_pool_id, sku: r.sku, area_name: r.shop.area_name ?? null },
    merchant: { id: r.shop.merchant_id, name: r.shop.shop_name },
    distributor: { name: r.distributor.name, wallet_address: r.distributor.wallet ?? null },
    cases: r.cases, amount_paise: r.amount_paise, expires_at: r.expires_at, created_at: r.issued_at ?? null,
    issue_tx: issue, decision_tx: withUrl(r.decision_tx, r.explorer_urls?.decision_tx), release_tx: release,
    identity: { merchant_id: r.shop.merchant_id, merchant_id_hex: r.shop.merchant_id_hex, shop_name: r.shop.shop_name, wallet: r.shop.wallet ?? null, registered: r.shop.identity_registered },
    decision: r.decision
      ? { decision: r.decision, cases_received: r.cases_received ?? (r.decision === "received" ? r.cases : 0), note: null, note_hash: r.note_hash, at: r.decided_at ?? r.issued_at }
      : null,
    chain: chainOf(r.contracts, r.explorer_urls),
    released_paise: released(r.decision, r.amount_paise, release),
    on_chain: r.on_chain,
    issue_id: null,
    attestation_url: r.attestation_url ?? null,
  };
}

export interface DecisionBody {
  decision: DecisionKind;
  cases_received?: number;
  note?: string;
}

export interface Decided {
  voucher: Voucher;
  payout_paise: number | null;
  fee_paise: number | null;
  attestation_url: string | null;
  trust: { score: number; delta: number } | null;
  issue: { id: string; kind: string } | null;
}

type B = Record<string, unknown>;
const enc = encodeURIComponent;
const get = <T>(p: string) => apiRequest<T>("GET", p);
const post = <T>(p: string, b?: object) => apiRequest<T>("POST", p, (b ?? {}) as B);

export const deliveryApi = {
  /* distributor (ops may call these too) */
  issue: async (pool_id: string, merchant_id: string) => toVoucher(await post<RawVoucher>("/d/vouchers", { pool_id, merchant_id })),
  dVouchers: async (pool_id?: string) => (await get<RawVoucher[]>(`/d/vouchers${pool_id ? `?pool_id=${enc(pool_id)}` : ""}`)).map(toVoucher),
  cancel: async (hash: string) => toVoucher(await post<RawVoucher>(`/d/vouchers/${enc(hash)}/cancel`)),

  /* ops: "Delivery proofs" (live mode: real pools only) */
  opsVouchers: async (limit = 200) => (await get<RawVoucher[]>(`/ops/vouchers?limit=${limit}`)).map(toVoucher),

  /* public (no login): anyone holding the QR can check it */
  verify: async (hash: string) => fromVerify(await get<RawVerify>(`/verify/${enc(hash)}`)),

  /* merchant */
  mVouchers: async (status: "pending" | "all" = "pending") => (await get<RawVoucher[]>(`/m/vouchers?status=${status}`)).map(toVoucher),
  /** Verify only (changes nothing). Errors carry `code`: unknown_voucher, wrong_shop, expired, already_used, cancelled, … */
  scan: async (qr: string) => {
    const r = await post<ScanResult>("/m/vouchers/scan", { qr });
    return { voucher: toVoucher(r.voucher), checks: r.checks };
  },
  decide: async (qr: string, b: DecisionBody): Promise<Decided> => {
    const r = await post<DecideResult>("/m/vouchers/decide", { qr, ...b });
    const v = toVoucher(r.voucher);
    // The response's own txs are the freshest.
    v.decision_tx = withUrl(r.decision_tx, r.voucher.explorer_urls?.decision_tx) ?? v.decision_tx;
    v.release_tx = withUrl(r.release_tx, r.voucher.explorer_urls?.release_tx) ?? v.release_tx;
    if (r.payout_paise != null) v.released_paise = r.payout_paise;
    return { voucher: v, payout_paise: r.payout_paise, fee_paise: r.fee_paise, attestation_url: r.attestation_url, trust: r.trust, issue: r.issue };
  },
};

/* --------------------------------------------------------------- helpers */

const HASH_RE = /^(0x)?[0-9a-f]{64}$/i;

/** Accepts a full voucher URL (…/v/<hash>), `0x<64 hex>` or bare 64-hex. Returns `0x…` lowercase, or null. */
export function parseVoucherInput(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  let cand = v;
  const m = v.match(/\/v\/([^/?#\s]+)/i);
  if (m) cand = decodeURIComponent(m[1]);
  else {
    const h = v.match(/(0x)?[0-9a-f]{64}/i);
    if (h) cand = h[0];
  }
  if (!HASH_RE.test(cand)) return null;
  return (cand.startsWith("0x") || cand.startsWith("0X") ? "0x" + cand.slice(2) : "0x" + cand).toLowerCase();
}

/** Old off-chain delivery payload (MOHALLA1.…). */
export const isLegacyPayload = (raw: string) => raw.trim().startsWith("MOHALLA1.");

export function shortVoucher(h: string | null | undefined, n = 6) {
  if (!h) return "—";
  return h.length <= n * 2 + 3 ? h : `${h.slice(0, n + 2)}…${h.slice(-n)}`;
}

export const isDecided = (s: VoucherStatus) => s === "received" || s === "partial" || s === "not_received";
export const isLive = (s: VoucherStatus) => s === "issuing" || s === "issued";
export const txBusy = (t: TxRef | null | undefined) => !!t && (t.status === "pending" || t.status === "sent");

export type VerifyProblem = "forged" | "wrong_shop" | "expired" | "used" | "cancelled" | "issuing" | "network" | "other";

/** Classifies a verify error / voucher state into a friendly problem. */
export function problemOf(e: unknown, v?: Voucher | null, myMerchantId?: string | null): VerifyProblem | null {
  if (v) {
    if (myMerchantId && v.identity?.merchant_id && v.identity.merchant_id !== myMerchantId) return "wrong_shop";
    if (isDecided(v.status)) return "used";
    if (v.status === "expired") return "expired";
    if (v.status === "cancelled") return "cancelled";
    return null;
  }
  if (e instanceof ApiError) {
    if (e.status === 0) return "network";
    const byCode: Record<string, VerifyProblem> = {
      not_mohalla_qr: "forged", unknown_voucher: "forged", wrong_shop: "wrong_shop", expired: "expired",
      already_used: "used", delivery_closed: "used", cancelled: "cancelled", chain_failed: "forged",
      pending_on_chain: "issuing",
    };
    if (e.code && byCode[e.code]) return byCode[e.code];
    // Known codes without a dedicated screen: show the server's message (pool_not_funded, bad_decision, not_found, not_your_pool, identity_conflict).
    if (e.code) return "other";
    if (e.status === 404 || e.status === 422 || e.status === 400) return "forged";
    if (e.status === 403) return "wrong_shop";
    if (e.status === 410) return "expired";
    if (e.status === 409) return /cancel/i.test(e.detail) ? "cancelled" : "used";
  }
  return "other";
}

export const PROBLEM_TEXT: Record<VerifyProblem, { hi: string; en: string; sub_hi: string; sub_en: string }> = {
  forged: {
    hi: "यह QR नकली या बदला हुआ है",
    en: "This QR is forged or altered",
    sub_hi: "यह कोड Sepolia पर दर्ज नहीं है। माल न लें — distributor से नया QR माँगें।",
    sub_en: "This code isn't recorded on Sepolia. Don't accept the goods — ask the distributor for a fresh QR.",
  },
  wrong_shop: {
    hi: "यह QR किसी और दुकान का है",
    en: "This QR belongs to another shop",
    sub_hi: "यह डिलीवरी आपकी दुकान के नाम पर नहीं है। सही QR माँगें।",
    sub_en: "This delivery isn't addressed to your shop. Ask for the right QR.",
  },
  expired: {
    hi: "इस QR की मियाद ख़त्म हो गई",
    en: "This QR has expired",
    sub_hi: "Distributor से नया QR बनवाएँ — पैसा escrow में सुरक्षित है।",
    sub_en: "Ask the distributor to raise a new QR — your money is safe in escrow.",
  },
  used: {
    hi: "यह QR पहले ही इस्तेमाल हो चुका है",
    en: "This QR was already used",
    sub_hi: "इस डिलीवरी का फ़ैसला पहले ही Sepolia पर दर्ज है।",
    sub_en: "A decision for this delivery is already recorded on Sepolia.",
  },
  cancelled: {
    hi: "Distributor ने यह QR रद्द कर दिया",
    en: "The distributor cancelled this QR",
    sub_hi: "नया QR माँगें।",
    sub_en: "Ask for a new QR.",
  },
  issuing: {
    hi: "QR अभी Sepolia पर दर्ज हो रहा है",
    en: "This QR is still being recorded on Sepolia",
    sub_hi: "कुछ सेकंड में फिर से स्कैन करें।",
    sub_en: "Scan again in a few seconds.",
  },
  network: {
    hi: "Mohalla server से जुड़ नहीं पाए",
    en: "Can't reach the Mohalla server",
    sub_hi: "इंटरनेट देखें और फिर कोशिश करें।",
    sub_en: "Check your connection and try again.",
  },
  other: {
    hi: "QR जाँच नहीं हो पाई",
    en: "Couldn't check this QR",
    sub_hi: "फिर से कोशिश करें।",
    sub_en: "Please try again.",
  },
};

export const STATUS_LABEL: Record<VoucherStatus, { hi: string; en: string; tone: "brand" | "ok" | "warn" | "danger" | "neutral" }> = {
  issuing: { hi: "Sepolia पर दर्ज हो रहा है", en: "Recording on Sepolia", tone: "brand" },
  issued: { hi: "स्कैन का इंतज़ार", en: "Awaiting scan", tone: "brand" },
  received: { hi: "पूरा माल मिला", en: "Received in full", tone: "ok" },
  partial: { hi: "कुछ कम मिला", en: "Partly received", tone: "warn" },
  not_received: { hi: "माल नहीं मिला", en: "Not received", tone: "danger" },
  expired: { hi: "मियाद ख़त्म", en: "Expired", tone: "neutral" },
  cancelled: { hi: "रद्द", en: "Cancelled", tone: "neutral" },
};

export const SEPOLIA_ADDR = (a: string) => `https://sepolia.etherscan.io/address/${a}`;