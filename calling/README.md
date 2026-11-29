# Mohalla phone calls (AI calling agent)

Real outbound calls to shopkeepers, placed by an AI agent ("Mohalla Saathi") through an Android phone's SIM.

```
Website ──► API (Render) ──► calls table (Supabase) ◄──── polled every 2 s ────┐
                                                                                │
 venue laptop ┌─────────────────────────────────────────────────────────────────┴───┐
              │ python -m app.calling   (backend/app/calling)                        │
              │   worker.py  claim queued call → POST /v1/calls → follow it → status │
              │   agent.py   ws://127.0.0.1:9100/agent  ◄── gateway connects on answer│
              │              VAD → Groq Whisper → LLM + tools → edge-tts → audio back │
              │ OpenLine gateway (calling/openline/server, port 8787) ◄─ public URL ─┼──► Android phone + SIM ──► callee
              └──────────────────────────────────────────────────────────────────────┘
```

* The **API only queues** rows in `calls` (`POST /calls`, `/m/call-me`, `POST /d/issues`). It never talks to the phone.
* The **worker** claims one queued call at a time, dials through OpenLine, maps gateway states to ours
  (`dialing → ringing → in_call → completed | no_answer | failed | cancelled`), retries unanswered calls once
  after `CALL_RETRY_MINUTES`, and writes a heartbeat (`worker_status`, shown by `GET /calls/gateway`) every 5 s.
* When the callee answers, the gateway opens a WebSocket to the **agent** (raw 16 kHz PCM both ways). The agent
  speaks the opening line at once (synthesized while the phone rang), then listens, transcribes, answers and
  saves every utterance to `call_turns` (the UI polls `GET /calls/{id}` for a live transcript). It records the
  outcome in `calls.outcome` (and `issues.responses` for issue calls), says goodbye and closes the socket,
  which hangs up the call.
* The worker does **not** run the API's background jobs or the chain relayer: the hosted API owns those.
* **In-app (web) calls** use the same agent: the merchant's browser connects to `wss://agent.jacell.tech/web`
  (Cloudflare tunnel → `localhost:9100/web`), see "Web calls" below. The dialler never touches `channel='web'` rows.
* **Reminder calls** (`CALL_SCHEDULER=true`): pool closing in 2 h / delivery today / repayment tomorrow, rung in
  the app if it's open, otherwise queued as a phone call. See "Reminder calls" below.

## Start order (venue)

1. **Gateway server** (once; leave it running):
   `cd calling/openline/server && node --disable-warning=ExperimentalWarning --env-file=.env dist/index.js`
   (port 8787; `.env` holds `HTTP_GATEWAY_API_KEY` and `PUBLIC_URL`). Check: `curl http://127.0.0.1:8787/health`.
2. **Tunnel** so the phone can reach the gateway (the phone connects out to `wss://<public url>/v1/device-channel`):
   `cloudflared tunnel --url http://localhost:8787` or `tailscale funnel --bg 8787`. Save the address as the
   gateway's public address and pair the phone (QR code in the console). The agent needs no tunnel: the gateway
   reaches it on `ws://127.0.0.1:9100/agent` on the same laptop.
3. **Phone**: OpenLine app open, "Connected", Call audio **Ready** (see below).
4. **Call worker**: `cd backend && .venv\Scripts\python -m app.calling` (`-v` for debug logs;
   `--no-worker` = agent only). Watch for `dialing call …`, `call … answered`, `turn latency: …`, `call … -> completed`.
   It refuses to start if the call tables are missing (create them with `python -m app.scripts.init_db`).

Install once: `backend\.venv\Scripts\pip install -r backend/requirements-calling.txt` (edge-tts, miniaudio,
webrtcvad-wheels, websockets).

## Environment (backend/.env)

| Variable | Meaning |
|---|---|
| `DATABASE_URL` | Same Supabase database as the hosted API (the worker writes status/transcripts there) |
| `OPENLINE_URL`, `OPENLINE_API_KEY` | Gateway REST API + key (= `HTTP_GATEWAY_API_KEY` in the gateway's `.env`) |
| `OPENLINE_DEVICE_ID` | Phone to use; empty = first connected. Set to `sim_android_01` for mock tests |
| `CALL_AGENT_HOST/PORT/WS_URL` | Agent WebSocket (default `127.0.0.1:9100`, `ws://127.0.0.1:9100/agent`) |
| `GROQ_API_KEY`, `GROQ_MODEL_AGENT`, `CALL_STT_MODEL` | Whisper STT + main LLM (gpt-oss-120b, reasoning low) |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODELS` | Fallback LLMs, tried in order if Groq fails or is slow |
| `CALL_TTS_VOICE`, `CALL_TTS_VOICE_EN` | edge-tts voices (hi-IN-SwaraNeural / en-IN-NeerjaNeural) |
| `CALL_MAX_ATTEMPTS`, `CALL_RETRY_MINUTES`, `CALL_MAX_SECONDS` | 2 attempts, 2 min apart, 5 min max per call |
| `CALL_CONFIRM_LIMIT_PAISE` | A spoken "haan" confirms a prepared order on the call only up to this (₹10,000) |
| `CALL_QUEUE_TTL_MINUTES` | Queued longer than this → marked failed, never dialed (stale rows) |
| `CALL_REQUIRE_AUDIO` | Don't dial while the phone says call audio isn't running (callee would hear silence) |
| `CALL_CLOCK_SYNC_URL` | Hosted API URL; the worker copies its **demo clock** (`/demo/state`) every 15 s. **Set it at the venue** so order cards and pool deadlines match the website |
| `WEB_CALL_SECRET` | Signs web-call tokens. **Same value on the hosted API (Render) and here** |
| `WEB_CALL_WS_URL` | What browsers connect to (API side): `wss://agent.jacell.tech/web` |
| `WEB_CALL_RING_SECONDS`, `WEB_CALL_TOKEN_MINUTES` | Unanswered in-app call → no_answer after 30 s; token lifetime 10 min |
| `CALL_SCHEDULER`, `CALL_SCHEDULER_INTERVAL_SECONDS`, `CALL_SCHEDULER_MAX_PER_TICK` | Reminder calls on/off (default off), every 60 s, ≤ 5 per tick |

## Web calls (browser ⇄ the same agent)

No WebRTC (venue NAT): one WebSocket carrying the gateway's raw format, so `CallSession` runs unchanged
(`app/calling/web.py` is a small subclass).

```
merchant app ──POST /m/web-call or /calls/{id}/web-accept──► API: call row (channel web) + ws_url + token
     │ getUserMedia (echoCancellation, noiseSuppression) → AudioWorklet → 16 kHz Int16, 20 ms frames
     └──wss://agent.jacell.tech/web──► tunnel ──► worker :9100/web ── token check ── CallSession
                                         ◄── PCM16 16 kHz (scheduled AudioBuffers, gapless) / clear / stop
```

* `/web` refuses (with `{"type":"error"}`) a bad or expired token, a phone call's id, or a call that is already
  live/ended; `/agent` (phone path) refuses web calls' ids.
* The web session marks its own call `completed` at the end (no gateway/worker monitor for it) and watches the row
  for ops' "End call". The worker's web loop (every 2 s, separate from the dialler) expires unanswered calls
  (30 s → `no_answer`, `context.phone_fallback` if the shop allows phone calls) and synthesizes each new call's
  opening while it rings, so the greeting plays the moment the browser joins.
* Frontend: `frontend/src/lib/webcall/` (audio client + store), `components/webcall/` (full-screen incoming and
  in-call screens; `GET /m/incoming-call` polled every 3 s anywhere in `/m/*`), "ऐप में बात करें" next to
  "मुझे कॉल करें"; ops: "In-app" badge, "Call in app", "Call by phone instead" after an unanswered web call.
  With `?mocks=1` the mock API plays a scripted conversation as captions (no audio).
* Test without a browser: `python -m app.calling.fake_caller --create --web --purpose assist --serve --port 9111`.

Measured on this laptop (Edge, fake mic, own worker on SQLite, real Groq + edge-tts): tap → first agent audio
1.0–2.2 s (0.5 s when the opening was pre-synthesized while the app rang); end of speech → first reply audio
3.2–3.5 s (STT 0.43–0.74 s, Groq 1.1–1.2 s, edge-tts ~1.6 s); captions appear within ~1 s (1 s polling).

## Reminder calls (`CALL_SCHEDULER=true`, worker only)

Every 60 s, only inside `CALL_HOURS_START`–`CALL_HOURS_END` (India time), only shops with a phone + consent:

| kind | who | dedupe ref |
|---|---|---|
| `pool_closing` | open pool, deadline within 2 h (demo clock), not full → invited shops that haven't joined | pool id |
| `delivery` | funded pool due for delivery today → members still waiting | pool id |
| `repayment` | active Pool Credit loan, the day before the first and the last daily instalment | `<loan id>:<date>` |

`call_reminders` has a unique `(kind, ref, merchant_id)`: the reminder row is inserted in the same transaction as
the call, so a shop is never reminded twice. App seen in the last 2 min (`merchant_presence`) → web call; otherwise
a phone call is queued. A nudge is always left too. A shop already on a call is retried next tick. Pool deadlines
follow the demo clock, so set `CALL_CLOCK_SYNC_URL` at the venue. **Turning it on against the real database
places real phone calls.**

## How a turn works (and why it's fast enough)

* **Endpointing**: webrtcvad on 20 ms frames. Speech starts after 240 ms of voice; an utterance ends after
  700 ms of silence (min 250 ms of speech, max 15 s).
* **Barge-in**: caller speech (≥ 240 ms) while the agent talks → `{"type":"clear"}` + stop. The first full
  sentence of the opening (hello + "I'm an AI assistant") is protected, and a bare "hello?/haan ji" said over
  the opening is ignored, so the purpose of the call is always heard.
* **STT**: Groq Whisper turbo, hedged (a second request after 1.5 s if the first is slow), hallucination filter
  ("Thank you.", subtitle credits, a lone "धन्यवाद" on noise, …).
* **Brain** (`brain.py`), 6 s budget: Groq → each OpenRouter model → **rules**. The rules finish every purpose
  without any network (issue call: wait / refund / callback keywords in Hindi and Hinglish, ask again once,
  then goodbye). Recording the outcome of an issue/delivery/test call ends the call straight away with a canned
  goodbye that was synthesized at call start. If a provider fails after it already prepared or confirmed an
  order, the reply is built from what happened (never redone).
* **TTS**: edge-tts per sentence (first long sentence split at a comma), max 3 in parallel, cached; known lines
  (opening, goodbyes, "क्या आप लाइन पर हैं?") are pre-synthesized. TTS fails twice → that sentence is skipped and logged.
* **Silence**: 10 s quiet → "क्या आप लाइन पर हैं?"; 8 s more → goodbye and hang up.
* Connections to Groq/OpenRouter are kept open (90 s keep-alive) and re-warmed every 20 s and while ringing.

Measured on this laptop (fake caller, real Groq + edge-tts): STT 0.45–0.85 s warm, Groq turn 0.5–1.5 s,
edge-tts 1.3–2.7 s for a new sentence (0 s for canned lines). End of speech → first agent audio:
≈ 2.0 s when the reply is a canned goodbye (issue call: STT 0.66 s + Groq 0.70 s + 0.7 s end-of-speech wait),
4–6 s for a freshly generated sentence (edge-tts is the slow part).

## Testing without a phone

```powershell
cd backend
# throwaway SQLite DB (never test against Supabase)
$env:DATABASE_URL="sqlite+aiosqlite:///C:/temp/calltest.db"; $env:SUPABASE_URL=""; $env:CHAIN_MODE="off"
.venv\Scripts\python -m app.scripts.init_db; .venv\Scripts\python -m app.scripts.seed
# 1) the whole conversation: fake caller plays the gateway (real STT/LLM/TTS), agent served in-process
.venv\Scripts\python -m app.calling.fake_caller --create --serve --port 9111 --say "मैं इंतज़ार करूँगा।" --out call.wav
.venv\Scripts\python -m app.calling.fake_caller --create --purpose pool_closing --serve --port 9111
#    --hello says "hello?" over the opening, --barge talks over the agent; call.wav: left = caller, right = agent
# 2) call control through the real gateway with the mock phone (no audio: it ends "answered, but audio didn't connect")
$env:HTTP_GATEWAY_API_KEY="<key>"; node ..\calling\openline\simulator\mock-device.mjs     # in calling/openline
$env:OPENLINE_DEVICE_ID="sim_android_01"; .venv\Scripts\python -m app.calling
# 3) unit tests (no network)
$env:GROQ_API_KEY=""; $env:OPENROUTER_API_KEY=""; .venv\Scripts\python -m pytest -q tests/test_calling.py
```

## Troubleshooting

| Symptom | Check |
|---|---|
| UI: "Call worker is not running" | `python -m app.calling` running? It heartbeats every 5 s; stale after 30 s |
| Call stays `queued`, error "Phone line offline" | Phone not connected to the gateway (`GET /v1/devices`), or `OPENLINE_DEVICE_ID` names another phone |
| "Phone gateway not running" | Gateway server down / wrong `OPENLINE_URL` / wrong `OPENLINE_API_KEY` (401) |
| "Phone call audio not ready" | App's Call audio step isn't Ready: open the app on Wi-Fi (see phone setup) |
| Answered, then "call audio didn't connect" | The gateway never streamed audio: phone audio helper, or the gateway can't reach `CALL_AGENT_WS_URL` (`GET /v1/calls/{id}/stream` shows the error) |
| Agent silent at the start | edge-tts slow/blocked: logs show `TTS attempt … failed`; check internet |
| Agent answers with simple fixed sentences | LLMs failed (Groq rate limit: 8k tokens/min on the free tier) → rules. Logs: `LLM groq failed` |
| `event loop was blocked` warnings | Something heavy ran on the loop; audio stalls while it lasts |
| Worker restarted mid-call | On start it hangs up leftover live calls and marks them failed ("Call worker restarted"); any call active > `CALL_MAX_SECONDS`+60 s is treated the same |

## Phone setup (from openline `guides/phone.md`)

Android 11+, a SIM that can call, the OpenLine app (it becomes the default phone app; use a spare phone).

1. **Default phone app** — lets the app place, answer and end calls.
2. **Connect to your gateway** — scan the QR code from the console's Connection page; the app connects to
   `wss://<public address>/v1/device-channel`. If the public address changes, pair again.
3. **Call audio** — one-time pairing with Android's Wireless debugging (Set up → turn on Wireless debugging →
   Pair device with pairing code → type the 6-digit code into the app's notification). No root, no PC.
4. **Stay online in the background** — allow ignoring battery optimisation (Vivo: Battery → Background power
   consumption → Allow).

Wireless debugging only runs on **Wi-Fi**: the first start of the call-audio helper needs any Wi-Fi network
(another phone's hotspot works, the phone's own hotspot doesn't). After that, calls and call audio work on
mobile data until the phone reboots; after a reboot, join Wi-Fi once more. During calls the phone stays silent
("audio processing" mode): the callee hears the agent, the agent hears the callee. Call audio is tested on a
Vivo V40 (Android 16); other makers may need tweaks (openline `self-hosting/troubleshooting.md`).
