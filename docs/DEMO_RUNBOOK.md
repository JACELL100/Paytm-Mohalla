# Mohalla: Final-Round Runbook

Everything in the demo is live: real sign-ups, real Supabase data, real Sepolia transactions, real phone calls.

**Links**
- App: https://paytm-mohalla.vercel.app
- Ops console: `/ops` (sign in with Google as `jacelljamble@gmail.com`)
- API health: https://paytm-mohalla-api.onrender.com/health

---

## 1. Before you leave for the venue
- [ ] **Supabase settings**
  - Authentication → URL Configuration: Site URL `https://paytm-mohalla.vercel.app`, Redirect URLs `https://paytm-mohalla.vercel.app/**`.
  - Providers → Email: **Confirm email OFF**.
- [x] **Ops access:** `jacelljamble@`, `mayankbereal1@` and `svpathak5@gmail.com` (Render `OPS_EMAILS`). Sign in with Google.
- [ ] **Gateway phone (Samsung, SIM 9833823889)**
  - Fully charged, charger packed.
  - Preferred SIM for calls set to that SIM (not "Ask always").
  - Private DNS set to `dns.quad9.net`.
- [ ] **Prepare the cast** (each on their own phone, signed in with Google):
  - **Distributor** (teammate): sign up as distributor, coverage = a radius around the venue (Marol), then on **Schemes** add one scheme, e.g. Cola 2L, case price, slabs `2 cases → 3%`, `6 cases → 6%`.
  - **One or two teammate shops**: sign up as merchants with a location near the venue, a phone number, and call consent on.
- [ ] **Record a backup video** of one full run (section 3).

## 2. At the venue (start about 15 minutes before your slot)
1. Laptop on the hotspot or venue Wi-Fi. Gateway phone on Wi-Fi (or mobile data) with the OpenLine app open.
2. The gateway, tunnel and call worker run as **Windows background tasks** ("Mohalla Gateway/Tunnel/Worker"): they start at login, run hidden, and restart themselves if they crash. Nothing to start by hand. Logs: `calling\logs\`. If one is down: Task Scheduler → right-click the task → Run, or run `.\calling\service\install-services.ps1` again. Keep the laptop plugged in (sleep is disabled on AC power).
3. Open the API health link. The first request wakes Render (about 1 minute).
4. Open `/ops`. The header pill must say **Phone line online**. If it says "phone offline", open the OpenLine app and wait for "Connected".
5. Optional sanity call: **Place a call → test** to a teammate's phone.

## 3. The 5-minute live demo
| # | Who | Action | What the judges see |
|---|---|---|---|
| 1 | Judge | Opens the app on their phone, **Continue with Google**, onboards as a shop: name, pin on the map near Marol, their phone number, consent on | A real shop is created, with a wallet and trust "Building" |
| 2 | Judge | **मेरी बिक्री → सैंपल स्टेटमेंट से आज़माएँ** (or uploads a real Paytm statement) | A sales chart. Forecast cards switch from "अनुमान" to "आपकी बिक्री पर आधारित", with weather |
| 3 | Distributor | **Schemes → Start a pool** (2-hour deadline) | "Will invite N shops". The judge's phone shows the pool invite and Soundbox nudge |
| 4 | Judge | **बोलें**: "हाँ, 6 केस डाल दो, पैसे बाद में दूँगा" → Confirm | Pool Credit approved, commit **pending → confirmed on Sepolia** (Etherscan link) |
| 5 | Teammate shop | Joins the same pool | The pool fills and flips to **Funded** |
| 6 | Distributor | **Report an issue → Delayed**, ETA "kal shaam 6 baje" | **The judge's phone rings.** The AI explains the delay in Hindi and asks wait or refund. The transcript streams live on `/ops` |
| 7 | Judge | Answers "इंतज़ार करूँगा" | The answer appears on the distributor's order and in ops |
| 8a | Distributor | On the funded order, **Raise delivery QR** on the judge's shop row → wait for **Confirmed on Sepolia** (≈15–60 s) → **PDF** (or show the QR on screen) | A one-time voucher anchored on Sepolia: QR, short hash, 24 h expiry, issue-tx Etherscan link. The PDF slip has the QR, full hash and tx link |
| 8b | Judge | Home card **डिलीवरी QR आया है → Scan**: camera, or **upload** the slip PDF / a photo of the QR | **✓ Sepolia पर सत्यापित** with item, cases, distributor. Forged, expired, other shop's or reused QRs get a clear red/amber screen |
| 8c | Judge | Picks **पूरा माल मिला** (or *कुछ कम मिला* + cases, or *माल नहीं मिला* + note) → **पक्का करें** | The decision is signed on-chain under the shop's Mohalla ID + shop name. On *received*: escrow pays the distributor minus 1% fee, trust score goes up, EAS link. On partial / not received: money stays in escrow, ops gets an issue |
| 8d | Any judge | Scans the QR with the **phone camera** (or opens `/v/<hash>`), no login | Public proof page: status timeline (issued → decision → payment) with every Sepolia tx and contract address linked to Etherscan, and **Scan another QR**. Ops sees it under **Delivery proofs / Verify a QR** |
| 9 | Presenter | Close on the credit slide | Purpose-bound credit, lending reach "about 7% as reported", 1.64 crore merchants |

**Extra moments if time allows**
- **Web call:** the merchant taps **ऐप में बात करें** and talks to Saathi in the browser, or ops clicks **Call in app** and the judge's app rings.
- **Bill scan:** photograph a distributor bill; the stock updates.

## 4. Fallbacks
| Problem | Do this |
|---|---|
| Phone call doesn't ring | Use **Call in app** (web call) from ops. Check the OpenLine app says Connected and the phone has signal |
| Sign-up fails / no internet on the judge's phone | Use a teammate's pre-made shop |
| Live mode breaks badly | Render → Environment → `DEMO_MODE=true` → Save (redeploys in about 2 minutes). The round-1 seeded demo returns, with one-tap logins and the Demo Director |
| Delivery QR won't scan with the camera | Use **upload** (the slip PDF or a screenshot) or **paste** the link / hash on the scan screen |
| Sepolia is slow | Say so; the app shows "pending" honestly and the transaction confirms in 15–60 s |
| Groq is rate-limited | Calls fall back to OpenRouter, then to rule-based Hindi replies; calls still finish |
| Everything is down | Play the backup video |

## 5. Don'ts
- **Don't press "Reset demo"** after the pilot starts. It wipes all pool data, real pools included.
- Keep the reminder scheduler off (`CALL_SCHEDULER` unset) unless you want automatic calls.
- One phone call at a time; the gateway phone handles one call.
- Distributor-triggered calls only go out **09:00–20:00 IST**. Ops-placed calls work at any time.
- Don't run a second backend with background jobs on: there is only one blockchain relayer.

## 6. Likely judge questions
- **"Is this real Paytm data?"**: real statements the merchant uploads, plus a Paytm webhook endpoint. Inside Paytm it's one internal API.
- **"Is calling legal?"**: opt-in consent stored with a timestamp, the AI identifies itself in the first sentence, calling hours are enforced, and it never asks for OTP/PIN/card details. In production it would use Paytm's registered telecom lines; the SIM gateway is the free prototype of the same flow.
- **"Why blockchain?"**: escrow nobody can move without the merchant's signature, gasless for merchants. In production it maps to RBI's programmable e-rupee or a bank escrow, with the chain as the audit trail.
- **"What does it cost to run?"**: everything here is on free tiers and open source.
