# Mohalla API contract (frontend ⇄ backend)

This file is the single source of truth between `frontend/` (Next.js, port 3000) and `backend/` (FastAPI, port 8000).
If either side needs a change, update this file first.

## Conventions
- Base URL: `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`). JSON everywhere, snake_case keys.
- **Money is always integer paise** (`*_paise`). The frontend formats ₹ with Indian digit grouping (`₹1,23,456`).
- Timestamps are ISO-8601 strings with offset. IDs are UUID strings.
- Errors: HTTP 4xx/5xx with `{"detail": "human readable message"}`.
- **Time comes from the demo clock**: always use `now` from `GET /demo/state` (not the browser clock) for countdowns.
- Live updates: **polling**. Poll `GET /pools/{id}` every 1.5 s while a pool page is open, `GET /m/home` every 5 s, `GET /ops/kpis` every 3 s, and `GET /txs/{id}` every 1 s while a tx is pending.

## Auth
Every route except `/health`, `/demo/accounts`, `/demo/state` and `/meta/attributions` needs `Authorization: Bearer <token>`.

| `auth_mode` (from `/health`) | Token |
|---|---|
| `dev` (default when `SUPABASE_URL` is unset) | One of the dev tokens from `GET /demo/accounts`: `dev-merchant`, `dev-distributor`, `dev-ops` |
| `supabase` | The Supabase access token (`session.access_token`). New users have no role until `POST /onboarding`. |

In `dev` mode the login page shows the 3 demo accounts as one-click sign-in. In `supabase` mode it shows Google sign-in + email/password, plus the same demo-account buttons if `demo_mode` is true.

## Shared types (TypeScript notation)

```ts
type Role = 'merchant' | 'distributor' | 'ops'
type Lang = 'hi' | 'en'

interface Merchant { id: string; name: string; owner_name: string; category: string;
  lat: number; lng: number; h3_r8: string; lang: Lang; wallet_address: string }

interface Distributor { id: string; name: string; wallet_address: string }

interface TxRef { id: string; kind: 'create_pool'|'permit'|'commit'|'mint'|'deliver'|'refund'|'mark_failed'|'attest';
  status: 'pending'|'sent'|'confirmed'|'failed'|'simulated';
  tx_hash: string | null; explorer_url: string | null; created_at: string }

interface Sku { id: string; name: string; category: string; case_size: number; emoji: string;
  base_case_price_paise: number }

interface Slab { min_cases: number; disc_bps: number }

interface Loan { id: string; amount_paise: number; rate_bps: number; tenure_days: number;
  daily_deduct_bps: number; status: 'offered'|'active'|'repaid' }

interface CreditOffer { amount_paise: number; limit_paise: number; rate_bps: number; tenure_days: number;
  daily_deduct_bps: number; reason_en: string; reason_hi: string; eligible: boolean }

interface PoolMine {
  invited: boolean; suggested_cases: number | null;
  reason: { event: string; uplift: number; stock_units: number; need_cases: number } | null;
  committed_cases: number; amount_paise: number; loan: Loan | null;
  delivery_status: 'pending'|'delivered'|'refunded'|null; commit_tx: TxRef | null }

interface Pool {
  id: string; sku: Sku; distributor: { id: string; name: string };
  target_cases: number; committed_cases: number; member_count: number;
  base_case_price_paise: number; case_price_paise: number; disc_bps: number;
  savings_per_case_paise: number; slabs: Slab[];
  deadline: string; delivery_deadline: string;
  status: 'draft'|'open'|'funded'|'failed'|'settled';
  center: { lat: number; lng: number; area_name: string };
  mine: PoolMine | null;            // null for distributor/ops callers
  chain: { pool_id_hex: string; contract_address: string | null; contract_url: string | null;
           create_tx: TxRef | null };
  recent_joins: { at: string; cases: number }[]   // anonymised, newest first, max 10
}

interface Nudge { id: string; kind: 'forecast'|'pool_invite'|'pool_funded'|'delivery'|'credit'|'trust';
  text_hi: string; text_en: string; audio_url: string | null; pool_id: string | null;
  created_at: string; heard: boolean }

interface ForecastSummary { category: string; label_hi: string; label_en: string; emoji: string;
  uplift: number; window_start: string; window_end: string; event: string | null;
  p50_daily_paise: number; need_cases: number | null }

interface PendingAction { id: string; kind: 'commit';
  summary_hi: string; summary_en: string;
  payload: { pool_id: string; cases: number; amount_paise: number; use_credit: boolean;
             credit: CreditOffer | null; savings_paise: number };
  expires_at: string }
```

## Endpoints

### Public
| Method | Path | Response |
|---|---|---|
| GET | `/health` | `{status:'ok', auth_mode:'dev'|'supabase', chain_mode:'off'|'local'|'sepolia', llm:boolean, stt:boolean, demo_mode:boolean}` — `llm`/`stt` false means no Groq key: the frontend uses browser `SpeechRecognition` (`hi-IN`) and sends `text` instead of audio |
| GET | `/demo/accounts` | `[{token, role, display_name, subtitle}]` (empty list when `demo_mode` false) |
| GET | `/demo/state` | `{now, demo_mode, clock_offset_minutes}` — `clock_offset_minutes` = minutes between `now` and the demo start (`DEMO_NOW`), including real time elapsed |
| GET | `/meta/attributions` | `[{text, url, licence, used_for}]` — open-data credits (© OpenStreetMap contributors, Open-Meteo, holidays); show them in a footer/about view |

### Profile
| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/me` | | `{profile:{id, role: Role|null, display_name, lang}, merchant: Merchant|null, distributor: Distributor|null}` |
| POST | `/onboarding` | `{role, merchant_id?}` (merchant may claim an unclaimed seeded shop; `GET /onboarding/shops` lists them) | same as `/me` |
| GET | `/onboarding/shops` | | `Merchant[]` (unclaimed, max 20) |
| PATCH | `/me` | `{lang}` | same as `/me` |

### Merchant
| Method | Path | Body | Response |
|---|---|---|---|
| GET | `/m/home` | | `{merchant, nudges: Nudge[] (newest first, max 10), forecasts: ForecastSummary[] (top 3 by uplift), invites: Pool[], active_pools: Pool[], savings:{total_paise, pools_joined}, trust:{score, band:'Building'|'Good'|'Excellent'}, wallet:{balance_paise}}` |
| POST | `/m/nudges/{id}/heard` | | `{ok:true}` |
| GET | `/forecasts/{category}` | | `{category, label_en, label_hi, history:[{day, value_paise}] (last 60 days), forecast:[{day,p10_paise,p50_paise,p90_paise}] (next 28), reason:{event, last_year_uplift, explanation_en, explanation_hi}}` |
| GET | `/pools?scope=near|mine|all` | | `Pool[]` |
| GET | `/pools/{id}` | | `Pool` |
| POST | `/pools/{id}/commit` | `{cases, use_credit}` | `PendingAction` |
| GET | `/credit/offer?amount_paise=` | | `CreditOffer` |
| POST | `/actions/{id}/confirm` | | `{pool: Pool, tx: TxRef, loan: Loan|null}` |
| POST | `/actions/{id}/cancel` | | `{ok:true}` |
| POST | `/voice/turn` | multipart: `audio` (webm/opus file) **or** `text`; optional `lang` | `{transcript, reply_text, reply_lang, reply_audio_url: string|null, pending_actions: PendingAction[], suggestions: string[], confirm_action_id: string|null}` — if `reply_audio_url` is null the frontend speaks `reply_text` with `speechSynthesis`. `confirm_action_id` is set when the merchant said "haan"/yes to an open confirmation card: the frontend then calls `POST /actions/{confirm_action_id}/confirm` (money never moves without that call). Hindi replies are in Devanagari. Sending `audio` while `/health.stt` is false returns 400 (use browser speech recognition + `text`). |
| GET | `/m/deliveries` | | `[{pool: Pool, cases, amount_paise, status}]` |
| POST | `/m/deliveries/confirm` | `{qr_payload}` | `{pool: Pool, tx: TxRef, payout_paise, fee_paise, attestation_url: string|null, trust:{score, delta}}` |
| GET | `/trust/me` | | `{score, band, components:{honoured_rate, pools_joined, sales_stability, tenure_months}, history:[{date, score}], attestations:[{kind, pool_id, url, created_at}]}` |
| GET | `/txs/{id}` | | `TxRef` |

### Distributor
| Method | Path | Response |
|---|---|---|
| GET | `/d/orders` | `[{pool: Pool, deliveries:[{merchant:{id,name,lat,lng}, cases, amount_paise, status:'pending'|'delivered'|'refunded'}]}]` |
| GET | `/d/deliveries/{pool_id}/{merchant_id}/qr` | `{qr_payload, expires_at}` — render as a QR code |
| GET | `/d/summary` | `{funded_pools, cases_to_deliver, received_paise, pending_paise, on_time_rate}` |

### Paytm ops
| Method | Path | Response |
|---|---|---|
| GET | `/ops/kpis` | `{pooled_gmv_paise, merchant_savings_paise, loans_paise, fee_revenue_paise, active_pools, funded_pools, merchants, avg_trust, series:[{day, gmv_paise, savings_paise}]}` |
| GET | `/ops/hexes` | `[{h3, center:{lat,lng}, boundary:[[lat,lng],...], demand_index (0..1), merchants, active_pools}]` |
| GET | `/ops/pools` | `Pool[]` |
| GET | `/ops/txs` | `TxRef[]` (latest 20) |

### Demo Director (ops role, only when `demo_mode`)
| Method | Path | Body | Effect |
|---|---|---|---|
| POST | `/demo/clock` | `{offset_minutes}` (absolute: now = demo start + offset, same unit as `/demo/state`), `{iso}`, or `{advance_minutes}` (relative jump) | Moves the demo clock (it keeps ticking from there). Returns `{now, demo_mode, clock_offset_minutes, closed_pools}`; open pools past their deadline fail immediately |
| POST | `/demo/run-pool-engine` | | Runs pool formation now (at most 4 new pools per run, best first); returns `{created: Pool[]}` |
| POST | `/demo/pools/{id}/simulate-joins` | `{fill: true}` or `{count}` (body optional) | Other seeded shops commit until the target is reached; returns `Pool` + `joined` |
| POST | `/demo/pools/{id}/simulate-delivery` | `{merchant_id?}` (body optional) | Confirms delivery for one or all members except the demo merchant; returns `Pool` + `delivered` |
| POST | `/demo/reset` | | Restores the seeded demo state (< 3 s) and restarts the clock; returns `{ok, now, pools: [cola_id, chips_id, oil_id], trust, mode: 'snapshot'|'full', seconds}`. Pool ids change on every reset |

## Seeded demo state (both sides can rely on this)
- Demo merchant: **Ramesh General Store** (owner Ramesh Gupta, kirana, Marol, Andheri East), token `dev-merchant`.
- Demo distributor: **Shree Ganesh Distributors**, token `dev-distributor`. Ops: **Paytm Ops**, token `dev-ops`.
- Demo clock starts at `2026-12-26T09:00:00+05:30` (New Year week).
- One open pool: **Cola 2L** (case of 9, emoji 🥤), target **40 cases**, **27** committed by **11** shops, slabs `[{20,300},{40,600}]`, deadline = now + 3 minutes (demo clock), Ramesh invited with `suggested_cases = 6`.
- 2 more open pools (e.g. Masala Chips 🍟, Sunflower Oil 🛢️) and 3 historic settled pools so Ramesh has savings and a trust score (~712).
- Ramesh's wallet starts at ₹3,000 (`300000` paise): 6 Cola cases (₹5,076) need Pool Credit. `POST /pools/{id}/commit` with `use_credit:false` and too little balance returns a PendingAction with `use_credit:true` (credit switched on automatically, shown on the card).
- In `chain_mode: off`, a new TxRef is `pending` and becomes `simulated` (fake 0x hash, `explorer_url: null`) after ~1.5 s.
- `DEMO_CLOCK_RATE=0` (backend env) freezes the demo clock — handy while building screens, so the 3-minute pool never expires.

---

## Phone calls (AI calling agent)

Real outbound phone calls placed by an AI agent through an Android phone's SIM (the OpenLine gateway).
**The API only queues calls.** A separate *call worker* on the venue laptop claims queued calls, dials through
the phone, runs the Hindi/English conversation and writes status + transcript back to the same tables.
Calls use **real wall-clock time** (not the demo clock). Poll `GET /calls/{id}` every 1 s while a call is
active (`queued|dialing|ringing|in_call`) to show a live transcript.

```ts
type CallStatus = 'queued'|'dialing'|'ringing'|'in_call'|'completed'|'no_answer'|'failed'|'cancelled'
type CallPurpose = 'issue'|'pool_closing'|'delivery'|'repayment'|'assist'|'test'

interface Contact { phone: string|null; phone_masked: string|null; consent: boolean; consent_at: string|null; lang: 'hi'|'en' }

interface CallTurn { role: 'agent'|'caller'|'system'; text: string; at: string }

interface Call {
  id: string; purpose: CallPurpose; status: CallStatus; channel: 'pstn'|'web';
  to_masked: string; lang: 'hi'|'en';
  merchant: { id: string; name: string; owner_name: string } | null;
  context: { sku?: string; sku_hi?: string; distributor?: string; issue_kind?: string; note?: string;
             eta?: string|null; cases?: number; pool_id?: string; [k: string]: unknown };
  outcome: { choice?: 'wait'|'refund'|'callback'|'joined'|'declined'|'ok'|string; note?: string;
             summary?: string; actions?: string[] };
  error: string|null; attempts: number; issue_id: string|null;
  requested_by: 'system'|'ops'|'distributor'|'merchant';
  created_at: string; answered_at: string|null; ended_at: string|null; duration_seconds: number|null;
  turns?: CallTurn[]          // only on GET /calls/{id}
}

interface Issue { id: string; pool_id: string|null; kind: 'delayed'|'short_stock'|'cannot_deliver'|'other';
  kind_label: string; note: string; eta: string|null; context: object;
  responses: Record<string /*merchant_id*/, { choice: string; note?: string; at: string }>;
  created_at: string; resolved_at: string|null }

interface GatewayStatus { online: boolean; phone_connected: boolean; audio_ready?: boolean;
  device?: { id: string; name?: string } | null;
  health?: { battery?: number; signal?: number; carrier?: string; network?: string } | null;
  reason: string|null; active_call_id?: string|null; updated_at: string|null }
```

| Method | Path | Who | Body | Response |
|---|---|---|---|---|
| GET | `/m/contact` | merchant | | `Contact` |
| PUT | `/m/contact` | merchant | `{phone, consent: boolean, lang?}` | `Contact` (422 if the number is invalid) |
| POST | `/m/call-me` | merchant | | `Call` (needs a saved phone; returns the existing call if one is already active) |
| GET | `/calls?status=a,b&issue_id=&limit=` | any role (merchant: own; distributor: calls for its issues; ops: all) | | `Call[]` newest first |
| GET | `/calls/{id}` | same visibility | | `Call` with `turns` |
| POST | `/calls` | ops | `{purpose, merchant_id?, to_number?, consent_confirmed?, lang?, context?}` (`to_number` needs `consent_confirmed: true`) | `Call` |
| POST | `/calls/{id}/cancel` | ops, own merchant | | `Call` (queued → cancelled; live → agent hangs up) |
| GET | `/calls/contacts` | ops | | `{merchant:{id,name,owner_name,area_name}, phone: null, phone_masked, consent, consent_at, lang}[]` (shops that saved a number; full number never sent) |
| GET | `/calls/gateway` | any signed-in | | `GatewayStatus` (from the worker heartbeat; offline after 30 s silence) |
| POST | `/d/issues` | distributor (own pools), ops | `{pool_id, kind, note, eta?}` | `{issue: Issue, calls: Call[], skipped: string[]}` — queues a call to every member shop that gave consent; `skipped` says why others weren't called |
| GET | `/d/issues` | distributor, ops | | `Issue[]` |

Errors: `409` with a human message when a merchant has no phone / no consent, or (for system/distributor calls)
outside calling hours 09:00–20:00 IST.

---

## Live mode & onboarding

`DEMO_MODE=false` = **live mode**: real wall-clock time, real sign-ups, no invented activity. `DEMO_MODE=true` keeps
the seeded sandbox exactly as before (it is the fallback) and the UI shows a small **"Simulation"** badge.

**What changes in live mode**
- `clock.now()` is real time (IST). `GET /demo/state` still answers (`{now, demo_mode:false, clock_offset_minutes:0}`) so
  countdowns and the call worker keep working; `GET /demo/accounts` returns `[]`; every **other** `/demo/*` route is **404**.
- Dev tokens (`dev-merchant` …) are rejected (401). Sign in with Supabase (Google or email/password).
- Seeded rows carry `is_simulated=true` (`merchants`, `distributors`, `pools`). Every merchant / distributor / ops read
  (home, `/pools`, pool engine, `/ops/*`, `/d/*`, `/calls/contacts`) only sees `is_simulated=false` rows. A simulated pool
  id returns 404. Empty lists are normal: render honest empty states.
- `ops` role only for Supabase users whose email is in `OPS_EMAILS` (comma separated, case-insensitive). They become ops
  automatically on first sign-in. Everyone else gets 403 when picking ops.
- `POST /onboarding` with `role: merchant|distributor` (claiming a seeded shop / the demo distributor) is 409 in live mode:
  use `POST /onboarding/merchant` / `POST /onboarding/distributor`. `GET /onboarding/shops` returns `[]`.
- Pools need `MIN_POOL_SHOPS` shops (default 5; the stage pilot uses 2). The merchant privacy rule ("only see pools with
  N+ shops unless invited/joined") uses the same number.
- New shops start with wallet ₹0, trust band "Building", no sales history. Pool Credit gives shops with no sales history a
  purpose-bound **starter limit** (`STARTER_CREDIT_PAISE`, default ₹15,000): the loan goes straight into the pool escrow.

```ts
interface Health { /* + */ min_pool_shops: number }
interface Merchant { /* + */ area_name: string; h3_r7: string; is_simulated: boolean }
interface Distributor { /* + */ phone: string | null; coverage_h3: string[]; categories: string[]; is_simulated: boolean }

interface ShopCategory { id: 'kirana'|'pharmacy'|'chai'|'sweets'|'dairy'|'bakery'; label_en: string; label_hi: string; emoji: string }
interface OnboardingOptions { demo_mode: boolean; ops_allowed: boolean; min_pool_shops: number;
  shop_categories: ShopCategory[]; product_categories: { id: string; label_en: string; label_hi: string; emoji: string }[];
  default_center: { lat: number; lng: number } }            // Marol, Andheri East
interface GeoPlace { lat: number; lng: number; h3_r7: string; h3_r8: string; area_name: string | null;
  source: 'osm' | 'none' }                                   // OSM Nominatim reverse geocode; null name if it failed
interface Cell { h3: string; center: { lat: number; lng: number }; boundary: [number, number][]; merchants: number }

interface CatalogueSku extends Sku { name_hi: string }
interface Scheme { id: string; sku: CatalogueSku; case_price_paise: number /* distributor's base price */;
  slabs: Slab[]; valid_from: string; valid_to: string /* YYYY-MM-DD */; active: boolean;
  open_pool: { id: string; status: Pool['status']; committed_cases: number; target_cases: number; deadline: string } | null;
  pools_started: number }
interface SchemeReach { merchants: number;   // real shops in coverage
  stocking: number;                          // of those, shops that stock the item's category
  will_invite: number;                       // stocking if > 0, else merchants
  min_pool_shops: number; can_start: boolean; reason: string | null }
```

| Method | Path | Who | Body | Response |
|---|---|---|---|---|
| GET | `/onboarding/options` | signed in | | `OnboardingOptions` |
| GET | `/geo/reverse?lat=&lng=` | signed in | | `GeoPlace` `{lat, lng, h3_r7, h3_r8, area_name, postcode, source}` (never fails: `source:'none'` when OSM is unreachable; `postcode` = the 6-digit PIN at that spot or null) |
| GET | `/geo/cells?lat=&lng=&radius_km=` | signed in | | `Cell[]` (H3 res-7 cells whose centre is within `radius_km`, 0.5–15, of the pin; at least the pin's cell) |
| GET | `/geo/cells?cells=a,b,c` | signed in | | `Cell[]` for those res-7 cells |
| GET | `/geo/pincode/{pin}` | signed in | | `{pincode, lat, lng, radius_km, area_name, localities[], district, state, h3_r7, source}` (OSM Nominatim centre + India Post localities, cached; `radius_km` from the PIN's OSM outline, else 2.5; 422 not 6 digits, 404 unknown, 503 both sources down) |
| GET | `/geo/cells?pincodes=400059,400072` | signed in | | `Cell[]`: res-7 cells within each PIN's `radius_km` of its centre (max 30 PINs) |
| POST | `/onboarding/merchant` | role null/merchant | `{shop_name, owner_name, category, lang, lat, lng, area_name?, pincode?, phone?, consent?}` | `MeResponse` (creates the shop with a fresh wallet, or updates the caller's own real shop; `phone` + `consent` = same as `PUT /m/contact`, 422 if the number is invalid) |
| POST | `/onboarding/distributor` | role null/distributor | `{company_name, phone?, coverage_h3?: string[], pincodes?: string[], center?: {lat,lng}, radius_km?, categories?: string[], wallet_address?}` | `MeResponse` (coverage = the given res-7 cells, else the cells over `pincodes`, else the cells within `radius_km` of `center`; `pincodes` are saved on the distributor; `wallet_address` = optional payout address, else one is derived) |
| GET | `/d/profile` | distributor | | `{distributor: Distributor, coverage: Cell[]}` |
| PATCH | `/d/profile` | distributor | same fields as onboarding, all optional | same as GET |
| GET | `/d/catalogue` | distributor, ops | | `CatalogueSku[]` |
| GET | `/d/schemes` | distributor (own), ops | | `Scheme[]` (active first) |
| POST | `/d/schemes` | distributor | `{sku_id, case_price_paise?, slabs: Slab[] (1–4, increasing min_cases, disc_bps 1–3000), valid_from, valid_to}` | `Scheme` |
| PATCH | `/d/schemes/{id}` | distributor (own) | any of the POST fields | `Scheme` |
| DELETE | `/d/schemes/{id}` | distributor (own) | | `{ok:true}` (409 while it has an open pool; schemes with past pools are archived = `valid_to` set to yesterday) |
| GET | `/d/schemes/{id}/reach` | distributor (own) | | `SchemeReach` |
| POST | `/d/schemes/{id}/start-pool` | distributor (own) | `{target_cases (= one slab's min_cases), deadline_hours (0.25–72), delivery_days? (1–14, default 2)}` | `{pool: Pool, invited: number}` — invites real shops in coverage (those stocking the category, else all), one nudge each. 409 if the scheme is inactive, already has an open pool, or fewer than `MIN_POOL_SHOPS` shops can be invited |
| POST | `/ops/run-pool-engine` | ops | | `{created: Pool[]}` (works in both modes; in live mode only real shops + real schemes) |

`/ops/kpis` gains `simulated: boolean` (true in demo mode). In live mode every KPI counts only real rows.

Notes:
- A profile that claimed a seeded shop (or the demo distributor) in demo mode reads as **not onboarded** in live mode
  (`/me` → `role: null`; role-gated routes 403) until it creates a real shop/company with the endpoints above.
- A new shop gets one welcome nudge (`kind: 'trust'`) so the soundbox card isn't empty.
- The pool closer only closes pools of its own mode (`is_simulated` = `DEMO_MODE`), so a demo-mode API sharing the
  database never fails real pools with its demo clock, and live mode never touches the frozen sandbox.
- Live pool engine: shops without a scanned bill use their shop type's typical mix; each stocking shop counts for at
  least 1 case; if no slab is reachable it uses the lowest slab (pilots have few shops).
- `POST /demo/reset` (demo mode only) still wipes **all** dynamic tables, real pools included.

## Web calls & reminders

In-app ("web") calls: the merchant's browser talks to the **same voice agent** as a phone call, over a plain
WebSocket to the call worker (no WebRTC). Rows live in `calls` with `channel: "web"`, `to_masked: "web"`.
A web call is never `queued`, and the worker's dialler skips `channel='web'` rows.

Status flow: started by the merchant → `dialing` (connecting) → `in_call` (browser joined) → `completed`.
Rung by ops / the scheduler → `ringing` → accepted: `dialing` → `in_call` → `completed`; declined: `no_answer`
(`error: "Call declined"`); nobody answers in `WEB_CALL_RING_SECONDS` (30): `no_answer`
(`error: "Not answered in the app"`, plus `context.phone_fallback: true` when the shop has a phone number with
call consent — ops may then offer a phone call; it is never placed automatically). Accepted but the browser
never connects within 60 s: `failed`. `POST /calls/{id}/cancel` on a web call that hasn't connected → `cancelled`.

```ts
interface WebCallSession { call: Call; ws_url: string; token: string }   // ws_url e.g. "wss://agent.jacell.tech/web"
interface IncomingCall { call: Call | null; ring_seconds: number }
```

| Method | Path | Auth | Body | Returns |
|---|---|---|---|---|
| POST | `/m/web-call` | merchant | `{purpose?: CallPurpose}` (default `assist`) | `WebCallSession` (status `dialing`). Tapping it while a web call rings picks that call up; a second tap returns the same call |
| GET | `/m/incoming-call` | merchant | | `IncomingCall` — the web call ringing in this app (not ones the merchant started). Poll every 3 s while the app is open; also records that the app is open (`merchant_presence`, written ≤ every 30 s) |
| POST | `/calls/{id}/web-accept` | merchant (own) | | `WebCallSession` (status `dialing`). 409 if the call already ended |
| POST | `/calls/{id}/web-decline` | merchant (own) | | `Call` (`no_answer`, `"Call declined"`) |
| POST | `/calls` | ops | `PlaceCallBody & {channel: "web"}` (needs `merchant_id`; no phone/consent needed) | `Call` (status `ringing`) |

**Audio socket** (`ws_url`, served by the call worker, public through the tunnel):
browser → `{"type":"start","mohallaCallId":"<call id>","token":"<token>"}`, then binary PCM16 mono 16 kHz
(20 ms frames), `{"type":"stop"}` to hang up. Worker → binary PCM16 mono 16 kHz (play in order, gapless),
`{"type":"clear"}` (barge-in: drop unplayed audio), `{"type":"stop"}` (agent ended: let queued audio finish),
`{"type":"error","reason"}` before refusing (bad/expired token, not a web call, call already live/ended).
Token = `"<expiry unix>.<hex HMAC-SHA256(WEB_CALL_SECRET, "<call id>|<expiry>")>"`, valid 10 min, issued only by
the API; the API and the worker must share `WEB_CALL_SECRET`.

**Reminder calls** (call worker, `CALL_SCHEDULER=true`, every 60 s, inside `CALL_HOURS_START`–`END` IST, shops
with a phone number + consent only, at most once per `(kind, ref, merchant)` via the unique `call_reminders` row):
`pool_closing` (open pool closing within 2 h and not full → invited shops that haven't joined; ref = pool id),
`delivery` (funded pool due for delivery today → members still waiting; ref = pool id), `repayment` (active Pool
Credit loan, the day before the first and the last daily instalment; ref = `<loan id>:<date>`, context
`instalment_paise`). App seen in the last 2 min → web call (`requested_by: "system"`), else a queued phone call.
Each also leaves a nudge (`pool_invite` / `delivery` / `credit`). Merchants on a call are skipped until the next tick.


## Real data

Real sales in (Paytm statement, voice / manual entry, Paytm webhook), forecasts from them, bill reader,
test top-up. Code: `backend/app/routers/data.py`, `services/{statement_parser,sales,forecast_real,invoices,paytm}.py`.
Tables (all new): `sales_uploads`, `wallet_topups`, `merchant_paytm_links`, `paytm_payments`
(`supabase/migrations/20261129_B_real_data.sql`, applied by `python -m app.scripts.migrate_real_data`).

### Forecast basis
Every forecast now says what it is based on. Added to `ForecastSummary` (in `GET /m/home` → `forecasts[]`)
and `ForecastDetail` (`GET /forecasts/{category}`, also `reason.basis`):

```ts
basis: "your_sales" | "estimate";   // own sales (>= SALES_MIN_DAYS_FOR_OWN_FORECAST = 14 days in the last 120) | similar shops
basis_days: number;                 // days of own sales found
explanation_hi: string; explanation_en: string;   // ForecastSummary only (same text as the detail's reason)
reason.weather: "rain" | "heat" | "normal" | null; reason.weather_source: "Open-Meteo forecast" | "climatology"
```
`your_sales`: the shop's own history (weekday rhythm, level, spread; with >= 180 days the full seasonal model) ×
the festival calendar × the live Open-Meteo 16-day forecast at the shop's location (cached 1 h). Example reason:
"आपकी पिछले 60 दिन की बिक्री और कल की बारिश के अनुमान पर: इस हफ़्ते रोज़ लगभग ₹2,700 की राशन बिकेगी।"
`estimate`: median of similar shops (same category, same H3 r7 cell first), blended with any days the shop has,
labelled "अनुमान: …". Shops with no `category_mix` yet use their shop type's typical mix. Forecasts are recomputed
right after every upload, entry and applied bill.

### Sales
| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/m/sales/upload[?sample=true]` | multipart `file` (CSV / XLSX / PDF, ≤ 8 MB) | `UploadResult` · 422 `{detail}` if unreadable |
| GET | `/m/sales?days=60` | | `SalesOverview` |
| POST | `/m/sales/entry` | `{amount_paise, day?: "today"\|"yesterday"\|"day_before"\|"YYYY-MM-DD"}` | `SalesEntryResult` (sets that day's total) |
| GET | `/m/sales/sample?format=csv\|xlsx` | | generated 60-day Paytm-like statement ending yesterday (file download) |

```ts
interface SalesUpload { id; source: "paytm_csv"|"paytm_xlsx"|"paytm_pdf"|"sample_csv"|"sample_xlsx"|"voice"|"manual";
  filename; rows; rows_used; days; period_start; period_end; total_paise;
  summary: { format; columns: Record<role, header>; skipped: Record<reason, n>; avg_daily_paise; best_day }; created_at }
interface UploadResult { upload: SalesUpload; forecasts: ForecastSummary[]; basis; days_of_sales; avg_daily_paise }
interface SalesOverview { days: {day, amount_paise, txn_count}[]; total_paise; avg_daily_paise; last7_avg_paise;
  basis; days_of_sales; days_needed; last_upload: SalesUpload | null; recent: SalesUpload[]; is_demo_shop }
interface SalesEntryResult { day; amount_paise; basis; days_of_sales; days_needed; forecasts; reply_hi; reply_en }
```
Parser: finds the header row (first 40 rows) and maps columns by English / Hindi keywords (date, time,
date & time, amount / राशि, credit / debit, status / स्थिति, type, payer, txn id); ignores "Net amount",
commission and settlement-date columns; keeps only successful incoming payments (TXN_SUCCESS / Success / सफल;
drops failed, pending, refunded and debit rows); dates day-first (`28/11/2026`, `28-Nov-26`, ISO, Excel serials);
amounts like `₹1,25,000.50`, `Rs. 500/-`, `500 Cr`. PDFs: tables via pdfplumber, else one payment per text line.
An upload REPLACES the days it covers (re-uploading is idempotent); raw payments go to `transactions`
(payer hashed). Sample files: `backend/ml/samples/paytm_statement_sample.{csv,xlsx}` (regenerate with
`python -m ml.samples.paytm_sample`).

**Voice:** "aaj 4200 ki bikri hui", "kal 3,500 ka sale", "आज ४२०० की बिक्री हुई", "today's sales were 4,200",
"chaar hazaar do sau ki bikri" → record the day's sales (LLM tool `record_sales(amount_paise, day?)` and the
rule-based intent `record_sales`). `POST /voice/turn` responses gain `recorded_sales: {day, amount_paise, basis} | null`.

### Bill reader
| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/invoices` | multipart `image` (photo, ≤ 8 MB) | `Bill` incl. `skus` (all SKUs, for the review table) · 503 without `GROQ_API_KEY` |
| GET | `/invoices` · `/invoices/{id}` | | `Bill[]` · `Bill` (+ `skus`) |
| POST | `/invoices/{id}/apply` | `{items?: {line, sku_id \| null, qty_units}[]}` (omit = as parsed) | `{invoice, stock_added[], category_mix[]}` · 409 if already applied |

```ts
interface Bill { id; status: "parsed"|"applied"; supplier; bill_no; date; total_paise; items: BillLine[]; applied; skus? }
interface BillLine { line; name; qty; unit; rate_paise; amount_paise; sku_id | null; sku_name; sku_emoji; category;
  match_score /* rapidfuzz 0-100 */; qty_units /* cases × case_size when the unit is a case */; in_cases }
```
Groq vision (`GROQ_MODEL_VISION`, JSON mode) reads the lines; rapidfuzz matches them to SKUs. Apply:
`inventory += qty_units` (source "bills"); `category_mix = 0.7 × old + 0.3 × this bill's spend share`; forecasts recomputed.

### Wallet: test money (no real payment)
| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/m/wallet` | | `{balance_paise, daily_cap_paise, left_today_paise, topups: Topup[], paytm_checkout, paytm_mid, en, hi}` |
| POST | `/m/wallet/topup` | `{amount_paise}` (₹1 – ₹50,000; ≤ ₹50,000 per shop per IST day) | `{topup: Topup, wallet: {balance_paise}, left_today_paise, en, hi}` · 400 over the cap |
| POST | `/m/wallet/paytm/initiate` | `{amount_paise}` | Paytm staging `{order_id, txn_token, mid, amount, show_payment_page_url, test_upi_id}` · 503 "not configured" without `PAYTM_MID` + `PAYTM_MERCHANT_KEY` |

`Topup = {id, amount_paise, source: "test"|"paytm_staging", status, order_id, created_at, label, label_hi, tx: TxRef}`.
Every top-up is stored in `wallet_topups`, credited to `merchants.wallet_balance_paise` and minted as tINR through a
`chain_txs` row of kind `mint` (with `ref.topup_id`). **UI label wherever it appears: "Test money — no real payment" /
"टेस्ट पैसे — कोई असली भुगतान नहीं"** (also returned as `en` / `hi`).

### Paytm webhook
| Method | Path | Body | Returns |
|---|---|---|---|
| PUT | `/m/paytm-link` | `{mid}` | `{mid, merchant_id}` (409 if the MID belongs to another shop) |
| POST | `/ingest/paytm-webhook` | Paytm notification, form-encoded (`MID, ORDERID, TXNID, TXNAMOUNT, STATUS, TXNDATE, …, CHECKSUMHASH`), flat JSON, or `{head: {signature}, body: {…}}` | `{ok, txn_id, auth, kind: "sale"\|"topup"\|"ignored", …}` |

Auth: with `PAYTM_MERCHANT_KEY` the `CHECKSUMHASH` is verified with Paytm's published scheme (paytmchecksum:
values sorted by key joined by `|`; sha256(string + "|" + salt) + salt; AES-CBC with the merchant key and IV
`@@@@&&&&####$$$$`; base64). Without a key, `PAYTM_WEBHOOK_SECRET` must be sent in the `X-Mohalla-Webhook-Secret`
header. Neither set → 503 (webhook disabled). Only `STATUS=TXN_SUCCESS` counts; `TXNID` is deduplicated
(`paytm_payments`). An `ORDERID` of a pending staging top-up completes it (wallet + tINR mint); otherwise the `MID`
is mapped through `merchant_paytm_links` and the amount is ADDED to that day's sales.

**Testing with Paytm staging** (needs a staging MID + key from Paytm / the organisers): set `PAYTM_MID`,
`PAYTM_MERCHANT_KEY`, `PAYTM_WEBSITE=WEBSTAGING`, `PAYTM_HOST=https://securestage.paytmpayments.com` on the API; set the
notification URL in the Paytm staging dashboard to `https://<api>/ingest/paytm-webhook`; call
`POST /m/wallet/paytm/initiate`, open the checkout (`show_payment_page_url`, posting `mid`, `orderId`, `txnToken`) and pay
with the test UPI ID `7777777777@paytm` from Paytm's testing docs; the notification then mints the tINR.
Without credentials, test the webhook with the shared secret:
`curl -X POST https://<api>/ingest/paytm-webhook -H "X-Mohalla-Webhook-Secret: $SECRET" -d MID=<linked mid> -d TXNID=T1 -d ORDERID=O1 -d TXNAMOUNT=250.00 -d STATUS=TXN_SUCCESS -d "TXNDATE=2026-11-29 10:15:00.0"`

New env vars (all optional): `SALES_UPLOAD_MAX_MB`, `SALES_MIN_DAYS_FOR_OWN_FORECAST`, `WEATHER_LIVE`,
`WEATHER_CACHE_SECONDS`, `INVOICE_MAX_MB`, `VISION_TIMEOUT_SECONDS`, `TOPUP_DAILY_CAP_PAISE`, `PAYTM_MID`,
`PAYTM_MERCHANT_KEY`, `PAYTM_WEBSITE`, `PAYTM_HOST`, `PAYTM_CALLBACK_URL`, `PAYTM_WEBHOOK_SECRET`.

---

## Delivery QR (on-chain)

Tamper-proof delivery receipts anchored on Sepolia in the **DeliveryLedger** contract (EIP-712 domain
`MohallaDelivery` v1, deployed at `0xDe44AD211e5b3E2e8E34B5A7cd3499Fdd1fB2Bbc`). Live pools use it; the old HMAC QR
endpoints `GET /d/deliveries/{pool}/{merchant}/qr` and `POST /m/deliveries/confirm` keep working (demo pools still get
the HMAC QR there; see "Legacy endpoints" below). `POST /d/vouchers` works for demo pools too.

**Flow**
1. The distributor raises a QR for one shop in a **funded** pool → a *voucher*: `voucher_hash = keccak256(abi.encode(
   voucherId, poolId, merchant, distributor, cases, amountPaise, expiresAt, salt))`. The distributor's wallet signs an
   EIP-712 `IssueVoucher`; the operator relays it to `DeliveryLedger.issueVoucher` (event `VoucherIssued`).
   Expiry: 24 h (`DELIVERY_QR_TTL_HOURS`) of **real** time (= the on-chain `expiresAt`); for demo pools the demo clock
   can also expire it (Demo Director fast-forward). The QR should only be shown once `issue_tx.status` is
   `confirmed`/`simulated` (the scan refuses an unmined QR with `pending_on_chain`).
2. **The QR encodes `qr_url` = `<app>/v/<voucher_hash>`**, `<app>` = `PUBLIC_APP_URL`, else the first `https://`
   origin in `FRONTEND_ORIGIN`, else `https://paytm-mohalla.vercel.app` (a phone camera opens the public
   verification page). The in-app scanner accepts that URL **or** the bare hash (`0x` + 64 hex, case-insensitive,
   `0x` optional). Anything else is rejected (`not_mohalla_qr`).
3. The shop owner sees pending vouchers (`GET /m/vouchers`), scans (`POST /m/vouchers/scan` = verify only), then decides
   (`POST /m/vouchers/decide`): `received | partial | not_received` (+ `cases_received` for partial, optional `note`).
   The shop's wallet signs EIP-712 `DeliveryDecision`; the operator relays `recordDecision` → event `DeliveryDecided`,
   which carries the shop's **on-chain identity** (Mohalla merchant id + shop name from the operator-attested identity
   registry; relayer kind `register_id`). It is registered at `POST /onboarding/merchant` (and re-registered when the
   shop is renamed), and - backfill for existing shops - automatically before the shop's first voucher, on
   `GET /m/identity`, or in bulk via `POST /ops/identities/backfill`. No phone numbers or personal names go on-chain.
4. `received` → also releases the escrow (`MohallaPools.confirmDelivery`, distributor gets amount minus fee) + EAS
   attestation + trust update (same as before). `partial` / `not_received` → **no release**; an `issues` row is created
   for ops (kind `short_stock` / `cannot_deliver`, `context.source = "delivery_qr"`, **no calls queued**), and the shop's
   money stays refundable after the pool's delivery deadline (contract rule). The distributor may raise a new QR for
   the same shop afterwards (e.g. a redelivery).
5. Anyone can verify a voucher: `GET /verify/{voucher_hash}` (no auth) — build the `/v/[hash]` page on it.

In `chain_mode: off` everything works the same with simulated TxRefs (`explorer_url: null`, explorer links null) and
`checks.on_chain = 'simulated'`.

```ts
// TxRef.kind gains: 'register_id' | 'issue_voucher' | 'record_decision' | 'cancel_voucher'
type VoucherStatus = 'issued' | 'received' | 'partial' | 'not_received' | 'cancelled' | 'expired'
type Decision = 'received' | 'partial' | 'not_received'

interface ChainIdentity {          // on-chain identity registry entry (wallet -> merchant id + shop name)
  merchant_id: string;             // Mohalla merchant UUID
  merchant_id_hex: string;         // bytes32 on-chain (uuid bytes, right-padded with zeros)
  shop_name: string; wallet: string;
  registered: boolean;             // registration tx sent/confirmed/simulated
  tx: TxRef | null; explorer_url: string | null }

interface Voucher {
  id: string; voucher_hash: string; qr_url: string;
  status: VoucherStatus;           // 'expired' = issued but past expires_at (computed)
  pool: { id: string; status: Pool['status']; chain_pool_id: string; delivery_deadline: string;
          sku: { id: string; name: string; name_hi: string; emoji: string; case_size: number } };
  merchant: { id: string; shop_name: string; area_name: string };      // never phone / owner name
  distributor: { id: string; name: string; wallet: string };           // wallet = the signer of IssueVoucher
  identity: ChainIdentity;
  cases: number; amount_paise: number;
  decision: Decision | null; cases_received: number | null;
  note: string | null;             // only to the shop, its distributor and ops (public verify: note_hash only)
  note_hash: string | null;        // keccak256(utf8(note)) as sent on-chain (0x00.. when no note)
  issued_at: string; expires_at: string; decided_at: string | null;
  issue_tx: TxRef | null; decision_tx: TxRef | null; release_tx: TxRef | null; cancel_tx: TxRef | null;
  issue_id: string | null;         // ops issue created by partial / not_received
  explorer_urls: { issue_tx: string|null; decision_tx: string|null; release_tx: string|null;
                   delivery_ledger: string|null; pools: string|null };
  contracts: { network: 'off'|'local'|'sepolia'; chain_id: number|null;
               delivery_ledger: string|null; pools: string|null } }

interface ScanResult {
  voucher: Voucher;
  checks: { on_chain: 'confirmed'|'simulated';   // an unmined issue tx is an error (409 pending_on_chain), not a state
            bound_to_you: true; not_expired: true; unused: true; pool_funded: true;
            expires_in_seconds: number };
  can_decide: true }

interface DecideResult {
  voucher: Voucher; pool: Pool;
  decision_tx: TxRef; release_tx: TxRef | null;            // release only for 'received'
  payout_paise: number | null; fee_paise: number | null;   // null unless 'received'
  attestation_url: string | null; trust: { score: number; delta: number } | null;
  issue: { id: string; kind: string } | null }             // set for partial / not_received

interface VerifyResult {           // public, masked: no phone, no owner name, no note text
  valid: boolean;                  // true = known voucher whose issue tx hasn't failed
  voucher_hash: string; status: VoucherStatus; decision: Decision | null;
  cases: number; cases_received: number | null; amount_paise: number;
  sku: { name: string; name_hi: string; emoji: string; case_size: number };
  pool: { id: string; chain_pool_id: string; status: Pool['status'] };
  shop: { merchant_id: string; merchant_id_hex: string; shop_name: string; area_name: string; wallet: string;
          identity_registered: boolean };
  distributor: { name: string; wallet: string };
  issued_at: string; expires_at: string; decided_at: string | null; note_hash: string | null;
  issue_tx: TxRef | null; decision_tx: TxRef | null; release_tx: TxRef | null;
  attestation_url: string | null;  // EAS delivery attestation (sepolia, 'received' only, once mined)
  explorer_urls: Voucher['explorer_urls']; contracts: Voucher['contracts'];
  on_chain: { status: 'none'|'issued'|'decided'|'cancelled'; decision: Decision | null;
              cases_received: number | null; merchant: string; distributor: string } | null
              // live contract read in chain modes; null in chain_mode off or if the RPC read failed
}
```

| Method | Path | Who | Body | Response |
|---|---|---|---|---|
| POST | `/d/vouchers` | distributor (own pools), ops | `{pool_id, merchant_id}` | `Voucher` — returns the shop's **active** voucher (issued, not expired) if there is one, else raises a new one |
| GET | `/d/vouchers?pool_id=&status=` | distributor (own), ops | | `Voucher[]` newest first (max 100); `status` = one `VoucherStatus` |
| POST | `/d/vouchers/{voucher_hash}/cancel` | distributor (own), ops | | `Voucher` (`cancelled`; on-chain `cancelVoucher` signed by the distributor). 409 unless `issued` |
| GET | `/m/vouchers?status=pending` or `status=all` | merchant | | `Voucher[]` for this shop, newest first. `pending` (default) = issued, not expired, delivery still pending |
| POST | `/m/vouchers/scan` | merchant | `{qr}` (URL or hash) | `ScanResult` — verify only, changes nothing |
| POST | `/m/vouchers/decide` | merchant | `{qr, decision, cases_received?, note?}` (`cases_received`: required for `partial`, 1..cases-1; ignored otherwise; `note` ≤ 280 chars) | `DecideResult` |
| GET | `/m/identity` | merchant | | `ChainIdentity` (queues the on-chain registration if the shop isn't registered yet) |
| GET | `/verify/{voucher_hash}` | **public, no auth** | | `VerifyResult` (404 `unknown_voucher` if never issued; the hash may omit `0x`, any case) |
| GET | `/ops/vouchers?status=&pool_id=&merchant_id=&limit=` | ops | | `Voucher[]` newest first ("Delivery proofs"; `limit` default 200, max 500; live mode: real pools only) |
| GET | `/ops/vouchers/stats` | ops | | `{total, by_status:{issued, expired, received, partial, not_received, cancelled}, released_paise, identities:{registered, pending, failed}, contracts: Voucher['contracts']}` |
| POST | `/ops/identities/backfill?limit=50` | ops | | `{checked, queued, already_registered, failed:[{merchant_id, code}], remaining_unregistered}` — queues `register_id` for real shops not yet registered (max 200 per call) |

**Errors** (scan, decide, issue, cancel, verify): `{"detail": "<human message>", "code": "<code>"}`

| HTTP | `code` | When |
|---|---|---|
| 400 | `not_mohalla_qr` | payload is not a `/v/<hash>` URL or a 32-byte hex hash |
| 404 | `unknown_voucher` | no such voucher (forged / tampered QR) |
| 403 | `wrong_shop` | voucher belongs to another shop (copied QR) |
| 410 | `expired` | past `expires_at`: ask for a fresh QR |
| 409 | `already_used` | a decision was already recorded |
| 409 | `cancelled` | the distributor cancelled it |
| 409 | `delivery_closed` | this shop's delivery is already delivered / refunded |
| 409 | `pool_not_funded` | pool isn't funded (issue + scan) |
| 409 | `chain_failed` | the issue tx failed on-chain: ask for a fresh QR (`POST /d/vouchers` then raises a new one) |
| 409 | `pending_on_chain` | scan/decide: the issue tx isn't mined yet (chain modes only) — retry in a few seconds |
| 409 | `identity_conflict` | issue / `GET /m/identity`: the shop's wallet is bound on-chain to another merchant id |
| 422 | `bad_decision` | partial without valid `cases_received`, unknown decision |
| 404 | `not_found` | pool / shop not found, or the shop isn't a member (issue) |
| 403 | `not_your_pool` | distributor raising/cancelling for another distributor's pool |

**Legacy endpoints (kept):**
`GET /d/deliveries/{pool_id}/{merchant_id}/qr`
- demo (seeded/simulated) pool → the old HMAC QR, unchanged: `{qr_payload: "MOHALLA1.…", expires_at}` (10 min, demo clock).
- live pool → the shop's active voucher: `{qr_payload, expires_at, voucher_hash, qr_url, voucher: Voucher}`
  (`qr_payload` = `qr_url`).

`POST /m/deliveries/confirm {qr_payload}`
- `MOHALLA1.…` payload → the old HMAC flow, unchanged (bad signature → 400, expired → 410, reused → 409).
- anything else → on-chain voucher, decide `received`; returns the old shape
  `{pool, tx (= release_tx), payout_paise, fee_paise, attestation_url, trust}` + `voucher`, `decision_tx`
  (forged → 400, reused → 409, other errors as above, `detail` only).

Env (backend, all optional): `DELIVERY_LEDGER_ADDRESS` (else `deliveryLedger` from `deployment.<chain_mode>.json`),
`PUBLIC_APP_URL` (base of `qr_url`; else first https `FRONTEND_ORIGIN`, else `https://paytm-mohalla.vercel.app`),
`DELIVERY_QR_TTL_HOURS` (24).

## Supply Risk Engine

Watches news, commodity markets and the rain forecast; warns the **distributor** which products they supply, and
which of their open / funded pools, may arrive late or cost more, so they can warn shops early (e.g. with "Report an
issue"). It informs and never blocks an order; shops don't see it. Code: `backend/app/services/supply_risk.py`,
screen: `/d/supply` (polls every 15 s) plus a strip and per-order chips on `/d`.

- `GET /supply-risk` (distributor or ops; a distributor sees its `categories`, `?all=true` for everything) ->
  `{status, drivers[], products[{sku, risk}], scenarios[], my_pools[], categories}`. `my_pools` (distributor only):
  `[{pool_id, status: open|funded, sku, target_cases, committed_cases, shops, delivery_deadline, area_name, risk}]`
  for its pools whose product is at medium/high risk, riskiest first. `categories: null` = not filtered.
- `GET /supply-risk/{sku_code}` (distributor or ops) -> `{sku, risk}`
- `POST /supply-risk/refresh` (distributor or ops) "Check now": re-fetch the feeds unless another refresh is running
  or the last one was under 5 minutes ago; returns the same body as `GET /supply-risk`
- `POST /ops/supply-risk/refresh` (ops) re-fetch every feed now
- `POST /ops/supply-risk/scenarios/{black_sea_war|truckers_strike|sugar_crunch}` (ops) inject a demo scenario
- `DELETE /ops/supply-risk/scenarios` (ops) remove them

`SupplyRisk` (also on `Pool.supply_risk` in distributor / ops views, e.g. `GET /d/orders`; `null` for shops and until
the engine has data): `{sku_code, level: low|medium|high, score, delay_days, price_pressure, title_en, title_hi,
reason_en, reason_hi, drivers[{key, label, label_hi, score, exposure, impact, ai}], evidence[{title, url, source,
kind: news|market|weather|scenario, published_at, age_hours, simulated, severity}], simulated, ai, checked_at}`.

Evidence with `simulated: true` comes from a demo scenario and must be labelled as such.

