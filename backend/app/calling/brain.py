"""What the phone agent says and does.

respond(text) -> Reply. Provider chain inside one turn budget (CALL_TURN_BUDGET, ~6 s):
  Groq (settings.groq_model_agent) -> each OpenRouter model -> rule-based fallback (keywords, no network).
The rules still finish every call purpose (e.g. an issue call: wait / refund / callback, then goodbye).

Tools: record_outcome + end_call always; the Saathi tools from services.voice when the call has a merchant
and the purpose needs them. A spoken "haan" to a prepared order is confirmed on the call only up to
settings.call_confirm_limit_paise; above that the shopkeeper taps Confirm in the app.
History keeps only spoken text (user/assistant), so a fallback provider can take over mid-call.
"""

from __future__ import annotations

import json
import logging
import re
import time
import uuid
from dataclasses import dataclass, field
from typing import Awaitable, Callable

from fastapi import HTTPException

from ..core import db
from ..core.config import settings
from ..models import Call, Merchant
from ..services import actions, llm, voice
from ..services.calls import ISSUE_KINDS, opening_line, purpose_brief
from ..services.common import fmt_inr

log = logging.getLogger("mohalla.calling.brain")

TURN_BUDGET = 6.0  # seconds for the whole LLM part of a turn; then the rules answer

CHOICES = {
    "issue": ["wait", "refund", "callback"],
    "pool_closing": ["joined", "declined", "later", "callback"],
    "delivery": ["ok", "shop_closed", "reschedule", "callback"],
    "repayment": ["ok", "question", "callback"],
    "assist": ["ok", "joined", "declined", "callback"],
    "test": ["ok"],
}
# purposes where the Saathi data/money tools are offered (keeps prompts small, and Groq's per-minute
# token limit lasts longer, for the issue/delivery/test scripts)
NEEDS_SAATHI_TOOLS = {"pool_closing", "assist", "repayment"}


# ------------------------------------------------------------------ keyword rules
_PUNCT = re.compile(r"[।॥.,!?;:\"'()\[\]{}\-–—…/\\*]")  # not \W: Python's \w excludes Devanagari vowel signs


def _norm(t: str) -> str:
    t = (t or "").lower()
    t = t.replace("़", "")  # nukta: इंतज़ार == इंतजार
    return _PUNCT.sub(" ", t)


WAIT = ["इंतजार", "इंतेजार", "रुक", "रुकेंगे", "रुकूंगा", "रुकूँगा", "वेट", "कोई बात नहीं", "चलेगा", "चल जाएगा",
        "ठीक है", "ठीक हैं", "कर लेंगे", "कर लूंगा", "कर लूँगा", "intezaar", "intezar", "intazar", "intjar", "wait",
        "ruk", "no problem", "koi baat nahi", "chalega", "theek hai", "thik hai", "ok", "okay", "ओके"]
REFUND = ["पैसे वापस", "पैसा वापस", "पैसे लौटा", "वापस", "रिफंड", "रीफंड", "कैंसल", "कैंसिल", "रद्द", "नहीं चाहिए",
          "नही चाहिए", "refund", "paise wapas", "paisa wapas", "paise vapas", "wapas", "vapas", "cancel",
          "nahi chahiye", "money back"]
CALLBACK = ["किसी से बात", "इंसान", "आदमी से", "बात करवा", "बात कराओ", "बात करनी", "कॉल करो", "कॉल कर", "फोन करो",
            "मैनेजर", "बाद में कॉल", "callback", "call back", "baat karni", "baat karwa", "person", "human",
            "manager", "kisi se baat", "call karo", "phone karo"]
YES = ["हां", "हाँ", "हा ", "जी हां", "जी हाँ", "बिल्कुल", "हां जी", "ठीक है", "पक्का", "कन्फर्म", "खुली", "खुला",
       "रहेगी", "रहेगा", "haan", "han ", "ha ", "yes", "sure", "confirm", "open", "theek hai", "pakka", "bilkul",
       "ओके", "ok", "okay", "जुड़", "जोड़", "जोड"]
NO = ["नहीं", "नही", "ना ", "मत", "बंद", "nahi", "nahin", "no ", "not", "closed", "band", "mat "]
BYE = ["बाय", "रखता हूं", "रखता हूँ", "रखती हूं", "बस इतना", "बस", "बाद में बात", "अभी नहीं", "bye", "rakhta hoon",
       "bas", "baad mein", "busy", "बिजी"]


def _has(t: str, words: list[str]) -> bool:
    t = f" {t} "
    return any((f" {w.strip()} " in t) if len(w.strip()) <= 3 else (w in t) for w in words)


def classify(text: str) -> str | None:
    """wait | refund | callback | yes | no | bye | None, from a (possibly mis-transcribed) caller reply."""
    t = re.sub(r"\s+", " ", _norm(text)).strip()
    if not t:
        return None
    if _has(t, CALLBACK):
        return "callback"
    # "intezaar nahi karunga" = not waiting = refund
    neg_wait = re.search(r"(इंतजार|इंतेजार|रुक|wait|intez?a+r|ruk)\w*( \w+)? (नहीं|नही|nahi|nahin|not)", t)
    if neg_wait or _has(t, REFUND):
        return "refund"
    if _has(t, [w for w in WAIT if w not in ("ठीक है", "ठीक हैं", "ok", "okay", "ओके", "theek hai", "thik hai")]):
        return "wait"
    if _has(t, BYE):
        return "bye"
    if _has(t, NO):
        return "no"
    if _has(t, YES) or _has(t, ["ठीक है", "ok", "okay", "theek hai"]):
        return "yes"
    return None


# ------------------------------------------------------------------ replies
def _t(lang: str, hi: str, en: str) -> str:
    return en if lang == "en" else hi


GOODBYE = {
    "wait": ("ठीक है, आपका ऑर्डर बना रहेगा और नया समय ऐप में दिखेगा। धन्यवाद, आपका दिन शुभ हो!",
             "Okay, your order stays on and the new time will show in the app. Thank you, have a good day!"),
    "refund": ("ठीक है, आपके पैसे वापस कर दिए जाएँगे, ऐप में दिख जाएगा। धन्यवाद!",
               "Okay, your money will be refunded, you'll see it in the app. Thank you!"),
    "callback": ("ठीक है, हमारी टीम का कोई साथी आपको जल्दी कॉल करेगा। धन्यवाद!",
                 "Okay, someone from our team will call you soon. Thank you!"),
    "declined": ("कोई बात नहीं, अगली बार बताऊँगी। धन्यवाद!", "No problem, I'll let you know next time. Thank you!"),
    "joined": ("हो गया, आपका ऑर्डर कन्फ़र्म हो गया, पैसे डिलीवरी तक सुरक्षित रहेंगे। धन्यवाद!",
               "Done, your order is confirmed and the money is held safely until delivery. Thank you!"),
    "ok": ("ठीक है, नोट कर लिया। धन्यवाद, आपका दिन शुभ हो!", "Okay, noted. Thank you, have a good day!"),
    "shop_closed": ("ठीक है, मैं डिस्ट्रीब्यूटर को बता दूँगी। धन्यवाद!", "Okay, I'll tell the distributor. Thank you!"),
    "none": ("ठीक है, धन्यवाद। कोई ज़रूरत हो तो मोहल्ला ऐप में बताइए।",
             "Okay, thank you. If you need anything, tell us in the Mohalla app."),
}
ARE_YOU_THERE = ("क्या आप लाइन पर हैं?", "Are you still on the line?")
NO_RESPONSE_BYE = ("लगता है आवाज़ नहीं आ रही, मैं बाद में कॉल करूँगी। धन्यवाद!",
                   "I can't hear you, I'll call back later. Thank you!")
TIME_UP_BYE = ("हमारा समय पूरा हो गया, बाकी जानकारी ऐप में मिल जाएगी। धन्यवाद!",
               "We're out of time, the rest is in the app. Thank you!")
REASK = {
    "issue": ("माफ़ कीजिए, ठीक से समझ नहीं पाई। क्या आप इंतज़ार करेंगे, या पैसे वापस चाहिए?",
              "Sorry, I didn't catch that. Will you wait, or would you like a refund?"),
    "delivery": ("माफ़ कीजिए, क्या आज दुकान खुली रहेगी?", "Sorry, will the shop be open today?"),
    "pool_closing": ("माफ़ कीजिए, क्या आप इस पूल में जुड़ना चाहेंगे?", "Sorry, would you like to join this pool?"),
}


def goodbye(choice: str | None, lang: str) -> str:
    hi, en = GOODBYE.get(choice or "none", GOODBYE["ok"] if choice else GOODBYE["none"])
    return _t(lang, hi, en)


def summarize(call: Call, owner: str | None, outcome: dict, caller_turns: int) -> str:
    """One English sentence for the ops console."""
    who = ((owner or "").split(" ")[0] or "The shopkeeper")
    ctx = call.context or {}
    sku = ctx.get("sku") or "the"
    choice, note = outcome.get("choice"), outcome.get("note")
    extra = f" ({note})" if note else ""
    if not choice:
        if caller_turns == 0:
            return f"No response from {who} on the line."
        return f"{who} talked to the assistant but didn't choose an option."
    if call.purpose == "issue":
        kind = ISSUE_KINDS.get(ctx.get("issue_kind"), ISSUE_KINDS["other"])[1]
        s = {"wait": f"{who} will wait for the {sku} order ({kind})",
             "refund": f"{who} asked for a refund of the {sku} order ({kind})",
             "callback": f"{who} asked for a call back from a person about the {sku} order"}.get(choice, f"{who}: {choice}")
        return s + (f"; note: {note}." if note else ".")
    s = {"joined": f"{who} agreed to join the {sku} pool", "declined": f"{who} declined the {sku} pool",
         "later": f"{who} will decide on the {sku} pool later",
         "shop_closed": f"{who} said the shop will be closed for the {sku} delivery",
         "reschedule": f"{who} asked to reschedule the {sku} delivery",
         "callback": f"{who} asked for a call back from a person",
         "question": f"{who} had a question about the Pool Credit instalment"}.get(choice)
    if s:
        return s + extra + "."
    return {"delivery": f"{who} confirmed the {sku} delivery", "repayment": f"{who} acknowledged the instalment reminder",
            "test": "Test call completed: the assistant could hear the caller"}.get(
        call.purpose, f"{who}: {choice}") + extra + "."


# ------------------------------------------------------------------ providers
@dataclass
class Provider:
    name: str
    base_url: str
    api_key: str
    model: str
    extra: dict = field(default_factory=dict)
    cap: float = 4.0  # max seconds per request

    def client(self):
        from .clients import openai_client

        return openai_client(self.base_url, self.api_key)


def default_providers() -> list[Provider]:
    out: list[Provider] = []
    if settings.groq_api_key:
        out.append(Provider("groq", settings.groq_base_url, settings.groq_api_key, settings.groq_model_agent,
                            {"reasoning_effort": "low"}, cap=4.0))
    if settings.openrouter_api_key:
        for m in [x.strip() for x in (settings.openrouter_models or "").split(",") if x.strip()]:
            out.append(Provider(f"openrouter:{m}", settings.openrouter_base_url, settings.openrouter_api_key, m,
                                {"reasoning": {"effort": "low", "exclude": True}}, cap=4.0))
    return out


def spoken_owner(m: Merchant | None, lang: str) -> str | None:
    """First name as it should be spoken: Devanagari for Hindi calls (hi-IN TTS reads it naturally)."""
    if m is None:
        return None
    from ..services import nudges

    return nudges.first_name_en(m) if lang == "en" else nudges.first_name(m)


def opening_for(call: Call, m: Merchant | None) -> str:
    return opening_line(call, spoken_owner(m, call.lang if call.lang in ("hi", "en") else "hi"))


# once one of these purposes has its answer, the call is done: goodbye straight away (no second LLM round)
AUTO_END = {"issue", "delivery", "test"}


@dataclass
class Reply:
    text: str
    end: bool = False
    provider: str = "rules"
    ms: int = 0


class Brain:
    def __init__(self, call: Call, merchant: Merchant | None, *, providers: list[Provider] | None = None,
                 budget: float = TURN_BUDGET,
                 on_outcome: Callable[[str, str | None], Awaitable[None]] | None = None,
                 on_action: Callable[[str], Awaitable[None]] | None = None):
        self.call = call
        self.merchant_id: uuid.UUID | None = merchant.id if merchant else None
        self.owner = merchant.owner_name if merchant else None
        self.lang = call.lang if call.lang in ("hi", "en") else "hi"
        self.providers = default_providers() if providers is None else providers
        self.budget = budget
        self.on_outcome, self.on_action = on_outcome, on_action
        self.owner_say = spoken_owner(merchant, self.lang)
        self.opening = opening_for(call, merchant)
        self.history: list[dict] = [{"role": "assistant", "content": self.opening}]
        self.choice: str | None = None
        self.note: str | None = None
        self.action_log: list[str] = []
        self.unclear = 0
        self.prefetched: dict = {}
        self.cards: dict[str, str] = {}  # confirmation card prepared on this call: action_id -> summary
        self.choices = CHOICES.get(call.purpose, ["ok", "callback"])
        self.tools = self._tools()
        self.merchant_ctx = ({"shop": merchant.name, "owner": merchant.owner_name, "area": merchant.area_name,
                              "wallet_balance_paise": merchant.wallet_balance_paise} if merchant else {})

    # ---------------------------------------------------------------- prompt + tools
    def _tools(self) -> list[dict]:
        own = [
            {"type": "function", "function": {
                "name": "record_outcome",
                "description": "Save what the shopkeeper decided on this call. Call it as soon as they decide.",
                "parameters": {"type": "object", "properties": {
                    "choice": {"type": "string", "enum": self.choices},
                    "note": {"type": "string", "description": "Short English note, e.g. a time or condition they gave"}},
                    "required": ["choice"]}}},
            {"type": "function", "function": {
                "name": "end_call",
                "description": "Hang up after saying goodbye. Use when the purpose is done or they want to stop.",
                "parameters": {"type": "object", "properties": {
                    "goodbye": {"type": "string", "description": "The last sentence to say, in the caller's language"},
                    "reason": {"type": "string"}}, "required": ["goodbye"]}}},
        ]
        if self.merchant_id and self.call.purpose in NEEDS_SAATHI_TOOLS:
            return voice.TOOLS + own
        return own

    def system_prompt(self) -> str:
        lang_rule = ("Reply in simple Indian English, unless the shopkeeper speaks Hindi, then in Hindi (Devanagari)."
                     if self.lang == "en" else
                     "Reply in simple everyday Hindi written in Devanagari (English loanwords like order, pool, refund, "
                     "case are fine). Switch to simple English only if the shopkeeper speaks English.")
        ctx = {**self.merchant_ctx, "call_purpose": self.call.purpose,
               **{k: v for k, v in (self.call.context or {}).items() if not k.startswith("_") and k != "hangup_requested"},
               **self.prefetched}
        recorded = f"choice={self.choice}" + (f", note={self.note}" if self.note else "") if self.choice else "nothing yet"
        cards = ("Confirmation card already prepared on this call (if they say haan/yes to it, call "
                 "confirm_pending_action with this action_id; do NOT call propose_commit again unless they change "
                 f"the number of cases): {json.dumps(self.cards, ensure_ascii=False)}\n" if self.cards else "")
        return (
            "You are Mohalla Saathi, the AI phone assistant of Paytm Mohalla (a buying co-op for kirana shops). "
            "You are a woman (use feminine Hindi verb forms: bol rahi hoon, karungi). You are on a LIVE PHONE CALL "
            f"with {self.owner or 'a shopkeeper'}"
            + (f" (address them as \"{self.owner_say} जी\")" if self.owner_say and self.lang != "en" else "")
            + f". You already said: \"{self.opening}\"\n"
            "Rules: at most 2 short spoken sentences (under 30 words), polite and warm; no lists, emojis or markdown. "
            f"{lang_rule} Amounts in rupees (tools give paise: divide by 100). "
            "The caller's words come from speech recognition and may contain errors; if unclear, ask one short question. "
            "Speech is read aloud: never write slash forms like चाहती/चाहते or आप/तुम; use gender-neutral phrasing "
            "(e.g. 'आप क्या कहना चाहेंगे?'). You don't know the caller's gender: avoid verb forms that assume it "
            "(रहे/रही, गए/गई); to check the line say 'क्या मेरी आवाज़ साफ़ आ रही है?'. "
            "If asked, say you are an AI assistant. Never ask for OTP, PIN, CVV, card or bank details, and tell them "
            "never to share these. Never threaten or pressure. Never say an order or payment happened unless a tool "
            "result says confirmed. When the purpose is done or they want to stop, call record_outcome (if not yet "
            "recorded) and end_call with a short goodbye, in the same turn.\n"
            f"Purpose: {purpose_brief(self.call)}\n"
            f"Facts: {json.dumps(ctx, ensure_ascii=False, default=str)}\n"
            f"{cards}Recorded so far: {recorded}")

    # ---------------------------------------------------------------- tools
    async def _record(self, choice: str, note: str | None) -> dict:
        if choice not in self.choices:
            return {"error": f"choice must be one of {self.choices}"}
        self.choice, self.note = choice, (note or None)
        self.action_log.append(f"Recorded choice: {choice}")
        if self.on_outcome:
            await self.on_outcome(choice, self.note)
        return {"ok": True}

    async def _log_action(self, text: str) -> None:
        self.action_log.append(text)
        if self.on_action:
            await self.on_action(text)

    async def confirm_on_call(self, session, m: Merchant, action_id: str, action) -> dict:
        amount = int((action.payload or {}).get("amount_paise") or 0)
        limit = settings.call_confirm_limit_paise
        if amount > limit:
            await self._log_action(f"Asked to confirm in the app (over the {fmt_inr(limit)} phone limit): "
                                   f"{action.summary_en}")
            return {"confirmed": False, "note": f"{fmt_inr(amount)} is above the phone limit of {fmt_inr(limit)}. "
                                                "Tell them to tap Confirm in the Mohalla app."}
        try:
            await actions.confirm(session, m, action_id)
        except HTTPException as e:
            return {"confirmed": False, "error": e.detail}
        await self._log_action(f"Confirmed on the call: {action.summary_en}")
        if self.call.purpose in ("pool_closing", "assist") and self.choice is None:
            await self._record("joined", None)
        return {"confirmed": True, "note": "Order confirmed; the money is held in escrow until delivery."}

    async def _tool(self, name: str, args: dict, ctx: dict) -> dict:
        effects = ctx.setdefault("effects", [])
        if name == "record_outcome":
            res = await self._record(str(args.get("choice") or ""), args.get("note"))
            if res.get("ok"):
                effects.append(("recorded", self.choice))
            return res
        if name == "end_call":
            return {"ok": True}
        if not self.merchant_id:
            return {"error": "no shop linked to this call"}
        if ctx.get("session") is None:
            ctx["session"] = db.SessionLocal()
            ctx["merchant"] = await ctx["session"].get(Merchant, self.merchant_id)
        s, m = ctx["session"], ctx["merchant"]
        state = ctx.setdefault("state", {"actions": {}, "confirm": None})
        try:
            res = await voice._exec_tool(s, m, name, args, state)
        except HTTPException as e:
            return {"error": e.detail}
        if name == "propose_commit" and res.get("action_id"):
            await s.commit()
            self.cards = {res["action_id"]: res.get("summary_en")}
            effects.append(("proposed", state["actions"][res["action_id"]]))
            await self._log_action(f"Prepared order: {res.get('summary_en')}")
            res["note_for_agent"] = ("Card prepared. Read the amount and ask them to say haan to confirm on this call "
                                     "or tap Confirm in the app.")
        if name == "confirm_pending_action" and state.get("confirm"):
            aid = state["confirm"]
            state["confirm"] = None
            res = await self.confirm_on_call(s, m, aid, state["actions"][aid])
            if res.get("confirmed"):
                self.cards.pop(aid, None)
                effects.append(("confirmed", state["actions"][aid]))
            elif res.get("note"):
                effects.append(("over_limit", state["actions"][aid]))
        return res

    # ---------------------------------------------------------------- one turn
    async def respond(self, text: str) -> Reply:
        t0 = time.perf_counter()
        deadline = time.monotonic() + self.budget
        for p in self.providers:
            if deadline - time.monotonic() < 0.8:
                break
            ctx: dict = {"effects": []}
            try:
                r = await self._llm(p, text, deadline, ctx)
                r.ms = int((time.perf_counter() - t0) * 1000)
                return r
            except Exception as e:  # noqa: BLE001 - any provider problem: try the next one
                log.warning("LLM %s failed after %.1fs: %s", p.name, time.perf_counter() - t0, str(e)[:200])
                if ctx["effects"]:  # it already did things (order prepared/confirmed): say so, don't redo them
                    r = self.effects_reply(ctx["effects"])
                    r.provider, r.ms = f"{p.name}+effects", int((time.perf_counter() - t0) * 1000)
                    return r
        r = await self.rule_respond(text)
        r.ms = int((time.perf_counter() - t0) * 1000)
        return r

    def commit(self, user_text: str, reply: Reply) -> None:
        self.history += [{"role": "user", "content": user_text}, {"role": "assistant", "content": reply.text}]

    def effects_reply(self, effects: list[tuple]) -> Reply:
        """A reply built from what the tools did this turn (when the LLM can't finish the turn itself)."""
        kinds = [e[0] for e in effects]
        lang = self.lang
        if "confirmed" in kinds:
            if self.call.purpose == "pool_closing":
                return Reply(goodbye("joined", lang), end=True)
            return Reply(_t(lang, "हो गया, आपका ऑर्डर कन्फ़र्म हो गया। पैसे डिलीवरी तक सुरक्षित रहेंगे।",
                            "Done, your order is confirmed. The money is held safely until delivery."))
        if "over_limit" in kinds:
            return Reply(_t(lang, "यह रकम फ़ोन पर कन्फ़र्म करने की सीमा से ज़्यादा है, कृपया मोहल्ला ऐप में कन्फ़र्म दबाइए।",
                            "This amount is above the phone limit, please tap Confirm in the Mohalla app."))
        if "recorded" in kinds:
            return Reply(goodbye(self.choice, lang), end=True)
        proposed = [e[1] for e in effects if e[0] == "proposed"]
        if proposed:
            a = proposed[-1]
            return Reply(_t(lang, f"{a.summary_hi} फ़ोन पर कन्फ़र्म करने के लिए 'हाँ' बोलिए।",
                            f"{a.summary_en} Say yes to confirm it on this call."))
        return Reply(_t(lang, "माफ़ कीजिए, अभी यह नहीं हो पाया, कृपया ऐप में देखिए।",
                        "Sorry, I couldn't do that right now, please check the app."))

    async def _llm(self, p: Provider, text: str, deadline: float, ctx: dict | None = None) -> Reply:
        msgs = [{"role": "system", "content": self.system_prompt()}, *self.history, {"role": "user", "content": text}]
        ctx = {"effects": []} if ctx is None else ctx
        try:
            for _ in range(4):
                remaining = deadline - time.monotonic()
                if remaining < 0.6:
                    raise TimeoutError("turn budget used up")
                r = await p.client().chat.completions.create(
                    model=p.model, messages=msgs, tools=self.tools, tool_choice="auto", temperature=0.3,
                    max_tokens=300, timeout=min(remaining, p.cap), extra_body=p.extra or None)
                msg = r.choices[0].message
                calls = msg.tool_calls or []
                if not calls:
                    reply = llm.clean_speech(_strip_think(msg.content or ""))
                    if not reply:
                        raise RuntimeError("empty reply")
                    return Reply(reply, provider=p.name)
                msgs.append({"role": "assistant", "content": msg.content or "",
                             "tool_calls": [{"id": tc.id, "type": "function",
                                             "function": {"name": tc.function.name,
                                                          "arguments": tc.function.arguments or "{}"}}
                                            for tc in calls]})
                end, bye = False, None
                for tc in calls:
                    try:
                        args = json.loads(tc.function.arguments or "{}") or {}
                    except ValueError:
                        args = {}
                    result = await self._tool(tc.function.name, args, ctx)
                    log.info("tool %s(%s) -> %s", tc.function.name, json.dumps(args, ensure_ascii=False)[:120],
                             json.dumps(result, ensure_ascii=False, default=str)[:160])
                    if tc.function.name == "end_call":
                        end, bye = True, args.get("goodbye")
                    elif tc.function.name == "record_outcome" and result.get("ok") and self.call.purpose in AUTO_END:
                        end = True
                    msgs.append({"role": "tool", "tool_call_id": tc.id,
                                 "content": json.dumps(result, ensure_ascii=False, default=str)})
                if any(e[0] == "confirmed" for e in ctx["effects"]):  # done: no extra LLM round to phrase it
                    r = self.effects_reply(ctx["effects"])
                    return Reply(r.text, end=r.end or end, provider=p.name)
                if end:
                    said = llm.clean_speech(_strip_think(msg.content or ""))
                    bye = llm.clean_speech(bye or "")
                    # the canned goodbye for the recorded choice was synthesized at call start: it plays at once
                    if self.choice in GOODBYE and not (bye and audio_is_latin(bye) != (self.lang == "en")):
                        bye = goodbye(self.choice, self.lang)
                    bye = bye or goodbye(self.choice, self.lang)
                    return Reply(f"{said} {bye}".strip() if said and said not in bye else bye, end=True,
                                 provider=p.name)
            raise RuntimeError("too many tool rounds")
        finally:
            s = ctx.get("session")
            if s is not None:
                try:
                    await s.commit()
                except Exception as e:  # noqa: BLE001
                    log.warning("tool session commit failed: %s", e)
                    await s.rollback()
                finally:
                    await s.close()

    # ---------------------------------------------------------------- rules
    async def rule_respond(self, text: str) -> Reply:
        lang, purpose = self.lang, self.call.purpose
        k = classify(text)
        log.info("rules: %r -> %s", text[:60], k)

        async def finish(choice: str | None, note: str | None = None) -> Reply:
            if choice and choice in self.choices and self.choice is None:
                await self._record(choice, note)
            return Reply(goodbye(choice if choice in GOODBYE else ("ok" if choice else None), lang), end=True)

        def reask() -> Reply | None:
            self.unclear += 1
            if self.unclear >= 2 or purpose not in REASK:
                return None
            return Reply(_t(lang, *REASK[purpose]))

        if purpose == "issue":
            if k in ("wait", "refund", "callback"):
                return await finish(k)
            if k == "yes":  # "haan/theek hai" after "will you wait or take a refund?" = ok, I'll wait
                return await finish("wait", "said ok")
            if k == "bye":
                return await finish(None)
            return reask() or await finish("callback", "answer unclear on the call")
        if purpose == "delivery":
            if k in ("no", "refund"):
                return await finish("shop_closed")
            if k in ("yes", "wait"):
                return await finish("ok")
            if k == "callback":
                return await finish("callback")
            if k == "bye":
                return await finish(None)
            return reask() or await finish("callback", "answer unclear on the call")
        if purpose == "test":
            return await finish("ok")
        if purpose == "repayment":
            if k == "callback":
                return await finish("callback")
            if self.unclear == 0 and k not in ("yes", "bye", "wait", "no"):
                self.unclear += 1
                return Reply(_t(lang, "किस्त अपने आप रोज़ के सेटलमेंट से कटती है, आपको कुछ अलग से नहीं करना है। "
                                      "और कुछ पूछना है?",
                                "The instalment is taken automatically from daily settlements, nothing to do. "
                                "Anything else?"))
            return await finish("ok")
        # pool_closing / assist: the in-app Saathi rules (propose a card, confirm on "haan")
        if k in ("bye",) or (k == "no" and purpose == "pool_closing"):
            return await finish("declined" if purpose == "pool_closing" else None)
        if k == "callback":
            return await finish("callback")
        if not self.merchant_id:
            return await finish(None)
        async with db.SessionLocal() as s:
            m = await s.get(Merchant, self.merchant_id)
            if k == "yes" and self.cards:  # "haan" to the card prepared on this call
                aid = next(iter(self.cards))
                live = {str(a.id): a for a in await actions.open_actions(s, m)}
                if aid in live:
                    res = await self.confirm_on_call(s, m, aid, live[aid])
                    await s.commit()
                    if res.get("confirmed"):
                        self.cards.pop(aid, None)
                        return self.effects_reply([("confirmed", live[aid])])
                    return self.effects_reply([("over_limit", live[aid])] if res.get("note") else [])
            out = await voice.rule_turn(s, m, text, lang)
            reply = out["reply_text"]
            for a in out.get("pending_actions") or []:
                if a.status == "pending" and not out.get("confirm_action_id"):
                    self.cards = {str(a.id): a.summary_en}
                    await self._log_action(f"Prepared order: {a.summary_en}")
            if out.get("confirm_action_id"):
                aid = out["confirm_action_id"]
                a = next((x for x in out["pending_actions"] if str(x.id) == aid), None)
                res = await self.confirm_on_call(s, m, aid, a) if a else {"confirmed": False}
                if res.get("confirmed"):
                    reply = _t(lang, "हो गया, आपका ऑर्डर कन्फ़र्म हो गया। पैसे डिलीवरी तक सुरक्षित रहेंगे।",
                               "Done, your order is confirmed. The money is held safely until delivery.")
                elif res.get("note"):
                    reply = _t(lang, "यह रकम फ़ोन पर कन्फ़र्म करने की सीमा से ज़्यादा है, कृपया ऐप में कन्फ़र्म दबाइए।",
                               "This amount is above the phone limit, please tap Confirm in the app.")
                else:
                    reply = _t(lang, "माफ़ कीजिए, अभी कन्फ़र्म नहीं हो पाया, कृपया ऐप में देखिए।",
                               "Sorry, I couldn't confirm it right now, please check the app.")
            await s.commit()
        return Reply(reply)


def audio_is_latin(text: str) -> bool:
    from .audio import is_latin

    return is_latin(text)


def likely_lines(purpose: str, lang: str) -> list[str]:
    """Lines worth synthesizing at the start of a call (the rules and canned goodbyes use them)."""
    out = [goodbye(c, lang) for c in CHOICES.get(purpose, []) if c in GOODBYE]
    out.append(goodbye(None, lang))
    return out


def _strip_think(text: str) -> str:
    return re.sub(r"<think>.*?(</think>|$)", "", text or "", flags=re.S).strip()
