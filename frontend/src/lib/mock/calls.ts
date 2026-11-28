/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock of the AI phone-calling endpoints (docs/API_CONTRACT.md → "Phone calls").
// One simulated phone line: calls run one after another, and each call's status + transcript are
// derived from the real wall clock, so polling GET /calls/{id} plays the whole conversation.

import type { Call, CallPurpose, CallStatus, CallTurn, Lang } from "../types";

export interface ContactRec {
  phone: string;
  consent_at: number | null;
  lang: Lang;
  updated: number;
}
interface ScriptTurn {
  role: "agent" | "caller";
  text: string;
  at_ms: number;
}
export interface CallRec {
  id: string;
  merchant_id: string | null;
  to: string;
  purpose: CallPurpose;
  lang: Lang;
  context: Record<string, unknown>;
  issue_id: string | null;
  requested_by: Call["requested_by"];
  created_real: number;
  start_real: number;
  ring_ms: number;
  answer: boolean;
  script: ScriptTurn[];
  end_ms: number;
  outcome: Call["outcome"];
  cancel_real: number | null;
  /** in-app (web) call: rings the merchant's app; answered when they accept */
  channel?: "pstn" | "web";
  accepted_real?: number | null;
  declined_real?: number | null;
}
export interface IssueRec {
  id: string;
  pool_id: string;
  distributor_id: string;
  kind: string;
  note: string;
  eta: string | null;
  context: Record<string, unknown>;
  created_real: number;
}
export interface CallsState {
  contacts?: Record<string, ContactRec>;
  calls?: CallRec[];
  issues?: IssueRec[];
}

export class CallError extends Error {
  constructor(public status: number, public detail: string) {
    super(detail);
  }
}

const ACTIVE: CallStatus[] = ["queued", "dialing", "ringing", "in_call"];
const PURPOSES: CallPurpose[] = ["issue", "pool_closing", "delivery", "repayment", "assist", "test"];
const QUEUE_MS = 1000;
const DIAL_MS = 1200;
const RING_MS = 3000;
const NO_ANSWER_MS = 9000;
const WEB_RING_MS = 30000;
const WEB_CONNECT_MS = 700;

export const ISSUE_KINDS: Record<string, [string, string]> = {
  delayed: ["डिलीवरी में देरी", "delivery is delayed"],
  short_stock: ["माल कम है", "the distributor is short on stock"],
  cannot_deliver: ["डिलीवरी नहीं हो पाएगी", "the distributor can't deliver"],
  other: ["एक समस्या है", "there is a problem"],
};

const iso = (ms: number) => new Date(ms).toISOString();
let seq = 0;
const newId = () => {
  const h = (n: number, l: number) => Math.floor(n).toString(16).padStart(l, "0").slice(-l);
  return `ca11${h(Math.random() * 0xffff, 4)}-${h(Date.now() % 0xffff, 4)}-4000-8000-${h(++seq, 4)}${h(Math.random() * 0xffffffff, 8)}`;
};

export function normalizePhone(raw: string): string {
  const s = String(raw ?? "").replace(/[^\d+]/g, "");
  let num: string;
  if (s.startsWith("+")) num = "+" + s.replace(/\D/g, "");
  else {
    const d = s.replace(/\D/g, "").replace(/^0+/, "");
    num = d.length === 10 ? "+91" + d : "+" + d;
  }
  if (!/^\+\d{10,15}$/.test(num) || (num.startsWith("+91") && num.length !== 13))
    throw new CallError(422, "Enter a valid phone number, e.g. +91 98765 43210");
  return num;
}
export const mask = (n: string) => (n.length > 8 ? n.slice(0, -6) + "••••" + n.slice(-2) : n);

/* ---------------------------------------------------------------- timeline */

function timeline(c: CallRec) {
  const web = c.channel === "web";
  const dial = c.start_real;
  const ring = web ? dial : dial + DIAL_MS;
  let answered: number | null = web ? (c.accepted_real != null ? c.accepted_real + WEB_CONNECT_MS : null) : c.answer ? ring + c.ring_ms : null;
  let end = answered != null ? answered + c.end_ms : web ? c.declined_real ?? ring + WEB_RING_MS : ring + NO_ANSWER_MS;
  let cancelled = false;
  let hungUp = false;
  if (c.cancel_real != null && c.cancel_real < end) {
    if (c.cancel_real < dial) {
      cancelled = true;
      end = c.cancel_real;
      answered = null;
    } else if (answered == null || c.cancel_real < answered) {
      cancelled = true;
      end = c.cancel_real + 600;
      answered = null;
    } else {
      hungUp = true;
      end = c.cancel_real + 700;
    }
  }
  return { dial, ring, answered, end, cancelled, hungUp };
}

function statusAt(c: CallRec, now: number): CallStatus {
  const t = timeline(c);
  if (t.cancelled) {
    if (c.cancel_real != null && now >= c.cancel_real && (now >= t.end || c.cancel_real < t.dial)) return "cancelled";
  }
  if (now < t.dial) return "queued";
  if (now < t.ring) return "dialing";
  if (c.channel === "web" && t.answered != null && now < t.answered) return "dialing"; // accepted, connecting
  if (t.answered == null) return now < t.end ? "ringing" : t.cancelled ? "cancelled" : "no_answer";
  if (now < t.answered) return "ringing";
  if (now < t.end) return "in_call";
  return "completed";
}

function busyUntil(s: CallsState, now: number) {
  return (s.calls ?? []).reduce((m, c) => (c.channel === "web" ? m : Math.max(m, timeline(c).end)), now);
}

/* ---------------------------------------------------------------- scripts */

interface Who {
  first: string;
  lang: Lang;
}

function hello(w: Who) {
  return w.lang === "en"
    ? `Hello ${w.first ? w.first + " ji" : "there"}, this is Mohalla Saathi, the AI assistant from Paytm Mohalla.`
    : `नमस्ते ${w.first ? w.first + " जी" : "जी"}, मैं मोहल्ला साथी बोल रही हूँ, पेटीएम मोहल्ला की AI सहायक।`;
}

function timed(lines: [ScriptTurn["role"], string][]): { script: ScriptTurn[]; end_ms: number } {
  let at = 700;
  const script = lines.map(([role, text], i) => {
    if (i > 0) {
      const prev = lines[i - 1][1];
      at += Math.round(1700 + Math.min(1300, prev.length * 9));
    }
    return { role, text, at_ms: at };
  });
  const last = lines[lines.length - 1]?.[1] ?? "";
  return { script, end_ms: at + 1500 + Math.min(1200, last.length * 6) };
}

type Variant = "wait" | "refund" | "no_answer";

function buildScript(purpose: CallPurpose, w: Who, ctx: Record<string, any>, variant: Variant = "wait", extra: { cola?: { committed: number; target: number } } = {}) {
  const en = w.lang === "en";
  const sku = String((en ? ctx.sku : ctx.sku_hi || ctx.sku) ?? "");
  const eta = ctx.eta ? String(ctx.eta) : null;
  const name = w.first ? (en ? `${w.first} ji` : `${w.first} जी`) : en ? "sir" : "जी";
  let lines: [ScriptTurn["role"], string][] = [];
  let outcome: Call["outcome"] = {};

  if (purpose === "issue") {
    const k = ISSUE_KINDS[ctx.issue_kind] ?? ISSUE_KINDS.other;
    const dist = String(ctx.distributor || (en ? "The distributor" : "Distributor"));
    const open = en
      ? `${hello(w)} I'm calling about your ${sku} order: ${k[1]}${eta ? `, new time is ${eta}` : ""}. Would you like to wait, or take a refund?`
      : `${hello(w)} आपके ${sku} ऑर्डर में ${k[0]}${eta ? `, नया समय ${eta} है` : ""}। क्या आप इंतज़ार करेंगे, या पैसे वापस चाहिए?`;
    if (variant === "refund") {
      lines = en
        ? [
            ["agent", open],
            ["caller", "No, this is New Year stock — late is no use to me. Please refund the money."],
            ["agent", `Understood. Your ${ctx.cases ?? ""} cases' money goes straight back from escrow to your Paytm wallet. Shall I start the refund?`],
            ["caller", "Yes, please."],
            ["agent", "Done — the refund is requested. You'll see it in your wallet within 24 hours. Thank you!"],
          ]
        : [
            ["agent", open],
            ["caller", "नहीं, New Year का माल है — देर से मेरा काम नहीं चलेगा। पैसे वापस कर दीजिए।"],
            ["agent", `समझ गई। आपके ${ctx.cases ?? ""} case का पैसा escrow से सीधे आपके Paytm wallet में वापस आ जाएगा। क्या मैं refund शुरू कर दूँ?`],
            ["caller", "हाँ, कर दीजिए।"],
            ["agent", "ठीक है, refund की request दर्ज हो गई। 24 घंटे में पैसा wallet में दिखेगा। धन्यवाद!"],
          ];
      outcome = { choice: "refund", summary: "Wants a refund — the stock is time-sensitive (New Year week).", note: "Refund requested from escrow", actions: ["Refund requested from escrow", "Distributor notified"] };
    } else {
      lines = en
        ? [
            ["agent", open],
            ["caller", "Okay… when will it definitely arrive?"],
            ["agent", `${dist} says delivery will reach you by ${eta ?? "the new slot"}. Your money is safe in escrow — if it isn't delivered, you get all of it back.`],
            ["caller", "Fine, I'll wait."],
            ["agent", `Thank you, ${name}. I've noted that you'll wait. I'll tell you on the Soundbox as soon as the truck leaves. Goodbye!`],
          ]
        : [
            ["agent", open],
            ["caller", "अच्छा… माल पक्का कब तक आ जाएगा?"],
            ["agent", `${dist} ने बताया है कि ${eta ?? "नए समय"} तक delivery हो जाएगी। आपका पैसा escrow में सुरक्षित है — delivery न हुई तो पूरा वापस मिलेगा।`],
            ["caller", "ठीक है, मैं इंतज़ार करूँगा।"],
            ["agent", `धन्यवाद ${name}। मैंने नोट कर लिया कि आप इंतज़ार करेंगे। माल निकलते ही Soundbox पर बता दूँगी। नमस्ते!`],
          ];
      outcome = {
        choice: "wait",
        summary: `Will wait for the delayed delivery${eta ? ` (new time: ${eta})` : ""}.`,
        note: "Asked for a firm delivery time",
        actions: ["Response logged on the issue", "Soundbox nudge when the truck leaves"],
      };
    }
  } else if (purpose === "assist") {
    const c = extra.cola;
    const left = c ? Math.max(0, c.target - c.committed) : 0;
    lines = en
      ? [
          ["agent", `${hello(w)} You asked for a call — how can I help?`],
          ["caller", "How is the Cola pool doing?"],
          ["agent", c ? `The Cola 2L pool has ${c.committed} of ${c.target} cases. It needs ${left} more for the 6% scheme. 6 cases would suit you — shall I add them?` : "All your pools are on track, and you've saved ₹900 with Mohalla so far."],
          ["caller", "Not now, I'll tell you in the evening."],
          ["agent", `Sure, ${name}. I'll remind you at 6 pm. Thank you, goodbye!`],
        ]
      : [
          ["agent", `${hello(w)} आपने कॉल के लिए कहा था — बताइए, मैं क्या मदद करूँ?`],
          ["caller", "Cola वाले pool का क्या हाल है?"],
          ["agent", c ? `Cola 2L pool में ${c.target} में से ${c.committed} case जुड़ चुके हैं। 6% scheme के लिए ${left} case और चाहिए। आपके लिए 6 case सही रहेंगे — जोड़ दूँ?` : "आपके सारे pools ठीक चल रहे हैं, और Mohalla से अब तक ₹900 की बचत हुई है।"],
          ["caller", "अभी नहीं, शाम को बताता हूँ।"],
          ["agent", `ठीक है ${name}, मैं शाम 6 बजे फिर याद दिला दूँगी। धन्यवाद, नमस्ते!`],
        ];
    outcome = { choice: "callback", summary: "Asked about the Cola 2L pool — will decide in the evening. Reminder set for 6 pm.", actions: ["Reminder at 6 pm"] };
  } else if (purpose === "pool_closing") {
    lines = en
      ? [
          ["agent", `${hello(w)} The ${sku || "nearby"} pool near you closes soon. Would you like to join?`],
          ["caller", "How many cases would I need?"],
          ["agent", "From your recent sales, 4 cases would suit you. Shall I send a confirmation to your app? Money moves only when you tap yes there."],
          ["caller", "Yes, send it."],
          ["agent", "Sent. Please open the app and confirm once. Thank you!"],
        ]
      : [
          ["agent", `${hello(w)} आपके पास का ${sku || ""} पूल जल्दी बंद होने वाला है। क्या आप जुड़ना चाहेंगे?`],
          ["caller", "कितने case चाहिए?"],
          ["agent", "आपकी पिछली बिक्री के हिसाब से 4 case सही रहेंगे। App में confirmation भेज दूँ? पैसे तभी कटेंगे जब आप वहाँ हाँ करेंगे।"],
          ["caller", "हाँ, भेज दो।"],
          ["agent", "भेज दिया। App खोलकर एक बार पक्का कर दीजिए। धन्यवाद!"],
        ];
    outcome = { choice: "joined", summary: "Interested in 4 cases — confirmation card sent to the app (money moves only after they confirm).", actions: ["Confirmation card sent"] };
  } else if (purpose === "delivery") {
    lines = en
      ? [
          ["agent", `${hello(w)} Your ${sku || ""} delivery is coming today. Will the shop be open?`],
          ["caller", "Yes, open till 7 pm."],
          ["agent", "Great, I'll let the distributor know. When it arrives, scan the QR to confirm the delivery. Thank you!"],
        ]
      : [
          ["agent", `${hello(w)} आपकी ${sku || ""} डिलीवरी आज आ रही है। क्या दुकान खुली रहेगी?`],
          ["caller", "हाँ, शाम 7 बजे तक खुली है।"],
          ["agent", "बढ़िया, मैं distributor को बता देती हूँ। माल आने पर QR स्कैन करके delivery पक्की कर दीजिए। धन्यवाद!"],
        ];
    outcome = { choice: "ok", summary: "Shop open until 7 pm — distributor informed.", actions: ["Distributor notified"] };
  } else if (purpose === "repayment") {
    lines = en
      ? [
          ["agent", `${hello(w)} A reminder about your Pool Credit instalment. Do you have any questions?`],
          ["caller", "How much is left?"],
          ["agent", "₹3,240 is left. 10% of your daily settlements clears it in about 9 days — nothing extra to do."],
          ["caller", "Okay, thanks."],
          ["agent", "Thank you, goodbye!"],
        ]
      : [
          ["agent", `${hello(w)} आपकी पूल क्रेडिट की किस्त के बारे में याद दिलाना था। कोई सवाल है?`],
          ["caller", "कितना बाकी है?"],
          ["agent", "₹3,240 बाकी है — रोज़ की कमाई से 10% कटकर करीब 9 दिन में पूरा हो जाएगा। आपको अलग से कुछ नहीं करना।"],
          ["caller", "ठीक है, धन्यवाद।"],
          ["agent", "धन्यवाद, नमस्ते!"],
        ];
    outcome = { choice: "ok", summary: "Reminded about the Pool Credit balance (₹3,240, ~9 days left). No concerns.", actions: [] };
  } else {
    lines = en
      ? [
          ["agent", `${hello(w)} This is a test call to check that calling works. Please say something.`],
          ["caller", "Yes, I can hear you clearly."],
          ["agent", "Great — audio is clear both ways. Test complete, thank you!"],
        ]
      : [
          ["agent", `${hello(w)} यह एक टेस्ट कॉल है, यह जाँचने के लिए कि कॉलिंग काम कर रही है। कृपया कुछ बोलिए।`],
          ["caller", "हाँ, आवाज़ साफ़ आ रही है।"],
          ["agent", "बढ़िया! आवाज़ दोनों तरफ़ साफ़ है। टेस्ट पूरा हुआ — धन्यवाद।"],
        ];
    outcome = { choice: "ok", summary: "Test call — audio clear both ways.", actions: [] };
  }
  return { ...timed(lines), outcome, answer: variant !== "no_answer" };
}

/* ---------------------------------------------------------------- seed */

interface MerchantLite {
  id: string;
  name: string;
  owner_name: string;
  lang: Lang;
}

/** Contacts for a handful of seeded shops (some without consent), plus a few historic calls. */
export function ensureCalls(s: CallsState, merchants: MerchantLite[], demoMerchantId: string): boolean {
  if (s.calls && s.contacts && s.issues) return false;
  const now = Date.now();
  const others = merchants.filter((m) => m.id !== demoMerchantId);
  const contacts: Record<string, ContactRec> = {};
  // Cola pool members are others[0..10]: three have consent, one saved a number but said no to calls.
  const withConsent = [0, 2, 5, 13, 16, 21];
  withConsent.forEach((i, k) => {
    const m = others[i];
    // Hindi by default (the demo is Hindi-first); one English-speaking shop for contrast.
    if (m) contacts[m.id] = { phone: `+9198${(20000000 + i * 1234567 + k * 7).toString().slice(0, 8)}`, consent_at: now - (3 + k) * 86400000, lang: i === 5 ? "en" : "hi", updated: now - (3 + k) * 86400000 };
  });
  const noConsent = others[7];
  if (noConsent) contacts[noConsent.id] = { phone: "+919833012345", consent_at: null, lang: noConsent.lang, updated: now - 5 * 86400000 };
  s.contacts = contacts;
  s.issues = [];
  const hist = (m: MerchantLite | undefined, purpose: CallPurpose, hoursAgo: number, answer = true, ctx: Record<string, unknown> = {}): CallRec | null => {
    if (!m || !contacts[m.id]) return null;
    const w = { first: m.owner_name.split(" ")[0], lang: contacts[m.id].lang };
    const sc = buildScript(purpose, w, ctx, answer ? "wait" : "no_answer");
    const created = now - hoursAgo * 3600000;
    return {
      id: newId(), merchant_id: m.id, to: contacts[m.id].phone, purpose, lang: w.lang, context: ctx, issue_id: null, requested_by: "ops",
      created_real: created, start_real: created + 800, ring_ms: 4200, answer: sc.answer, script: sc.script, end_ms: sc.end_ms, outcome: sc.answer ? sc.outcome : {}, cancel_real: null,
    };
  };
  s.calls = [
    hist(others[13], "delivery", 26, true, { sku: "Basmati Rice 5kg", sku_hi: "बासमती चावल 5kg" }),
    hist(others[16], "test", 5),
    hist(others[2], "pool_closing", 2.5, false, { sku: "Masala Chips 50g" }),
  ].filter(Boolean) as CallRec[];
  return true;
}

/* ---------------------------------------------------------------- views */

function callView(s: CallsState, c: CallRec, merchants: MerchantLite[], withTurns: boolean): Call {
  const now = Date.now();
  const t = timeline(c);
  const status = statusAt(c, now);
  const m = c.merchant_id ? merchants.find((x) => x.id === c.merchant_id) : null;
  const answeredAt = t.answered != null && now >= t.answered ? t.answered : null;
  const ended = ["completed", "no_answer", "cancelled", "failed"].includes(status);
  const out: Call = {
    id: c.id, purpose: c.purpose, status, channel: c.channel ?? "pstn", to_masked: c.channel === "web" ? "web" : mask(c.to), lang: c.lang,
    merchant: m ? { id: m.id, name: m.name, owner_name: m.owner_name } : null,
    context: webContext(s, c, status), outcome: status === "completed" ? (t.hungUp ? { summary: "Ended early by Paytm Ops" } : c.outcome) : {},
    error: c.channel === "web" && status === "no_answer" ? (c.declined_real != null ? "Call declined" : "Not answered in the app") : null,
    attempts: status === "queued" ? 0 : 1, issue_id: c.issue_id, requested_by: c.requested_by,
    created_at: iso(c.created_real), answered_at: answeredAt != null ? iso(answeredAt) : null,
    ended_at: ended ? iso(t.end) : null,
    duration_seconds: ended && answeredAt != null ? Math.round((t.end - answeredAt) / 1000) : null,
  };
  if (withTurns) {
    const turns: CallTurn[] = [];
    if (t.answered != null) {
      const cutoff = Math.min(now, t.hungUp ? c.cancel_real! : Infinity);
      for (const st of c.script) {
        const at = t.answered + st.at_ms;
        if (at <= cutoff) turns.push({ role: st.role, text: st.text, at: iso(at) });
      }
      if (t.hungUp && now >= t.end) turns.push({ role: "system", text: "Paytm Ops ended the call", at: iso(t.end) });
    }
    out.turns = turns;
  }
  return out;
}

function webContext(s: CallsState, c: CallRec, status: CallStatus) {
  if (c.channel !== "web" || status !== "no_answer" || c.declined_real != null || !c.merchant_id) return c.context;
  const ct = s.contacts?.[c.merchant_id];
  return ct && ct.consent_at != null ? { ...c.context, phone_fallback: true } : c.context;
}

/** An in-app call: the merchant started it (accepted at once) or it rings their app (ops / system). */
function webCall(s: CallsState, o: { purpose: CallPurpose; requested_by: Call["requested_by"]; merchant: MerchantLite; context?: Record<string, unknown>; lang?: Lang; extra?: { cola?: { committed: number; target: number } } }): CallRec {
  if (!PURPOSES.includes(o.purpose)) throw new CallError(422, `purpose must be one of ${PURPOSES.join(", ")}`);
  const now = Date.now();
  const live = liveWeb(s, o.merchant.id, now);
  if (live) {
    if (o.requested_by === "merchant" && statusAt(live, now) === "ringing") live.accepted_real = now;
    return live;
  }
  const lang = o.lang ?? s.contacts?.[o.merchant.id]?.lang ?? o.merchant.lang ?? "hi";
  const sc = buildScript(o.purpose, { first: o.merchant.owner_name.split(" ")[0], lang }, o.context ?? {}, "wait", o.extra);
  const rec: CallRec = {
    id: newId(), merchant_id: o.merchant.id, to: "web", purpose: o.purpose, lang, context: o.context ?? {}, issue_id: null,
    requested_by: o.requested_by, created_real: now, start_real: now, ring_ms: 0, answer: true, script: sc.script, end_ms: sc.end_ms,
    outcome: sc.outcome, cancel_real: null, channel: "web", accepted_real: o.requested_by === "merchant" ? now : null, declined_real: null,
  };
  (s.calls ??= []).push(rec);
  return rec;
}
function liveWeb(s: CallsState, merchantId: string, now: number) {
  return (s.calls ?? []).find((c) => c.channel === "web" && c.merchant_id === merchantId && ["ringing", "dialing", "in_call"].includes(statusAt(c, now)));
}

function issueView(s: CallsState, i: IssueRec, merchants: MerchantLite[]) {
  const responses: Record<string, { choice: string; note?: string; at: string }> = {};
  for (const c of s.calls ?? []) {
    if (c.issue_id !== i.id || !c.merchant_id) continue;
    const v = callView(s, c, merchants, false);
    if (v.status === "completed" && v.outcome.choice) responses[c.merchant_id] = { choice: v.outcome.choice, note: v.outcome.summary, at: v.ended_at! };
  }
  return {
    id: i.id, pool_id: i.pool_id, kind: i.kind, kind_label: (ISSUE_KINDS[i.kind] ?? ISSUE_KINDS.other)[1], note: i.note, eta: i.eta,
    context: i.context, responses, created_at: iso(i.created_real), resolved_at: null,
  };
}

/* ---------------------------------------------------------------- queueing */

function queue(
  s: CallsState,
  o: { purpose: CallPurpose; requested_by: Call["requested_by"]; merchant: MerchantLite | null; to_number?: string; lang?: Lang; context?: Record<string, unknown>; issue_id?: string | null; variant?: Variant; extra?: { cola?: { committed: number; target: number } } },
  merchants: MerchantLite[],
): CallRec {
  if (!PURPOSES.includes(o.purpose)) throw new CallError(422, `purpose must be one of ${PURPOSES.join(", ")}`);
  let number: string;
  let lang: Lang = o.lang ?? "hi";
  if (o.merchant) {
    const ct = s.contacts?.[o.merchant.id];
    if (!ct) throw new CallError(409, `${o.merchant.name} hasn't added a phone number yet`);
    if (ct.consent_at == null && o.requested_by !== "merchant") throw new CallError(409, `${o.merchant.name} hasn't agreed to receive calls`);
    number = ct.phone;
    lang = o.lang ?? ct.lang;
  } else if (o.to_number) {
    number = normalizePhone(o.to_number);
  } else throw new CallError(422, "Give a merchant or a number to call");
  const now = Date.now();
  const existing = (s.calls ?? []).find(
    (c) => c.to === number && c.purpose === o.purpose && (!o.issue_id || c.issue_id === o.issue_id) && ACTIVE.includes(statusAt(c, now)),
  );
  if (existing) return existing;
  const first = o.merchant ? o.merchant.owner_name.split(" ")[0] : "";
  const sc = buildScript(o.purpose, { first, lang }, o.context ?? {}, o.variant, o.extra);
  const rec: CallRec = {
    id: newId(), merchant_id: o.merchant?.id ?? null, to: number, purpose: o.purpose, lang, context: o.context ?? {}, issue_id: o.issue_id ?? null,
    requested_by: o.requested_by, created_real: now, start_real: Math.max(now + QUEUE_MS, busyUntil(s, now) + 1400),
    ring_ms: sc.answer ? RING_MS + Math.round(Math.random() * 600) : 0, answer: sc.answer, script: sc.script, end_ms: sc.end_ms, outcome: sc.outcome, cancel_real: null,
  };
  (s.calls ??= []).push(rec);
  void merchants;
  return rec;
}

/* ---------------------------------------------------------------- router */

export interface CallsEnv {
  s: CallsState;
  method: string;
  M: (m: string, pattern: string) => Record<string, string> | null;
  query: URLSearchParams;
  body: any;
  me: { role: string | null; merchant_id: string | null; distributor_id: string | null };
  merchants: MerchantLite[];
  demoMerchantId: string;
  /** pool lookup for issues: visible members, sku names, distributor */
  pool: (id: string) => { id: string; distributor_id: string; members: { merchant_id: string; cases: number }[]; sku: string; sku_hi: string; distributor: string; target_cases: number; committed_cases: number; status: string } | null;
  colaStatus: () => { committed: number; target: number } | undefined;
}

export const NOT_MINE = Symbol("not-mine");

export function routeCalls(env: CallsEnv): any {
  const { s, M, query, body, me, merchants } = env;
  ensureCalls(s, merchants, env.demoMerchantId);
  let a: Record<string, string> | null;
  const findM = (id: string | null | undefined) => (id ? merchants.find((m) => m.id === id) ?? null : null);
  const visible = (c: CallRec) => {
    if (me.role === "ops") return true;
    if (me.role === "merchant") return c.merchant_id === me.merchant_id;
    if (me.role === "distributor") return !!c.issue_id && (s.issues ?? []).some((i) => i.id === c.issue_id && i.distributor_id === me.distributor_id);
    return false;
  };
  const need = (...roles: string[]) => {
    if (!roles.includes(me.role ?? "")) throw new CallError(403, `This needs the ${roles.join(" or ")} role`);
  };
  const contactView = (c: ContactRec | undefined) =>
    c
      ? { phone: c.phone, phone_masked: mask(c.phone), consent: c.consent_at != null, consent_at: c.consent_at ? iso(c.consent_at) : null, lang: c.lang }
      : { phone: null, phone_masked: null, consent: false, consent_at: null, lang: "hi" as Lang };

  /* in-app (web) calls: no audio in mock mode, the scripted conversation plays as captions */
  const webSession = (c: CallRec) => ({ call: callView(s, c, merchants, false), ws_url: "mock://web", token: "mock" });
  if (M("POST", "/m/web-call")) {
    need("merchant");
    const m = findM(me.merchant_id);
    if (!m) throw new CallError(404, "Merchant not found");
    return webSession(webCall(s, { purpose: "assist", requested_by: "merchant", merchant: m, extra: { cola: env.colaStatus() } }));
  }
  if (M("GET", "/m/incoming-call")) {
    need("merchant");
    const now = Date.now();
    const c = (s.calls ?? []).find((x) => x.channel === "web" && x.merchant_id === me.merchant_id && statusAt(x, now) === "ringing");
    return { call: c ? callView(s, c, merchants, false) : null, ring_seconds: WEB_RING_MS / 1000 };
  }
  const accepting = M("POST", "/calls/:id/web-accept");
  if ((a = accepting ?? M("POST", "/calls/:id/web-decline"))) {
    need("merchant");
    const c = (s.calls ?? []).find((x) => x.id === a!.id && x.merchant_id === me.merchant_id);
    if (!c) throw new CallError(404, "Call not found");
    if (c.channel !== "web") throw new CallError(409, "This isn't an in-app call");
    const st = statusAt(c, Date.now());
    if (accepting) {
      if (st !== "ringing" && st !== "dialing") throw new CallError(409, "This call has already ended");
      if (st === "ringing") c.accepted_real = Date.now();
      return webSession(c);
    }
    if (st === "ringing") c.declined_real = Date.now();
    return callView(s, c, merchants, false);
  }
  if (M("POST", "/calls") && body?.channel === "web") {
    need("ops");
    const m = findM(body?.merchant_id);
    if (!m) throw new CallError(body?.merchant_id ? 404 : 422, body?.merchant_id ? "Merchant not found" : "An in-app call needs a merchant_id");
    return callView(s, webCall(s, { purpose: body?.purpose ?? "assist", requested_by: "ops", merchant: m, context: body?.context ?? {}, lang: body?.lang, extra: { cola: env.colaStatus() } }), merchants, false);
  }

  if (M("GET", "/m/contact")) {
    need("merchant");
    return contactView(s.contacts?.[me.merchant_id!]);
  }
  if (M("PUT", "/m/contact")) {
    need("merchant");
    const phone = normalizePhone(body?.phone);
    const prev = s.contacts?.[me.merchant_id!];
    const now = Date.now();
    const rec: ContactRec = {
      phone, lang: body?.lang === "en" || body?.lang === "hi" ? body.lang : prev?.lang ?? "hi",
      consent_at: body?.consent ? prev?.consent_at ?? now : null, updated: now,
    };
    (s.contacts ??= {})[me.merchant_id!] = rec;
    return contactView(rec);
  }
  if (M("POST", "/m/call-me")) {
    need("merchant");
    const m = findM(me.merchant_id);
    const rec = queue(s, { purpose: "assist", requested_by: "merchant", merchant: m, extra: { cola: env.colaStatus() } }, merchants);
    return callView(s, rec, merchants, false);
  }
  if (M("GET", "/calls")) {
    const st = query.get("status")?.split(",").filter(Boolean);
    const iid = query.get("issue_id");
    const limit = Math.min(100, Math.max(1, Number(query.get("limit") ?? 30)));
    return [...(s.calls ?? [])]
      .filter(visible)
      .filter((c) => !iid || c.issue_id === iid)
      .sort((x, y) => y.created_real - x.created_real || (x.start_real - y.start_real))
      .map((c) => callView(s, c, merchants, false))
      .filter((c) => !st?.length || st.includes(c.status))
      .slice(0, limit);
  }
  if (M("GET", "/calls/contacts")) {
    need("ops");
    return Object.entries(s.contacts ?? {})
      .sort((x, y) => y[1].updated - x[1].updated)
      .map(([mid, c]) => {
        const m = findM(mid)!;
        return { merchant: { id: m.id, name: m.name, owner_name: m.owner_name, area_name: "Marol, Andheri East" }, ...contactView(c), phone: null };
      });
  }
  if (M("GET", "/calls/gateway")) {
    const now = Date.now();
    const live = (s.calls ?? []).find((c) => ["dialing", "ringing", "in_call"].includes(statusAt(c, now)));
    return {
      online: true, phone_connected: true, audio_ready: true,
      device: { id: "android-7f3a", name: "Redmi Note 12 · OpenLine" },
      health: { battery: 78, signal: 3, carrier: "Jio", network: "4G" },
      reason: null, active_call_id: live?.id ?? null, updated_at: iso(now - 2000),
    };
  }
  if ((a = M("GET", "/calls/:id"))) {
    const c = (s.calls ?? []).find((x) => x.id === a!.id);
    if (!c || !visible(c)) throw new CallError(404, "Call not found");
    return callView(s, c, merchants, true);
  }
  if (M("POST", "/calls")) {
    need("ops");
    let m: MerchantLite | null = null;
    if (body?.merchant_id) {
      m = findM(body.merchant_id);
      if (!m) throw new CallError(404, "Merchant not found");
    } else if (body?.to_number && !body?.consent_confirmed) throw new CallError(422, "Confirm that the person agreed to receive this call");
    const rec = queue(
      s,
      { purpose: body?.purpose ?? "test", requested_by: "ops", merchant: m, to_number: body?.to_number, lang: body?.lang, context: body?.context ?? {}, extra: { cola: env.colaStatus() } },
      merchants,
    );
    return callView(s, rec, merchants, false);
  }
  if ((a = M("POST", "/calls/:id/cancel"))) {
    const c = (s.calls ?? []).find((x) => x.id === a!.id);
    if (!c || !visible(c) || me.role === "distributor") throw new CallError(404, "Call not found");
    const st = statusAt(c, Date.now());
    if (ACTIVE.includes(st) && c.cancel_real == null) c.cancel_real = Date.now();
    return callView(s, c, merchants, false);
  }
  if (M("POST", "/d/issues")) {
    need("distributor", "ops");
    const p = env.pool(String(body?.pool_id ?? ""));
    if (!p) throw new CallError(404, "Pool not found");
    if (me.role === "distributor" && p.distributor_id !== me.distributor_id) throw new CallError(403, "This isn't your pool");
    const kind = String(body?.kind ?? "delayed");
    if (!ISSUE_KINDS[kind]) throw new CallError(422, `kind must be one of ${Object.keys(ISSUE_KINDS).join(", ")}`);
    const ctx = { pool_id: p.id, sku: p.sku, sku_hi: p.sku_hi, distributor: p.distributor, target_cases: p.target_cases, committed_cases: p.committed_cases, status: p.status };
    const issue: IssueRec = {
      id: newId(), pool_id: p.id, distributor_id: p.distributor_id, kind, note: String(body?.note ?? "").trim().slice(0, 500),
      eta: String(body?.eta ?? "").trim().slice(0, 80) || null, context: ctx, created_real: Date.now(),
    };
    (s.issues ??= []).push(issue);
    const members = [...p.members].sort((x, y) => (x.merchant_id === env.demoMerchantId ? -1 : y.merchant_id === env.demoMerchantId ? 1 : 0));
    const placed: CallRec[] = [];
    const skipped: string[] = [];
    const variants: Variant[] = ["wait", "refund", "no_answer", "wait"];
    for (const mem of members) {
      const m = findM(mem.merchant_id);
      try {
        const variant: Variant = mem.merchant_id === env.demoMerchantId ? "wait" : variants[placed.length % variants.length];
        placed.push(
          queue(s, {
            purpose: "issue", requested_by: me.role === "ops" ? "ops" : "distributor", merchant: m, issue_id: issue.id, variant,
            context: { ...ctx, issue_kind: kind, note: issue.note, eta: issue.eta, cases: mem.cases },
          }, merchants),
        );
      } catch (e) {
        if (e instanceof CallError) skipped.push(`${m?.name ?? mem.merchant_id}: ${e.detail}`);
        else throw e;
      }
    }
    return { issue: issueView(s, issue, merchants), calls: placed.map((c) => callView(s, c, merchants, false)), skipped };
  }
  if (M("GET", "/d/issues")) {
    need("distributor", "ops");
    return [...(s.issues ?? [])]
      .filter((i) => me.role === "ops" || i.distributor_id === me.distributor_id)
      .sort((x, y) => y.created_real - x.created_real)
      .slice(0, 30)
      .map((i) => issueView(s, i, merchants));
  }
  return NOT_MINE;
}
