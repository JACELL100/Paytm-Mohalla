// Types mirror docs/API_CONTRACT.md exactly. Money is always integer paise.

export type Role = "merchant" | "distributor" | "ops";
export type Lang = "hi" | "en";

export interface Health {
  status: "ok";
  auth_mode: "dev" | "supabase";
  chain_mode: "off" | "local" | "sepolia";
  llm: boolean;
  stt: boolean;
  demo_mode: boolean;
  /** live mode: shops a pool needs (MIN_POOL_SHOPS) */
  min_pool_shops?: number;
}

export interface DemoAccount {
  token: string;
  role: Role;
  display_name: string;
  subtitle: string;
}

export interface DemoState {
  now: string;
  demo_mode: boolean;
  /** Minutes between `now` and the demo start (DEMO_NOW), including real time elapsed. */
  clock_offset_minutes: number;
}

export interface DemoClockResponse extends DemoState {
  closed_pools: number;
}

export interface DemoResetResponse {
  ok: boolean;
  now: string;
  /** [cola_id, chips_id, oil_id] — ids change on every reset */
  pools: string[];
  trust: number;
  seconds: number;
}

export interface Attribution {
  text: string;
  url: string;
  licence: string;
  used_for: string;
}

export interface Merchant {
  id: string;
  name: string;
  owner_name: string;
  category: string;
  lat: number;
  lng: number;
  h3_r8: string;
  lang: Lang;
  wallet_address: string;
  area_name?: string;
  h3_r7?: string;
  pincode?: string | null;
  is_simulated?: boolean;
}

export interface Distributor {
  id: string;
  name: string;
  wallet_address: string;
  phone?: string | null;
  coverage_h3?: string[];
  categories?: string[];
  pincodes?: string[];
  is_simulated?: boolean;
}

export type TxKind =
  | "create_pool"
  | "permit"
  | "commit"
  | "mint"
  | "deliver"
  | "refund"
  | "mark_failed"
  | "attest"
  // delivery QR (on-chain)
  | "register_id"
  | "issue_voucher"
  | "record_decision"
  | "cancel_voucher";

export type TxStatus = "pending" | "sent" | "confirmed" | "failed" | "simulated";

export interface TxRef {
  id: string;
  kind: TxKind;
  status: TxStatus;
  tx_hash: string | null;
  explorer_url: string | null;
  created_at: string;
}

export interface Sku {
  id: string;
  name: string;
  category: string;
  case_size: number;
  emoji: string;
  base_case_price_paise: number;
}

export interface Slab {
  min_cases: number;
  disc_bps: number;
}

export interface Loan {
  id: string;
  amount_paise: number;
  rate_bps: number;
  tenure_days: number;
  daily_deduct_bps: number;
  status: "offered" | "active" | "repaid";
}

export interface CreditOffer {
  amount_paise: number;
  limit_paise: number;
  rate_bps: number;
  tenure_days: number;
  daily_deduct_bps: number;
  reason_en: string;
  reason_hi: string;
  eligible: boolean;
}

export type DeliveryStatus = "pending" | "delivered" | "refunded";

export interface PoolMine {
  invited: boolean;
  suggested_cases: number | null;
  reason: { event: string; uplift: number; stock_units: number; need_cases: number } | null;
  committed_cases: number;
  amount_paise: number;
  loan: Loan | null;
  delivery_status: DeliveryStatus | null;
  commit_tx: TxRef | null;
}

export type PoolStatus = "draft" | "open" | "funded" | "failed" | "settled";

export interface Pool {
  id: string;
  /** Supply Risk Engine verdict for this pool's product: distributor / ops views only (null for shops) */
  supply_risk?: SupplyRisk | null;
  sku: Sku;
  distributor: { id: string; name: string };
  target_cases: number;
  committed_cases: number;
  member_count: number;
  base_case_price_paise: number;
  case_price_paise: number;
  disc_bps: number;
  savings_per_case_paise: number;
  slabs: Slab[];
  deadline: string;
  delivery_deadline: string;
  status: PoolStatus;
  center: { lat: number; lng: number; area_name: string };
  mine: PoolMine | null;
  chain: {
    pool_id_hex: string;
    contract_address: string | null;
    contract_url: string | null;
    create_tx: TxRef | null;
  };
  recent_joins: { at: string; cases: number }[];
}

export type NudgeKind = "forecast" | "pool_invite" | "pool_funded" | "delivery" | "credit" | "trust";

export interface Nudge {
  id: string;
  kind: NudgeKind;
  text_hi: string;
  text_en: string;
  audio_url: string | null;
  pool_id: string | null;
  created_at: string;
  heard: boolean;
}

export interface ForecastSummary {
  category: string;
  label_hi: string;
  label_en: string;
  emoji: string;
  uplift: number;
  window_start: string;
  window_end: string;
  event: string | null;
  p50_daily_paise: number;
  need_cases: number | null;
  /** real data: "your_sales" = from this shop's own sales, "estimate" = similar shops nearby */
  basis?: "your_sales" | "estimate";
  basis_days?: number;
  explanation_hi?: string;
  explanation_en?: string;
}

export interface PendingAction {
  id: string;
  kind: "commit";
  summary_hi: string;
  summary_en: string;
  payload: {
    pool_id: string;
    cases: number;
    amount_paise: number;
    use_credit: boolean;
    credit: CreditOffer | null;
    savings_paise: number;
  };
  expires_at: string;
}

// ---------------------------------------------------------------- Supply Risk Engine
export type SupplyLevel = "low" | "medium" | "high";

export interface SupplyEvidence {
  title: string;
  url: string | null;
  source: string | null;
  kind: "news" | "market" | "weather" | "scenario";
  published_at: string;
  age_hours: number;
  /** a Demo Director scenario, not real news: always label it */
  simulated: boolean;
  severity: number;
}

export interface SupplyRisk {
  sku_code: string;
  level: SupplyLevel;
  score: number;
  delay_days: number;
  price_pressure: boolean;
  title_en: string;
  title_hi: string;
  reason_en: string;
  reason_hi: string;
  drivers: { key: string; label: string; label_hi: string; score: number; exposure: number; impact: number; ai: boolean }[];
  evidence: SupplyEvidence[];
  simulated: boolean;
  ai: boolean;
  checked_at: string | null;
}

export interface SupplyDriver {
  key: string;
  label: string;
  label_hi: string;
  score: number;
  rule_score: number;
  news_score: number;
  market_score: number;
  ai: boolean;
  reason_en: string;
  reason_hi: string;
  price_pressure: boolean;
  signal_count: number;
  evidence: SupplyEvidence[];
}

export interface SupplyOverview {
  status: { enabled: boolean; loaded: boolean; computed_at: string | null; refreshed_at: string | null; sources: Record<string, string>; llm: boolean; signals: number };
  drivers: SupplyDriver[];
  products: { sku: Sku & { code: string }; risk: SupplyRisk }[];
  scenarios: { key: string; label: string; active: boolean }[];
  /** distributor: their open / funded pools whose product is at risk, riskiest first */
  my_pools: SupplyPoolAtRisk[];
  /** distributor: the categories the list is limited to (null = everything) */
  categories: string[] | null;
}

export interface SupplyPoolAtRisk {
  pool_id: string;
  status: PoolStatus;
  sku: Sku & { code: string };
  target_cases: number;
  committed_cases: number;
  shops: number;
  delivery_deadline: string;
  area_name: string | null;
  risk: SupplyRisk;
}

export interface MeResponse {
  profile: { id: string; role: Role | null; display_name: string; lang: Lang };
  merchant: Merchant | null;
  distributor: Distributor | null;
}

export type TrustBand = "Building" | "Good" | "Excellent";

export interface HomeResponse {
  merchant: Merchant;
  nudges: Nudge[];
  forecasts: ForecastSummary[];
  invites: Pool[];
  active_pools: Pool[];
  savings: { total_paise: number; pools_joined: number };
  trust: { score: number; band: TrustBand };
  wallet: { balance_paise: number };
}

export interface ForecastDetail {
  category: string;
  label_en: string;
  label_hi: string;
  history: { day: string; value_paise: number }[];
  forecast: { day: string; p10_paise: number; p50_paise: number; p90_paise: number }[];
  reason: { event: string; last_year_uplift: number; explanation_en: string; explanation_hi: string; basis?: "your_sales" | "estimate"; weather?: string | null; weather_source?: string };
  basis?: "your_sales" | "estimate";
  basis_days?: number;
}

export interface ConfirmResponse {
  pool: Pool;
  tx: TxRef;
  loan: Loan | null;
}

export interface VoiceTurnResponse {
  transcript: string;
  reply_text: string;
  reply_lang: Lang;
  reply_audio_url: string | null;
  pending_actions: PendingAction[];
  suggestions: string[];
  /** Set when the merchant said "haan" to an open card: the app must POST /actions/{id}/confirm itself. */
  confirm_action_id: string | null;
}

export interface MerchantDelivery {
  pool: Pool;
  cases: number;
  amount_paise: number;
  status: DeliveryStatus;
}

export interface DeliveryConfirmResponse {
  pool: Pool;
  tx: TxRef;
  payout_paise: number;
  fee_paise: number;
  attestation_url: string | null;
  trust: { score: number; delta: number };
}

export interface TrustResponse {
  score: number;
  band: TrustBand;
  components: {
    honoured_rate: number;
    pools_joined: number;
    sales_stability: number;
    tenure_months: number;
  };
  history: { date: string; score: number }[];
  /** url is null when chain_mode is off (no on-chain attestation) */
  attestations: { kind: string; pool_id: string; url: string | null; created_at: string }[];
}

export interface DistributorOrder {
  pool: Pool;
  deliveries: {
    merchant: { id: string; name: string; lat: number; lng: number };
    cases: number;
    amount_paise: number;
    status: DeliveryStatus;
  }[];
}

export interface DeliveryQr {
  qr_payload: string;
  expires_at: string;
}

export interface DistributorSummary {
  funded_pools: number;
  cases_to_deliver: number;
  received_paise: number;
  pending_paise: number;
  on_time_rate: number;
}

export interface OpsKpis {
  pooled_gmv_paise: number;
  merchant_savings_paise: number;
  loans_paise: number;
  fee_revenue_paise: number;
  active_pools: number;
  funded_pools: number;
  merchants: number;
  avg_trust: number;
  series: { day: string; gmv_paise: number; savings_paise: number }[];
}

/* ---------------------------------------------------------------- phone calls (AI calling agent) */

export type CallStatus = "queued" | "dialing" | "ringing" | "in_call" | "completed" | "no_answer" | "failed" | "cancelled";
export type CallPurpose = "issue" | "pool_closing" | "delivery" | "repayment" | "assist" | "test";

export interface Contact {
  phone: string | null;
  phone_masked: string | null;
  consent: boolean;
  consent_at: string | null;
  lang: Lang;
}

export interface CallTurn {
  role: "agent" | "caller" | "system";
  text: string;
  at: string;
}

export interface Call {
  id: string;
  purpose: CallPurpose;
  status: CallStatus;
  channel: "pstn" | "web";
  to_masked: string;
  lang: Lang;
  merchant: { id: string; name: string; owner_name: string } | null;
  context: {
    sku?: string;
    sku_hi?: string;
    distributor?: string;
    issue_kind?: string;
    note?: string;
    eta?: string | null;
    cases?: number;
    pool_id?: string;
    [k: string]: unknown;
  };
  outcome: { choice?: string; note?: string; summary?: string; actions?: string[] };
  error: string | null;
  attempts: number;
  issue_id: string | null;
  requested_by: "system" | "ops" | "distributor" | "merchant";
  created_at: string;
  answered_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
  /** only on GET /calls/{id} */
  turns?: CallTurn[];
}

export type IssueKind = "delayed" | "short_stock" | "cannot_deliver" | "other";

export interface Issue {
  id: string;
  pool_id: string | null;
  kind: IssueKind;
  kind_label: string;
  note: string;
  eta: string | null;
  context: { sku?: string; sku_hi?: string; distributor?: string; pool_id?: string; [k: string]: unknown };
  /** keyed by merchant_id */
  responses: Record<string, { choice: string; note?: string; at: string }>;
  created_at: string;
  resolved_at: string | null;
}

export interface IssueReportResponse {
  issue: Issue;
  calls: Call[];
  skipped: string[];
}

export interface GatewayStatus {
  online: boolean;
  phone_connected: boolean;
  audio_ready?: boolean;
  device?: { id: string; name?: string } | null;
  health?: { battery?: number; signal?: number; carrier?: string; network?: string } | null;
  reason: string | null;
  active_call_id?: string | null;
  updated_at: string | null;
}

export interface CallContact {
  merchant: { id: string; name: string; owner_name: string; area_name: string };
  phone: null;
  phone_masked: string | null;
  consent: boolean;
  consent_at: string | null;
  lang: Lang;
}

export interface PlaceCallBody {
  purpose: CallPurpose;
  merchant_id?: string;
  to_number?: string;
  consent_confirmed?: boolean;
  lang?: Lang;
  context?: Record<string, unknown>;
  /** "web" rings the merchant's app instead of their phone */
  channel?: "pstn" | "web";
}

/** POST /m/web-call and POST /calls/{id}/web-accept: connect the browser to the agent with this. */
export interface WebCallSession {
  call: Call;
  ws_url: string;
  token: string;
}
export interface IncomingCall {
  call: Call | null;
  ring_seconds: number;
}

export interface OpsHex {
  h3: string;
  center: { lat: number; lng: number };
  boundary: [number, number][];
  demand_index: number;
  merchants: number;
  active_pools: number;
}

export interface TelegramStatus {
  enabled: boolean;
  bot_username: string;
  deep_link: string;
  active_subscribers: number;
}

export interface InvoiceItem {
  raw_name: string;
  sku_id: string | null;
  sku_name: string;
  sku_name_hi: string;
  emoji: string;
  cases: number;
  units_added: number;
  bill_rate_paise: number;
  pool_rate_paise: number;
  potential_savings_paise: number;
  recommended_pool_id: string | null;
  pool_disc_bps: number;
}

export interface ScannedInvoice {
  id: string;
  status: string;
  created_at: string | null;
  supplier_name: string;
  bill_date: string;
  total_paise: number;
  potential_savings_paise: number;
  units_added: number;
  source_mode: "vision" | "sample" | "fallback";
  items: InvoiceItem[];
}

export interface FlashDeal {
  id: string;
  merchant_id: string;
  pool_id: string | null;
  sku_id: string | null;
  title_en: string;
  title_hi: string;
  discount_pct: number;
  original_price_paise: number;
  deal_price_paise: number;
  coupon_code: string;
  broadcast_count: number;
  claims_count: number;
  expires_at: string;
  created_at: string;
}
