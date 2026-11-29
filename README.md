<div align="center">

# Paytm Mohalla

### The AI buying co-op for Paytm merchants

**One kirana is small. Fifty kiranas on one street buy like a supermarket chain.**
एक दुकान छोटी है — पूरा मोहल्ला मिलकर बड़ा है।

Built by **Team DotLocal** for the **Paytm Build for India AI Hackathon (Mumbai), Track 1: Merchant Growth AI**

[**Live app**](https://paytm-mohalla.vercel.app) · [API docs](https://paytm-mohalla-api.onrender.com/docs) · [Escrow contract](https://sepolia.etherscan.io/address/0x2134bDe5cF058f93c5989fBBA02faBF411320EF0) · [Delivery ledger](https://sepolia.etherscan.io/address/0xDe44AD211e5b3E2e8E34B5A7cd3499Fdd1fB2Bbc) · [Demo runbook](docs/DEMO_RUNBOOK.md)

</div>

---

## Table of contents
1. [What Paytm Mohalla is](#1-what-paytm-mohalla-is)
2. [The problem](#2-the-problem)
3. [How it works, end to end](#3-how-it-works-end-to-end)
4. [Roles and features](#4-roles-and-features)
5. [AI features](#5-ai-features)
6. [Lending: Pool Credit](#6-lending-pool-credit)
7. [**Blockchain: the trust layer** ⛓️](#7-blockchain-the-trust-layer)
8. [AI phone and web calls](#8-ai-phone-and-web-calls)
9. [Telegram alerts and flash deals](#9-telegram-alerts-and-flash-deals)
10. [Real data and open data](#10-real-data-and-open-data)
11. [Architecture](#11-architecture)
12. [Tech stack](#12-tech-stack)
13. [Repository layout](#13-repository-layout)
14. [Live mode and demo mode](#14-live-mode-and-demo-mode)
15. [Running it locally](#15-running-it-locally)
16. [Configuration](#16-configuration)
17. [Deployment](#17-deployment)
18. [Operating rules (read before running a backend)](#18-operating-rules-read-before-running-a-backend)
19. [Testing](#19-testing)
20. [Security, privacy and consent](#20-security-privacy-and-consent)
21. [Business model: why this matters to Paytm](#21-business-model-why-this-matters-to-paytm)
22. [Documentation index](#22-documentation-index)

---

## 1. What Paytm Mohalla is
Paytm Mohalla turns neighbouring Paytm merchants into **one bulk buyer**.

- **AI forecasting:** it predicts what each shop will need from its own sales, local weather and the festival calendar.
- **Pooled orders:** it groups nearby shops into one order sized to unlock the distributor's bulk discount.
- **Instant credit:** shops short of cash get instant **Pool Credit**.
- **Escrow:** every rupee sits in an **all-or-nothing smart-contract escrow** on Ethereum Sepolia until delivery.
- **Delivery proof:** each shop confirms delivery by scanning a **tamper-proof, on-chain delivery QR**.
- **Voice-first:** a Hindi/English AI assistant, **Mohalla Saathi**, talks to shopkeepers in the app, in browser calls and on **real phone calls**. It's designed as a new skill for Paytm's AI Soundbox.

Merchants never see crypto or pay gas. Paytm's relayer signs and pays every transaction fee.

> [!IMPORTANT]
> ### ⛓️ Why blockchain, in 30 seconds
> Mohalla moves **money between strangers**: competing kiranas pool cash for one distributor, and a lender's credit funds the order. Nobody should have to trust anybody else, **including Paytm**. So the rules live in smart contracts on **Ethereum Sepolia**:
> - 🔒 **All-or-nothing escrow:** the pool either fills and the order ships, or **every shop is refunded automatically**.
> - ✍️ **Merchant-signed money movement:** commits and delivery confirmations need the **shop's own EIP-712 signature**. Even the operator can't move a shop's money.
> - 📦 **Tamper-proof delivery QR:** each QR's hash is **registered on-chain** by the distributor; it's single-use, bound to one shop, and expires. Forgeries and copies fail.
> - 🪪 **Non-anonymous decisions:** "received / partial / not received" is written on-chain **with the shop's attested identity** (merchant ID + shop name, never personal data).
> - 💸 **Gasless for merchants:** shops never hold ETH or see crypto. Paytm's relayer pays every fee.
> - 🧾 **Public proof:** anyone can open `paytm-mohalla.vercel.app/v/<hash>` and see the whole delivery on Etherscan.
>
> **3 contracts deployed** · **49 Foundry tests** · **real transactions on Sepolia today** → [jump to the deep-dive](#7-blockchain-the-trust-layer)

## 2. The problem
- **Kiranas pay more for the same stock.** A shop buys 3–5 cases at a time and never reaches distributor discount slabs (e.g. 6% off at 40 cases) that supermarkets and quick-commerce dark stores get.
- **Stock by guesswork.** With no forecast, shops run out during festival and weather spikes and overstock in slow weeks.
- **Little supplier credit.** Distributors don't trust small shops to pay, so they demand cash upfront or price in the risk. Lenders can't see what a loan would be used for.
- **Quick commerce is pulling customers away,** and today's tools only report what already happened.

## 3. How it works, end to end
```
 Forecast ──► Pool ──► Commit by voice ──► Pool Credit ──► Escrow (Sepolia) ──► Delivery QR ──► Decision on-chain ──► Trust score
```
1. **Forecast:** each shop's demand by category, from its Paytm sales (uploaded statement) plus live weather and festivals, with a plain-language reason in Hindi and English.
2. **Pool:** a distributor starts a pool from a scheme, or the pool engine forms one. Nearby shops that stock the item are invited.
3. **Commit:** the shop joins in the app or by voice ("हाँ, 6 केस डाल दो, पैसे बाद में दूँगा"). Money never moves without an explicit confirmation.
4. **Pool Credit:** if the shop is short, a purpose-bound loan pays **straight into the escrow**. It can't be spent on anything else.
5. **Escrow:** the shop's commitment is locked in `MohallaPools`. If the pool reaches its target, it's **Funded**; if not, everyone is refunded automatically.
6. **Delivery QR:** the distributor raises a per-shop QR whose hash is registered on `DeliveryLedger`. The shop scans it by camera, image or PDF, and signs *received / partly received / not received*.
7. **Release:** *received* releases that shop's payment to the distributor (minus a 1% platform fee, on-chain). The signed decision and the shop's identity are recorded on-chain.
8. **Trust:** every honoured order and delivery raises the shop's **Trade Trust Score** (300–900), backed by Ethereum Attestation Service records.

## 4. Roles and features
Three roles, each with its own console. Sign in with Google (Supabase auth) and onboard as a shop or a distributor. Ops access comes from an email allowlist (`OPS_EMAILS`).

### Merchant (shop owner), mobile-first app at `/m`
| Feature | What it does |
|---|---|
| **Onboarding** | Shop name, category, language, location (auto-located draggable map pin; imprecise browser locations are ignored), phone number, and explicit consent for AI calls. A wallet is created silently. |
| **Home / Soundbox feed** | Spoken Hindi or English nudges (demand spikes, pool invites, funded pools, trust changes), forecast cards, open pools, savings, trust ring, wallet. |
| **Demand forecast** | Per-category forecast with an uplift and a reason. Shown as **"based on your sales"** once real sales exist, otherwise as a labelled **estimate**. |
| **My sales** (`/m/sales`) | Upload a **Paytm for Business statement** (CSV / XLSX / PDF) or try a sample. A sales chart appears and forecasts switch to real data. Sales can also be recorded by voice ("aaj 4200 ki bikri hui"). |
| **Bill scan** (`/m/bill`) | Photograph a distributor bill. A vision model reads the items, fuzzy-matches them to products, and updates stock and category mix. |
| **Snap-a-Bill** (`/m/bills`) | Scan a bill and see the **savings you'd get buying the same items through a pool**. Also adds the stock. |
| **Pools** (`/m/pools/[id]`) | Live progress to the target, discount slab, countdown, price vs usual price, your savings, anonymised "a shop just joined" activity. Join once per pool, with Pool Credit or wallet money. |
| **Pool Credit** | Instant, purpose-bound working capital for the order (see [§6](#6-lending-pool-credit)). |
| **Test money** | Clearly labelled top-up of test rupees (tINR) for paying without credit. No real money moves. |
| **Talk to Saathi** (`/m/talk`) | Voice or text assistant: pools, forecasts, stock, savings, trust and credit questions, and preparing an order you confirm. |
| **Calls** (`/m/calls`) | Save a phone number and consent, tap **Call me** (a real phone call) or **Talk in app** (browser call), and see call history with full transcripts. |
| **Deliveries and scan** (`/m/deliveries`, `/m/scan`) | See pending delivery QRs; scan by camera or upload a PDF or image; verify against the chain; record your decision. |
| **Trust** (`/m/trust`) | Trust score gauge, its components, history and attestation links. |
| **Flash deals** | When a pool funds, broadcast a time-limited discount to nearby customers on Telegram. |
| **Telegram alerts** | Connect to `@PaytmMohallaAlertBot` for real-time alerts. |

### Distributor (supplier), desktop console at `/d`
| Feature | What it does |
|---|---|
| **Onboarding** | Company, phone, and coverage area (map pin + radius, or H3 hexagons; pincode lookups are also available). |
| **Schemes** (`/d/schemes`) | Products with case price and discount slabs (e.g. 3% at 10 cases, 6% at 20), plus validity dates. |
| **Start a pool** | From a scheme: invites real shops in the coverage area (preferring those that stock the category). The target is a slab; the deadline is in real hours. |
| **Orders** | Funded pools with each shop's order and the money already in escrow. |
| **Raise delivery QR** | A tamper-proof, single-use, expiring QR per shop, registered on Sepolia, with a downloadable **PDF delivery slip**. |
| **Report an issue** | Delayed, short stock or can't deliver. **The AI phones every affected shop** that gave consent and records whether they'll wait, want a refund or want a callback. |
| **Supply watch** (`/d/supply`) | The **Supply Risk Engine**: watches news, commodity markets and weather for supply shocks and flags at-risk orders. |
| **Telegram alerts** | Pool and delivery alerts in Telegram. |

### Paytm Ops (Paytm's team and the judges' screen), `/ops`
| Feature | What it does |
|---|---|
| **Command centre** | Map of the neighbourhood with H3 demand hexagons and pool pins; live KPIs: pooled order value, merchant savings, Pool Credit issued, Paytm fee revenue, active pools, average trust. |
| **Live calls panel** | The active AI call with an animated status timeline, waveform and **streaming transcript**, then the outcome. Plus recent calls. |
| **Place a call** | Call a consenting shop by phone or **in app**, for a test, an assist, pool-closing, a delivery or a repayment reminder. |
| **Phone-line status** | Whether the SIM gateway phone is online and its call audio is ready. |
| **Delivery proofs** | Every delivery QR and its on-chain status, plus a **Verify a QR** tool. |
| **Pool engine** | Form pools from forecasts on demand. |

### Public
- **`/v/[hash]`:** the public verification page for a delivery QR. Any phone camera opens it and sees the voucher's status timeline (issued → decision → payment released) and every Sepolia explorer link. No login needed.

## 5. AI features
| Feature | How it works |
|---|---|
| **Mohalla Saathi (voice/text agent)** | Groq **`openai/gpt-oss-120b`** with tool calling (pools, forecasts, stock, credit, savings, trust, prepare and confirm orders). Hindi in Devanagari or English. Guardrails: order size capped at 2× need and at the pool's remaining space, credit capped at the limit, prepared actions expire after 5 minutes, and money only moves after an explicit confirmation. |
| **Speech-to-text** | Groq **Whisper large-v3** / **large-v3-turbo**, with confidence filtering to drop noise and hallucinations. |
| **Text-to-speech** | **edge-tts** Hindi (`hi-IN-SwaraNeural`) and Indian English voices; browser speech synthesis as a fallback. |
| **Fallbacks** | OpenRouter free models (`nvidia/nemotron-3-ultra`, `google/gemma-4-31b`), then a **rule-based Hindi/Hinglish intent parser**, so a call still completes if Groq is slow or rate-limited. |
| **Demand forecasting** | Seasonal model on the shop's own sales × category mix × festival uplift × live weather (Open-Meteo 16-day forecast, climatology beyond). An **Amazon Chronos-2** pipeline is included (`backend/ml/forecast_chronos.py`). |
| **Bill reader / Snap-a-Bill** | Groq vision (`qwen/qwen3.8-27b`) extracts line items as JSON; `rapidfuzz` matches them to SKUs. |
| **Supply Risk Engine** | Google News RSS (India), Yahoo Finance commodity futures and USD/INR, and Open-Meteo rain at the Bhiwandi warehouse belt. Signals are rule-scored and LLM-weighed into a per-product risk with English and Hindi reasons; refreshed every 30 minutes. |
| **Pool engine** | Clusters shops on Uber **H3** cells, computes each shop's need (forecast + safety stock − stock), and picks the highest slab the group can realistically reach. |

## 6. Lending: Pool Credit
- **Purpose-bound:** the loan is minted straight into the shop's escrow commitment and can only reach the distributor on delivery. That lowers the lender's risk, which is the point: Paytm can lend to shops it can't lend to today.
- **Limits:**
  - New shops with no history get a starter limit (`STARTER_CREDIT_PAISE`, default **₹15,000**).
  - After a statement upload, the limit follows real average daily inflow, capped at 3× the order.
- **Pricing:** the rate depends on sales stability, with a discount for a good trust score (e.g. 24% a year for a new shop).
- **Repayment:** a daily percentage of Paytm settlements, over 30 days.
- **Explainable:** every offer has a reason in English and Hindi. Requests over the limit are rejected with the limit shown.
- **Production model:** an NBFC partner underwrites and owns the loan; Paytm distributes it and supports collections (the AI calling agent can make repayment reminders).

## 7. Blockchain: the trust layer
Blockchain is not decoration in Mohalla. It is what lets **shops that compete with each other, a distributor, and a lender** put money into one order **without trusting each other or Paytm**. Every rupee's path, and every delivery decision, is enforced by smart contracts and publicly verifiable.

All contracts run on **Ethereum Sepolia** (chain id `11155111`). They're written in **Solidity 0.8.31** on **OpenZeppelin 5**, tested with **Foundry** (49 tests including fee-maths fuzzing), and deployed with **web3.py** (`contracts/deploy.py`).

### 7.1 Contracts on Sepolia
| Contract | Address | What it does |
|---|---|---|
| ⛓️ **MohallaPools** (escrow) | [`0x2134bDe5cF058f93c5989fBBA02faBF411320EF0`](https://sepolia.etherscan.io/address/0x2134bDe5cF058f93c5989fBBA02faBF411320EF0) | All-or-nothing group-buy escrow. Holds each shop's commitment and releases it per shop on delivery, minus a **1% Paytm fee paid on-chain** (`feeBps = 100`). |
| 🪙 **MockINR (tINR)** | [`0x07eFeEa7335747e26d93dAfd40D1745B5f624163`](https://sepolia.etherscan.io/address/0x07eFeEa7335747e26d93dAfd40D1745B5f624163) | Test rupee, 2 decimals (= paise), with **ERC-2612 `permit`** so merchants approve the escrow with a signature instead of a gas-paying transaction. Stands in for rupees in a regulated escrow bank. |
| 📦 **DeliveryLedger** | [`0xDe44AD211e5b3E2e8E34B5A7cd3499Fdd1fB2Bbc`](https://sepolia.etherscan.io/address/0xDe44AD211e5b3E2e8E34B5A7cd3499Fdd1fB2Bbc) | Operator-attested **identity registry**, **distributor-signed delivery vouchers** (the QR), and **merchant-signed delivery decisions**. |
| 🧾 **Ethereum Attestation Service** | [`0xC2679fBD37d54388Ce493F1DB75320D236e1815e`](https://sepolia.easscan.org) | Delivery and commitment **attestations** that make the Trade Trust Score independently checkable. |

### 7.2 The money and proof flow on-chain
```
 SHOP (EIP-712 signs)        PAYTM RELAYER (pays gas)                  CONTRACTS ON SEPOLIA
 ────────────────────        ────────────────────────                  ─────────────────────────────────────────
                             createPool(id, supplier, price, target,   MohallaPools ── PoolCreated
                                        deadline, deliveryDeadline)
 Pool Credit approved  ───►  mint(shopWallet, amount)                  MockINR      ── Transfer  (loan → escrow wallet)
 signs ERC-2612 Permit ───►  permit(shop, MohallaPools, max, sig)      MockINR      ── Approval  (no ETH needed)
 signs Commit(pool,qty) ──►  commitFor(pool, shop, qty, sig)           MohallaPools ── Committed → PoolFunded when full
                                                                            │
           deadline passes, not full ─────────────────────────────►  markFailed + refund(shop)   ── PoolFailed, Refunded
                                                                            │
 DISTRIBUTOR signs IssueVoucher ─► issueVoucher(v, hash, sig)          DeliveryLedger ── VoucherIssued   (= the QR)
 SHOP scans QR, signs DeliveryDecision ─► recordDecision(...)           DeliveryLedger ── DeliveryDecided (with identity)
   └─ if "received": also signs Delivery ─► confirmDelivery(pool, shop) MohallaPools  ── Delivered (99% supplier, 1% Paytm)
                             attest(delivery / commitment)             EAS          ── Attested   (→ trust score)
```

### 7.3 MohallaPools: the all-or-nothing escrow
| Function | Who calls it | What happens |
|---|---|---|
| `createPool(id, supplier, unitPrice, targetQty, deadline, deliveryDeadline)` | Operator | Opens a pool; `id = keccak256(pool uuid)`. |
| `commitFor(id, merchant, qty, sig)` | Anyone may relay, but it needs the **merchant's signature** | Pulls `qty × unitPrice` tINR into escrow; flips to **Funded** at the target. One commitment per shop per pool. |
| `markFailed(id)` | Anyone, after the deadline | An unfilled pool becomes **Failed**. |
| `refund(id, merchant)` | Anyone | **Failed** pool: full refund. **Funded but undelivered** after the delivery deadline: refund that shop. Money always goes back to the merchant. |
| `confirmDelivery(id, merchant, sig)` | Anyone may relay, but it needs the **merchant's signature** | Pays the supplier `amount − fee` and the treasury the fee. |

**Events:** `PoolCreated`, `Committed`, `PoolFunded`, `PoolFailed`, `Delivered`, `Refunded`, `FeeUpdated`.
**EIP-712 domain** `MohallaPools` v1. **Signed types:** `Commit(bytes32 poolId,uint32 qty,uint256 nonce)` and `Delivery(bytes32 poolId,uint256 nonce)`.
**Errors:** `NotOpen`, `DeadlinePassed`, `ExceedsTarget`, `AlreadyCommitted`, `BadSignature`, `NotFunded`, `NotRefundable`, `AlreadySettled`.

### 7.4 DeliveryLedger: the tamper-proof delivery QR
| Function | What happens |
|---|---|
| `registerIdentity(wallet, merchantId, shopName)` | The operator attests who owns a shop wallet (Mohalla merchant ID + shop name). This is what makes later decisions **non-anonymous**. |
| `issueVoucher(v, voucherHash, distributorSig)` | Registers the QR: `voucherHash` must equal `hashVoucher(v)` (pool, merchant, distributor, cases, amount, expiry, salt) **and** carry the distributor's signature. Emits `VoucherIssued`. |
| `recordDecision(voucherHash, decision, casesReceived, noteHash, merchantSig)` | The bound merchant's signed decision: `Received`, `Partial` (cases received) or `NotReceived`. Emits **`DeliveryDecided`, which includes `merchantId` and `shopName`**. |
| `cancelVoucher(voucherHash, distributorSig)` | The distributor withdraws an unused QR. |

**EIP-712 domain** `MohallaDelivery` v1. **Signed types:**
`IssueVoucher(bytes32 voucherHash,bytes32 poolId,address merchant,uint32 cases,uint64 expiresAt,uint256 nonce)`,
`DeliveryDecision(bytes32 voucherHash,uint8 decision,uint32 casesReceived,bytes32 noteHash,uint256 nonce)`,
`CancelVoucher(bytes32 voucherHash,uint256 nonce)`.

**What this rejects (`HashMismatch`, `BadSignature`, `UnknownVoucher`, `NotIssued`, `Expired`, `NotRegistered`, `BadDecision`):**
- a **forged QR** (its hash isn't on-chain),
- a **copied QR** scanned by another shop (bound to one merchant),
- an **expired** QR (24 h by default),
- a **reused** QR (single decision),
- partial cases above what was issued,
- decisions from wallets without an attested identity.

### 7.5 Gasless and signature-based, by design
- **HD wallets:** each shop and distributor has a wallet derived from a private mnemonic (`m/44'/60'/0'/0/{index}`). Shops hold **0 ETH**.
- **Signatures, not transactions:** the shop signs EIP-712 messages and an ERC-2612 permit; Paytm's **operator relays** them and pays gas. So the operator can relay a commit or a delivery, but **can't forge one**.
- **Nonces** on every signer prevent replay across pools and contracts.
- **Outbox + single relayer:** every chain action is a row in `chain_txs`; one relayer sends them in nonce order, retries with gas bumps, and writes back status and the Etherscan hash. The UI shows *pending → confirmed* without ever waiting on the chain.
- **Tuned for Sepolia:** gas limits are about 1.5× measured costs (Sepolia charges 1.4–2.5× a local chain; an EAS attest costs about 1.27M gas), adjustable with `GAS_LIMIT_MULTIPLIER`.

### 7.6 Live on Sepolia: real transactions from today's pools
| Step | Transaction |
|---|---|
| Medicine pool (Paracetamol 500mg) **created** | [`0x38c7…1f15`](https://sepolia.etherscan.io/tx/0x38c78891789627b35819b182c53ba5ebdb97765cb7d69b7f5918808781c41f15) |
| **Pool Credit** minted into the shop's escrow wallet | [`0xd67b…5fd3`](https://sepolia.etherscan.io/tx/0xd67b7610fc8e13fa90671e2824dc4703ceb210c9b672dee666edd345ca1b5fd3) |
| Shop's **signed commit**: pool becomes **Funded 4/4** | [`0x83fe…46df`](https://sepolia.etherscan.io/tx/0x83fe29d37ea53fc8c70f4648ff5383c224bcfcb986c8b439109cef7f4c0546df) |
| Gasless **ERC-2612 permit** (Bread pool) | [`0xd88d…0b89`](https://sepolia.etherscan.io/tx/0xd88d2216dcff1637e02cd62a0c422d6f36d17a6af949ae42ba65deba5f460b89) |
| **Delivery confirmed**: escrow released, 99% to the distributor + 1% Paytm fee | [`0x3b9b…be37`](https://sepolia.etherscan.io/tx/0x3b9b83c653ed8478b958e493c3490ddb195112e4f4d149ab8999b2fc839cbe37) |

See every event live on the [MohallaPools event log](https://sepolia.etherscan.io/address/0x2134bDe5cF058f93c5989fBBA02faBF411320EF0#events) and the [DeliveryLedger event log](https://sepolia.etherscan.io/address/0xDe44AD211e5b3E2e8E34B5A7cd3499Fdd1fB2Bbc#events).

### 7.7 Verify it yourself
1. **Scan any delivery QR** with a phone camera. It opens `paytm-mohalla.vercel.app/v/<hash>` with the voucher's status timeline (issued → decision → payment released) and Etherscan links. No login needed.
2. **In the app,** every money action shows a *pending → confirmed* badge linking to its Sepolia transaction.
3. **From code:** `contracts/smoke_test.py` (mint → permit → commit → funded → delivery) and `contracts/smoke_delivery.py` (identity → issue QR → decision → release) run the full on-chain flows with web3.py.
4. **Tests:** `cd contracts && forge test` (MohallaPools: happy path, refunds, replay, wrong signer, over-target, double delivery, fee fuzzing; DeliveryLedger: forged/replayed/expired vouchers, wrong merchant, double decisions, unregistered identity).

### 7.8 Privacy on a public chain
Sepolia is public and permanent, so **nothing personal goes on-chain**: no phone numbers, no owner names, no sales. Only the Mohalla merchant ID, shop name, wallet address, amounts and decisions. The identity is still **not anonymous**, because the operator's attestation ties each wallet to a registered shop. That's the balance DPDP needs.

### 7.9 From hackathon to production
| Today (prototype) | Production path |
|---|---|
| tINR test rupee on Sepolia | Rupees in a **regulated escrow bank account**, or **RBI's programmable e-rupee** (programmable by merchant, purpose and expiry) |
| Public testnet | A **permissioned chain** or **hash anchoring** on a public chain as the audit trail |
| Server-held HD wallets | Merchant keys on-device via **passkeys / smart accounts**, so not even Paytm can sign for a shop |
| Operator attests identity | Identity attested from **Paytm KYC** |

## 8. AI phone and web calls
**Real phone calls over a SIM, for free**
- The **OpenLine** Android app (MIT, pinned in `calling/openline/`, git-ignored) turns a spare Android phone into a programmable phone line.
- A small helper started through Android's Wireless debugging captures and plays call audio. No root needed.
- The OpenLine gateway runs on the venue laptop and is exposed as **`https://call.jacell.tech`** through a Cloudflare named tunnel.
- **Call flow:** website → API queues a row in `calls` → the call worker (`python -m app.calling`) claims it → dials through the phone → when answered, the gateway streams 16 kHz PCM to the voice agent → speech detection (WebRTC VAD) → Groq Whisper → LLM with tools → edge-tts → audio back into the call. Barge-in, silence handling and goodbye/hang-up are all handled.
- **Who triggers calls:** a distributor's **issue report** (calls every affected consenting shop), Ops (**Place a call**), the merchant (**Call me**), and the optional **reminder scheduler** (pool closing in 2 h, delivery today, repayment due tomorrow; off unless `CALL_SCHEDULER=true`).
- **Rules:**
  - Opt-in consent stored with a timestamp.
  - The AI says it's an AI in its first sentence.
  - System and distributor calls only between 09:00 and 20:00 IST; at most 2 attempts.
  - It never asks for OTP, PIN or card details.
  - A spoken "haan" can only confirm an order the app already prepared, below a limit.
  - Every call is logged with a transcript and outcome.

**In-app web calls**
- The same voice agent over a secure WebSocket at **`wss://agent.jacell.tech/web`**, with HMAC call tokens.
- No WebRTC NAT problems on venue Wi-Fi.
- Full-screen incoming-call and in-call screens with live captions.

**Laptop services:** the gateway, tunnel and worker run as self-restarting Windows tasks (`calling/service/install-services.ps1`). See [`calling/README.md`](calling/README.md).

## 9. Telegram alerts and flash deals
- **`@PaytmMohallaAlertBot`:** shops, distributors, customers and Ops subscribe by deep link. Real-time alerts for a shop joining a pool, a pool funding or failing, and a delivery being confirmed.
- **Street flash deals:** when a shop's pool funds, it can broadcast a time-limited discount coupon to nearby customers on Telegram.
- Telegram is polled **only where `BACKGROUND_JOBS=true` (Render)**, because Telegram allows one poller per bot token. Notification failures are logged and never break a join or a delivery.

## 10. Real data and open data
| Data | Source | Used for |
|---|---|---|
| Shop sales | **Merchant-uploaded Paytm for Business statements**, voice entry, Paytm payment webhook (`/ingest/paytm-webhook`, checksum or shared-secret auth) | Forecasts, credit limits |
| Shop locations | **OpenStreetMap** (Overpass) | Seeded neighbourhood (demo) and maps |
| Weather | **Open-Meteo** archive + 16-day forecast | Forecast covariates, supply risk |
| Festivals | `holidays` Python package (India) | Demand uplift windows |
| Pincodes | India Post postal-pincode API | Pincode lookups and coverage |
| Supply signals | Google News RSS, Yahoo Finance (commodities, USD/INR) | Supply Risk Engine |

Paytm's own merchant transaction data isn't available to outside developers, so in this build merchants bring their real data in. Inside Paytm, this is one internal API. The seeded 300-shop demo neighbourhood in Marol uses real OSM locations with **generated names and simulated sales**; see [`backend/ml/DATA_SOURCES.md`](backend/ml/DATA_SOURCES.md).

## 11. Architecture
```
                      ┌──────────────────────────────────────┐
  Merchant phone ────►│ Next.js frontend (Vercel)            │◄──── Distributor / Paytm Ops (desktop)
  (PWA, mic, camera)  │ Supabase Auth (Google) · polling     │◄──── Anyone: /v/<hash> QR verification
                      └──────────────────┬───────────────────┘
                                         │ REST (Bearer = Supabase JWT)
                      ┌──────────────────▼───────────────────┐
                      │ FastAPI backend (Render, Singapore)  │
                      │ pools · credit · forecasts · trust   │
                      │ delivery vouchers · supply risk      │
                      │ calls API · Telegram bot             │
                      │ background jobs: relayer, pool closer│
                      └───┬──────────────┬───────────────┬───┘
            SQL (psycopg) │        HTTPS │               │ JSON-RPC (web3.py)
      ┌───────────────────▼──┐  ┌────────▼────────┐  ┌───▼──────────────────────────┐
      │ Supabase Postgres    │  │ Groq · OpenRouter│ │ Ethereum Sepolia             │
      │ (Mumbai) + RLS       │  │ Open-Meteo · OSM │ │ MohallaPools · MockINR       │
      │ calls, pools, loans… │  │ Telegram · News  │ │ DeliveryLedger · EAS         │
      └───────────▲──────────┘  └──────────────────┘ └──────────────────────────────┘
                  │ claims queued calls, writes transcripts
      ┌───────────┴──────────────────────────────────────────────┐
      │ Venue laptop (Windows tasks)                             │
      │  call worker + voice agent (:9100) ◄─ agent.jacell.tech  │
      │  OpenLine gateway (:8787) ◄──────────── call.jacell.tech │──► Android phone (SIM) ──► real phone rings
      └──────────────────────────────────────────────────────────┘
```

## 12. Tech stack
| Layer | Technology |
|---|---|
| Frontend | Next.js 16 (App Router), TypeScript, Tailwind CSS, Motion, Leaflet + OpenStreetMap, H3, `qrcode`, QR scanning (`@yudiel/react-qr-scanner`, image/PDF decoding), `jspdf` |
| Backend | Python 3.11, FastAPI, SQLAlchemy 2 (async), psycopg 3 / asyncpg, pydantic-settings, httpx |
| Database / auth | Supabase Postgres + Auth (Google, email), row-level security |
| AI | Groq (gpt-oss-120b, Whisper large-v3/turbo, qwen vision), OpenRouter free models, edge-tts, WebRTC VAD, Amazon Chronos-2 (optional) |
| Blockchain | Solidity 0.8.31 (EVM osaka), OpenZeppelin 5, Foundry, web3.py 7, py-solc-x, Ethereum Attestation Service |
| Telephony | OpenLine (Android SIM gateway), Cloudflare Tunnel |
| Messaging | Telegram Bot API |
| Hosting | Vercel (frontend), Render free web service (backend), Supabase free tier, Sepolia testnet |

Everything runs on **free tiers and open-source tools**.

## 13. Repository layout
```
Paytm-Mohalla/
├── frontend/              Next.js app: landing, merchant app (/m), distributor (/d), ops (/ops), /v/[hash]
├── backend/
│   ├── app/
│   │   ├── routers/       REST endpoints (merchant, distributor, ops, calls, web_calls, delivery, supply, telegram, live, data, demo, public)
│   │   ├── services/      pools, credit, forecasts, trust, delivery vouchers, supply risk, invoices, telegram, flash deals, onboarding…
│   │   ├── calling/       call worker + voice agent (phone /agent and in-app /web), reminders, fake caller
│   │   ├── chain/         web3 relayer (outbox), wallets, ledger, ABIs + deployment files
│   │   ├── core/          config, auth, db, clock
│   │   └── scripts/       init_db, seed, migrations helpers
│   ├── ml/                open-data pipeline, synthetic data, forecasting, sample Paytm statements
│   └── tests/             pytest suite
├── contracts/             MohallaPools, MockINR, DeliveryLedger + Foundry tests + deploy.py / smoke tests
├── supabase/              schema.sql, rls.sql, migrations/*.sql
├── calling/               phone-line setup: README, Windows service scripts, (git-ignored) OpenLine clone + logs
├── docs/                  plans, API contract, demo runbook
└── render.yaml            Render blueprint
```

## 14. Live mode and demo mode
| | **Live mode** (`DEMO_MODE=false`, production) | **Demo mode** (`DEMO_MODE=true`, fallback) |
|---|---|---|
| Clock | Real time | Demo clock (26 Dec 2026), Demo Director can move it |
| Sign-in | Google / email (Supabase) only | One-tap demo accounts (Ramesh, Shree Ganesh Distributors, Paytm Ops) too |
| Data | Only real accounts (`is_simulated = false`) | Seeded 300-shop Marol neighbourhood, labelled "Simulation" |
| Pools | Fill only when real shops join; `MIN_POOL_SHOPS` (2 for the pilot) | Demo Director: simulate joins, deliveries, reset |

Switching modes is one environment variable on Render. Each mode only closes and relays its own pools.

## 15. Running it locally
**Prerequisites:** Node 22+, Python 3.11, [`uv`](https://github.com/astral-sh/uv), optionally [Foundry](https://getfoundry.sh).

```bash
# Backend: zero-config runs on SQLite, dev logins and a simulated chain
cd backend
uv venv .venv && uv pip install -p .venv -r requirements.txt
.venv/Scripts/python -m app.scripts.init_db         # Linux/macOS: .venv/bin/python
.venv/Scripts/python -m app.scripts.seed
.venv/Scripts/python -m app --port 8000             # use `python -m app` on Windows (selector event loop)

# Frontend (new terminal)
cd frontend
npm install && cp .env.example .env.local && npm run dev    # http://localhost:3000
# Add ?mocks=1 to any URL to run the whole UI on an in-memory mock backend

# Contracts
cd contracts
forge install OpenZeppelin/openzeppelin-contracts foundry-rs/forge-std --no-git
forge test
uv venv .venv && uv pip install -p .venv -r requirements.txt
.venv/Scripts/python deploy.py --network local      # or --network sepolia (needs contracts/.env)

# Phone calling (optional, Windows laptop + Android phone): see calling/README.md
cd backend && uv pip install -p .venv -r requirements-calling.txt && .venv/Scripts/python -m app.calling
```

## 16. Configuration
All settings are environment variables; `backend/.env.example` and `frontend/.env.example` document every one. The important groups:

| Group | Variables |
|---|---|
| Database / auth | `DATABASE_URL` (Supabase transaction pooler), `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `OPS_EMAILS` |
| Mode | `DEMO_MODE`, `MIN_POOL_SHOPS`, `BACKGROUND_JOBS`, `STARTER_CREDIT_PAISE` |
| AI | `GROQ_API_KEY`, `GROQ_MODEL_AGENT`, `GROQ_MODEL_STT`, `GROQ_MODEL_VISION`, `OPENROUTER_API_KEY`, `OPENROUTER_MODELS` |
| Chain | `CHAIN_MODE` (`off`/`local`/`sepolia`), `SEPOLIA_RPC_URL`, `OPERATOR_PRIVATE_KEY`, `MERCHANT_MNEMONIC` (private; never anvil's public one on Sepolia), `GAS_LIMIT_MULTIPLIER` |
| Calls | `OPENLINE_URL`, `OPENLINE_API_KEY`, `CALL_AGENT_WS_URL`, `WEB_CALL_SECRET`, `CALL_SCHEDULER`, `CALL_HOURS_START/END` |
| Delivery QR | `DELIVERY_QR_TTL_HOURS`, `PUBLIC_APP_URL` (defaults to `FRONTEND_ORIGIN`) |
| Telegram | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_POLLING` |
| Paytm | `PAYTM_WEBHOOK_SECRET`; `PAYTM_MID`, `PAYTM_MERCHANT_KEY`, `PAYTM_WEBSITE`, `PAYTM_HOST` (staging, optional) |
| Frontend | `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_USE_MOCKS` |

Secrets live only in git-ignored `.env` files and in each platform's environment settings.

## 17. Deployment
| Part | Where | How |
|---|---|---|
| Frontend | **Vercel** (Hobby), root `frontend/` | Auto-deploys every push to `main` |
| Backend | **Render** free web service `paytm-mohalla-api`, Singapore | Auto-deploys pushes to `main` that touch `backend/`; start command `python -m app --host 0.0.0.0 --port $PORT`; see `render.yaml` |
| Database | **Supabase** (Mumbai) | Tables via `python -m app.scripts.init_db`; additive SQL in `supabase/migrations/`; RLS in `supabase/rls.sql` |
| Contracts | **Sepolia** | `contracts/deploy.py --network sepolia` (web3.py); `--only DeliveryLedger` deploys just the ledger |
| Phone line | Venue laptop | `calling/service/install-services.ps1` registers the gateway, tunnel and worker as auto-restarting Windows tasks |

Render's free plan sleeps after 15 minutes idle. Open `/health` a few minutes before a demo.

## 18. Operating rules (read before running a backend)
1. **Only Render runs background jobs.** Any local backend pointed at the shared Supabase DB **must** set `BACKGROUND_JOBS=false` and `DEMO_MODE=false`. A second relayer with the same operator wallet sends duplicate transactions and nonce clashes; an old demo-mode backend fails real pools.
2. **Database changes are additive only** (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, RLS on new tables). Never drop, truncate, reseed or `/demo/reset` against production.
3. **Never place or queue phone calls without the owner's permission.** The call worker dials anything queued.
4. **One OpenLine phone handles one call at a time.** If its call audio shows "stopped", turn on Wireless debugging and tap Start in the OpenLine app. Keep the phone charging, with battery optimisation off.
5. **Commits:** no secrets in the diff.

## 19. Testing
- **Backend:** `cd backend && .venv/Scripts/python -m pytest -q`. About 200 tests on a throwaway SQLite (conftest isolates them): API contract shapes, live mode, pooling, credit, delivery vouchers, calls, the web-call worker, the real-data parsers, supply risk, pincodes, performance budgets.
- **Contracts:** `cd contracts && forge test`. MohallaPools (happy path, refunds, replay, signatures, fee-maths fuzzing) and DeliveryLedger (forged/replayed/expired vouchers, double decisions).
- **Frontend:** `cd frontend && npm run build && npm run lint`.
- **End to end:** `contracts/smoke_test.py`, `contracts/smoke_delivery.py`, and `backend/app/calling/fake_caller.py` (plays the phone gateway's role with real speech).

## 20. Security, privacy and consent
- Row-level security on every table; the browser key can't read phone numbers, chat IDs or transcripts.
- Calls only to numbers with recorded consent; the AI identifies itself; calling hours enforced; no OTP/PIN/card collection.
- Pools show only anonymised totals; no shop sees another shop's sales or name.
- Nothing personal goes on-chain: only the Mohalla merchant ID, shop name and wallet.
- Test money (tINR) is clearly labelled; no real payments move in this build.

## 21. Business model: why this matters to Paytm
- **Pool fee:** 1–2% of pooled order value, enforced on-chain (1% configured).
- **Lending distribution:** purpose-bound Pool Credit opens lending to merchants who are hard to underwrite today; Paytm earns distribution fees and supports collections.
- **Brand promotions:** FMCG brands pay to place their slab schemes in front of ready-made pools.
- **AI Soundbox:** Mohalla is a paid skill for Paytm's AI Soundbox (subscriptions and AI usage).
- **Network effect:** every new shop on a street makes each pool fill faster.

## 22. Documentation index
| Document | What's in it |
|---|---|
| [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md) | Every endpoint and response shape (calls, live mode, web calls, real data, delivery QR, supply risk) |
| [`docs/DEMO_RUNBOOK.md`](docs/DEMO_RUNBOOK.md) | Stage checklist, live demo script, fallbacks, likely judge questions |
| [`docs/NEW_IMPLEMENTATION_PLAN.md`](docs/NEW_IMPLEMENTATION_PLAN.md) | Final-round plan and research (Paytm lending reach, calling options) |
| [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) | Original round-1 plan |
| [`calling/README.md`](calling/README.md) | Phone gateway, tunnel, call worker, phone setup and troubleshooting |
| [`contracts/README.md`](contracts/README.md) | Contracts, tests, web3.py deployment |
| [`backend/ml/DATA_SOURCES.md`](backend/ml/DATA_SOURCES.md) | Open data sources, licences, attribution |

---

<div align="center">

Data: © OpenStreetMap contributors · Weather by Open-Meteo.com · Built on free and open-source tools.

</div>
