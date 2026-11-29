"""Telegram bot & notification service for Paytm Mohalla (@PaytmMohallaAlertBot).

Supports:
- One-tap deep-link onboarding: https://t.me/PaytmMohallaAlertBot?start=m_<merchant_id> (or d_<dist_id>, ops, customer)
- Interactive commands: /start, /pools, /status, /lang, /stop, /help
- Real-time bilingual (Hindi/English) alerts for pool joins, funded pools, refunds, delivery QR settlements & Trust Score updates.
- Long-polling loop for local dev and webhook handler for production.
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import datetime, timezone

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.config import settings
from ..core.db import SessionLocal
from ..models import Distributor, FlashDeal, Merchant, Pool, TelegramSubscription
from . import cache
from .seed import DEMO_DISTRIBUTOR_ID, DEMO_MERCHANT_ID

log = logging.getLogger("mohalla.telegram")

_API_BASE = "https://api.telegram.org"


def enabled() -> bool:
    return bool(settings.telegram_bot_token)


def bot_username() -> str:
    return (settings.telegram_bot_username or "PaytmMohallaAlertBot").lstrip("@")


def deep_link(payload: str = "") -> str:
    base = f"https://t.me/{bot_username()}"
    return f"{base}?start={payload}" if payload else base


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _rupees(paise: int) -> str:
    return f"₹{paise / 100:,.0f}" if paise % 100 == 0 else f"₹{paise / 100:,.2f}"


async def _call(method: str, payload: dict, timeout: float = 15.0) -> dict | None:
    if not settings.telegram_bot_token:
        return None
    url = f"{_API_BASE}/bot{settings.telegram_bot_token}/{method}"
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            r = await client.post(url, json=payload)
            if r.status_code != 200:
                log.warning("Telegram %s HTTP %s: %s", method, r.status_code, r.text[:200])
                return None
            data = r.json()
            if not data.get("ok"):
                log.warning("Telegram %s failed: %s", method, data)
                return None
            return data.get("result")
    except Exception as e:  # noqa: BLE001
        log.warning("Telegram %s error: %s", method, e)
        return None


async def send_message(chat_id: int, text: str, reply_markup: dict | None = None) -> bool:
    body: dict = {"chat_id": chat_id, "text": text, "parse_mode": "HTML", "disable_web_page_preview": True}
    if reply_markup:
        body["reply_markup"] = reply_markup
    res = await _call("sendMessage", body)
    return res is not None


async def answer_callback(callback_id: str, text: str = "") -> None:
    await _call("answerCallbackQuery", {"callback_query_id": callback_id, "text": text})


def _role_keyboard() -> dict:
    return {
        "inline_keyboard": [
            [
                {"text": "🏪 Store Owner (Kirana)", "callback_data": "role:merchant"},
                {"text": "🚚 Distributor", "callback_data": "role:distributor"},
            ],
            [
                {"text": "🛒 Customer / Buyer", "callback_data": "role:customer"},
                {"text": "📊 Paytm Ops", "callback_data": "role:ops"},
            ],
        ]
    }


def _quick_keyboard() -> dict:
    return {
        "inline_keyboard": [
            [
                {"text": "📦 Active Pools", "callback_data": "cmd:pools"},
                {"text": "🎟️ Flash Deals", "callback_data": "cmd:deals"},
            ],
            [
                {"text": "ℹ️ My Status", "callback_data": "cmd:status"},
                {"text": "🌐 Hindi / English", "callback_data": "cmd:lang"},
            ],
        ]
    }


async def _upsert_subscription(
    session: AsyncSession,
    chat_id: int,
    username: str | None,
    first_name: str | None,
    role: str,
    merchant_id: uuid.UUID | None = None,
    distributor_id: uuid.UUID | None = None,
) -> TelegramSubscription:
    sub = (
        await session.execute(select(TelegramSubscription).where(TelegramSubscription.chat_id == chat_id))
    ).scalar_one_or_none()
    now = _now()
    if sub is None:
        sub = TelegramSubscription(
            chat_id=chat_id,
            username=username,
            first_name=first_name,
            role=role,
            merchant_id=merchant_id,
            distributor_id=distributor_id,
            lang="hi",
            is_active=True,
            created_at=now,
            updated_at=now,
        )
        session.add(sub)
    else:
        sub.username = username
        sub.first_name = first_name
        sub.role = role
        sub.merchant_id = merchant_id
        sub.distributor_id = distributor_id
        sub.is_active = True
        sub.updated_at = now
    await session.commit()
    return sub


async def _parse_start_payload(session: AsyncSession, payload: str) -> tuple[str, uuid.UUID | None, uuid.UUID | None]:
    p = (payload or "").strip()
    if p.startswith("m_"):
        try:
            mid = uuid.UUID(p[2:])
            m = await session.get(Merchant, mid)
            if m:
                return "merchant", m.id, None
        except ValueError:
            pass
        return "merchant", DEMO_MERCHANT_ID, None
    if p.startswith("d_"):
        try:
            did = uuid.UUID(p[2:])
            d = await session.get(Distributor, did)
            if d:
                return "distributor", None, d.id
        except ValueError:
            pass
        return "distributor", None, DEMO_DISTRIBUTOR_ID
    if p == "ops":
        return "ops", None, None
    if p == "customer":
        return "customer", None, None
    return "merchant", DEMO_MERCHANT_ID, None


async def _format_pools_text(session: AsyncSession, lang: str) -> str:
    pools_list = (
        await session.execute(
            select(Pool).where(Pool.status.in_(("open", "funded"))).order_by(Pool.created_at.desc()).limit(6)
        )
    ).scalars().all()
    if not pools_list:
        return (
            "अभी कोई सक्रिय पूल नहीं है।" if lang == "hi" else "No active pools right now."
        )
    st = await cache.static(session)
    lines = [
        "<b>📦 Active Mohalla Pools</b>" if lang == "en" else "<b>📦 सक्रिय मोहल्ला पूल</b>",
        "",
    ]
    for p in pools_list:
        sku = st.skus.get(p.sku_id)
        name = (sku.name_hi if lang == "hi" else sku.name) if sku else "SKU"
        disc = p.disc_bps / 100
        status_badge = "🟢 OPEN" if p.status == "open" else "✅ FUNDED"
        lines.append(
            f"{status_badge} <b>{name}</b> ({p.area_name})\n"
            f"   • {p.committed_cases}/{p.target_cases} cases · {disc:.0f}% off · {_rupees(p.case_price_paise)}/case"
        )
    return "\n".join(lines)


async def _format_status_text(session: AsyncSession, sub: TelegramSubscription) -> str:
    role_labels = {
        "merchant": "🏪 Store Owner (Kirana)",
        "distributor": "🚚 Distributor",
        "ops": "📊 Paytm Ops",
        "customer": "🛒 Customer",
    }
    entity = ""
    if sub.merchant_id:
        m = await session.get(Merchant, sub.merchant_id)
        if m:
            entity = f"\n<b>Shop:</b> {m.name} ({m.area_name})"
    elif sub.distributor_id:
        d = await session.get(Distributor, sub.distributor_id)
        if d:
            entity = f"\n<b>Distributor:</b> {d.name}"
    state = "🟢 Active" if sub.is_active else "⏸ Paused (/start to resume)"
    return (
        f"<b>Paytm Mohalla Alerts</b>\n"
        f"<b>Role:</b> {role_labels.get(sub.role, sub.role)}{entity}\n"
        f"<b>Language:</b> {'Hindi (हिन्दी)' if sub.lang == 'hi' else 'English'}\n"
        f"<b>Status:</b> {state}"
    )


async def handle_update(session: AsyncSession, update: dict) -> None:
    if "callback_query" in update:
        cb = update["callback_query"]
        cb_id = cb["id"]
        msg = cb.get("message") or {}
        chat_id = (msg.get("chat") or {}).get("id")
        from_user = cb.get("from") or {}
        data = cb.get("data") or ""
        if not chat_id:
            return
        if data.startswith("role:"):
            role = data.split(":", 1)[1]
            mid = DEMO_MERCHANT_ID if role == "merchant" else None
            did = DEMO_DISTRIBUTOR_ID if role == "distributor" else None
            sub = await _upsert_subscription(
                session, chat_id, from_user.get("username"), from_user.get("first_name"), role, mid, did
            )
            await answer_callback(cb_id, f"Linked as {role}!")
            await send_message(
                chat_id,
                (
                    f"✅ <b>Connected to Paytm Mohalla!</b>\n"
                    f"अब आपको <b>{role}</b> के सभी रीयल-टाइम अलर्ट यहाँ मिलेंगे।\n\n"
                    f"Commands: /pools · /status · /lang · /stop"
                ),
                reply_markup=_quick_keyboard(),
            )
            return

        sub = (
            await session.execute(select(TelegramSubscription).where(TelegramSubscription.chat_id == chat_id))
        ).scalar_one_or_none()
        if sub is None:
            sub = await _upsert_subscription(
                session, chat_id, from_user.get("username"), from_user.get("first_name"), "merchant", DEMO_MERCHANT_ID
            )
        if data == "cmd:pools":
            await answer_callback(cb_id)
            await send_message(chat_id, await _format_pools_text(session, sub.lang), reply_markup=_quick_keyboard())
        elif data == "cmd:deals":
            await answer_callback(cb_id)
            await send_message(chat_id, await _format_deals_text(session, sub.lang), reply_markup=_quick_keyboard())
        elif data.startswith("claim:"):
            deal_id_str = data.split(":", 1)[1]
            try:
                deal = await session.get(FlashDeal, uuid.UUID(deal_id_str))
            except ValueError:
                deal = None
            if not deal:
                await answer_callback(cb_id, "Deal expired")
                return
            deal.claims_count += 1
            await session.commit()
            m = await session.get(Merchant, deal.merchant_id)
            shop = m.name if m else "Mohalla Kirana"
            area = m.area_name if m else "Marol"
            await answer_callback(cb_id, f"Coupon {deal.coupon_code} claimed!")
            msg_txt = (
                f"🎟️ <b>कूपन तैयार है!</b>\n"
                f"दुकान: <b>{shop}</b> ({area})\n"
                f"ऑफ़र: <b>{deal.title_hi}</b> ({_rupees(deal.deal_price_paise)} में)\n"
                f"कोड दिखाएँ: <code>{deal.coupon_code}</code>"
                if sub.lang == "hi"
                else f"🎟️ <b>Coupon Claimed!</b>\n"
                f"Store: <b>{shop}</b> ({area})\n"
                f"Offer: <b>{deal.title_en}</b> (Now {_rupees(deal.deal_price_paise)})\n"
                f"Show code at counter: <code>{deal.coupon_code}</code>"
            )
            await send_message(chat_id, msg_txt, reply_markup=_quick_keyboard())
        elif data == "cmd:status":
            await answer_callback(cb_id)
            await send_message(chat_id, await _format_status_text(session, sub), reply_markup=_quick_keyboard())
        elif data == "cmd:lang":
            sub.lang = "en" if sub.lang == "hi" else "hi"
            sub.updated_at = _now()
            await session.commit()
            await answer_callback(cb_id, f"Language: {sub.lang.upper()}")
            txt = (
                "🌐 भाषा अब <b>हिन्दी</b> में सेट है।"
                if sub.lang == "hi"
                else "🌐 Language switched to <b>English</b>."
            )
            await send_message(chat_id, txt, reply_markup=_quick_keyboard())
        return

    msg = update.get("message")
    if not msg:
        return
    chat = msg.get("chat") or {}
    chat_id = chat.get("id")
    if not chat_id:
        return
    from_user = msg.get("from") or {}
    text = (msg.get("text") or "").strip()

    if text.startswith("/start"):
        parts = text.split(maxsplit=1)
        if len(parts) > 1 and parts[1].strip():
            role, mid, did = await _parse_start_payload(session, parts[1])
            sub = await _upsert_subscription(
                session, chat_id, from_user.get("username"), from_user.get("first_name"), role, mid, did
            )
            await send_message(
                chat_id,
                (
                    f"🙏 <b>नमस्ते {from_user.get('first_name') or 'Partner'}!</b>\n"
                    f"आपका <b>Paytm Mohalla Alert Bot</b> जुड़ गया है ({sub.role}).\n\n"
                    f"आपको नए पूल, एस्क्रो स्टेटस, डिलीवरी QR और ट्रस्ट स्कोर के अलर्ट तुरंत मिलेंगे।"
                ),
                reply_markup=_quick_keyboard(),
            )
        else:
            await send_message(
                chat_id,
                (
                    "🙏 <b>Paytm Mohalla Alert Bot</b> में आपका स्वागत है!\n"
                    "<i>One kirana is small. Fifty kiranas buy like a supermarket chain.</i>\n\n"
                    "कृपया अपनी भूमिका चुनें (Choose your role to receive real-time alerts):"
                ),
                reply_markup=_role_keyboard(),
            )
        return

    sub = (
        await session.execute(select(TelegramSubscription).where(TelegramSubscription.chat_id == chat_id))
    ).scalar_one_or_none()
    if sub is None:
        sub = await _upsert_subscription(
            session, chat_id, from_user.get("username"), from_user.get("first_name"), "merchant", DEMO_MERCHANT_ID
        )

    cmd = text.split()[0].lower() if text else ""
    if cmd == "/pools":
        await send_message(chat_id, await _format_pools_text(session, sub.lang), reply_markup=_quick_keyboard())
    elif cmd == "/deals":
        await send_message(chat_id, await _format_deals_text(session, sub.lang), reply_markup=_quick_keyboard())
    elif cmd == "/status":
        await send_message(chat_id, await _format_status_text(session, sub), reply_markup=_quick_keyboard())
    elif cmd == "/lang":
        sub.lang = "en" if sub.lang == "hi" else "hi"
        sub.updated_at = _now()
        await session.commit()
        txt = "🌐 भाषा अब <b>हिन्दी</b> में सेट है।" if sub.lang == "hi" else "🌐 Language switched to <b>English</b>."
        await send_message(chat_id, txt, reply_markup=_quick_keyboard())
    elif cmd == "/stop":
        sub.is_active = False
        sub.updated_at = _now()
        await session.commit()
        await send_message(chat_id, "⏸ Alerts paused. Send /start anytime to resume.")
    elif cmd == "/help":
        await send_message(
            chat_id,
            (
                "<b>Paytm Mohalla Bot Commands</b>\n"
                "/start — Connect or switch role\n"
                "/pools — View active neighbourhood pools\n"
                "/deals — Claim street kirana flash deals\n"
                "/status — Check your linked shop & alert settings\n"
                "/lang — Toggle Hindi / English\n"
                "/stop — Pause alerts"
            ),
            reply_markup=_quick_keyboard(),
        )


async def _format_deals_text(session: AsyncSession, lang: str) -> str:
    now = _now()
    deals = (
        await session.execute(
            select(FlashDeal).where(FlashDeal.expires_at > now).order_by(FlashDeal.created_at.desc()).limit(5)
        )
    ).scalars().all()
    if not deals:
        return (
            "अभी कोई स्ट्रीट फ़्लैश डील सक्रिय नहीं है।" if lang == "hi" else "No active street flash deals right now."
        )
    lines = [
        "<b>🎟️ मोहल्ला स्ट्रीट फ़्लैश डील्स (Quick-Commerce से सस्ता)</b>"
        if lang == "hi"
        else "<b>🎟️ Mohalla Street Flash Deals (Cheaper than Quick Commerce)</b>",
        "",
    ]
    for d in deals:
        title = d.title_hi if lang == "hi" else d.title_en
        lines.append(
            f"• <b>{title}</b>\n"
            f"  <s>{_rupees(d.original_price_paise)}</s> → <b>{_rupees(d.deal_price_paise)}</b> · Code: <code>{d.coupon_code}</code>"
        )
    return "\n".join(lines)


async def notify_flash_deal(
    session: AsyncSession,
    deal: FlashDeal,
    merchant: Merchant,
    sku: object | None = None,
) -> int:
    if not enabled():
        return 0
    try:
        emoji = getattr(sku, "emoji", "🛒") if sku else "🛒"
        hi = (
            f"🔥 <b>मोहल्ला स्ट्रीट फ़्लैश डील · {merchant.area_name}</b>\n"
            f"{emoji} <b>{deal.title_hi}</b>\n"
            f"दुकान: <b>{merchant.name}</b>\n"
            f"कीमत: <s>{_rupees(deal.original_price_paise)}</s> → <b>{_rupees(deal.deal_price_paise)}</b>\n"
            f"थोक पूल की बचत अब सीधे आपके पड़ोस की दुकान पर!"
        )
        en = (
            f"🔥 <b>Mohalla Street Flash Deal · {merchant.area_name}</b>\n"
            f"{emoji} <b>{deal.title_en}</b>\n"
            f"Store: <b>{merchant.name}</b>\n"
            f"Price: <s>{_rupees(deal.original_price_paise)}</s> → <b>{_rupees(deal.deal_price_paise)}</b>\n"
            f"Bulk pool savings passed directly to neighbours — beat dark-store prices!"
        )
        # Broadcast to customers, ops, and active demo subscribers so live tests show immediately
        subs = (
            await session.execute(select(TelegramSubscription).where(TelegramSubscription.is_active.is_(True)))
        ).scalars().all()
        markup = {
            "inline_keyboard": [
                [{"text": f"🎟️ Claim {deal.coupon_code}", "callback_data": f"claim:{deal.id}"}]
            ]
        }
        sent = 0
        for s in subs:
            txt = hi if s.lang == "hi" else en
            if await send_message(s.chat_id, txt, reply_markup=markup):
                sent += 1
        return sent
    except Exception as e:  # noqa: BLE001
        log.warning("notify_flash_deal error: %s", e)
        return 0


# ------------------------------------------------------------------ notifications
async def _recipients(
    session: AsyncSession,
    *,
    roles: tuple[str, ...] = (),
    merchant_ids: list[uuid.UUID] | None = None,
    distributor_id: uuid.UUID | None = None,
) -> list[TelegramSubscription]:
    subs = (
        await session.execute(select(TelegramSubscription).where(TelegramSubscription.is_active.is_(True)))
    ).scalars().all()
    out: list[TelegramSubscription] = []
    mset = set(merchant_ids or [])
    for s in subs:
        if s.role in roles:
            out.append(s)
        elif s.role == "merchant" and mset and (s.merchant_id in mset or s.merchant_id is None):
            out.append(s)
        elif s.role == "distributor" and distributor_id and (s.distributor_id == distributor_id or s.distributor_id is None):
            out.append(s)
    return out


async def _broadcast(subs: list[TelegramSubscription], text_hi: str, text_en: str) -> int:
    if not enabled() or not subs:
        return 0
    sent = 0
    for s in subs:
        txt = text_hi if s.lang == "hi" else text_en
        if await send_message(s.chat_id, txt):
            sent += 1
    return sent


async def notify_pool_joined(
    session: AsyncSession,
    pool: Pool,
    merchant: object,
    cases: int,
    amount_paise: int,
    has_loan: bool = False,
) -> None:
    if not enabled():
        return
    try:
        st = await cache.static(session)
        sku = st.skus.get(pool.sku_id)
        sku_en = sku.name if sku else "Stock"
        sku_hi = sku.name_hi if sku else "माल"
        credit_hi = " (Pool Credit से)" if has_loan else ""
        credit_en = " (via Pool Credit)" if has_loan else ""
        hi = (
            f"🛒 <b>ऑर्डर कन्फर्म{credit_hi}</b>\n"
            f"<b>{sku_hi}</b> · {cases} केस ({_rupees(amount_paise)})\n"
            f"पूल प्रगति: <b>{pool.committed_cases}/{pool.target_cases}</b> केस ({pool.area_name})"
        )
        en = (
            f"🛒 <b>Order Committed{credit_en}</b>\n"
            f"<b>{sku_en}</b> · {cases} cases ({_rupees(amount_paise)})\n"
            f"Pool progress: <b>{pool.committed_cases}/{pool.target_cases}</b> cases ({pool.area_name})"
        )
        subs = await _recipients(session, roles=("ops",), merchant_ids=[merchant.id])
        await _broadcast(subs, hi, en)
    except Exception as e:  # noqa: BLE001
        log.warning("notify_pool_joined error: %s", e)


async def notify_pool_funded(session: AsyncSession, pool: Pool, merchant_ids: list[uuid.UUID]) -> None:
    if not enabled():
        return
    try:
        st = await cache.static(session)
        sku = st.skus.get(pool.sku_id)
        dist = st.distributors.get(pool.distributor_id)
        sku_en = sku.name if sku else "Stock"
        sku_hi = sku.name_hi if sku else "माल"
        dist_name = dist.name if dist else "Distributor"
        disc = pool.disc_bps / 100
        hi = (
            f"🎉 <b>पूल भर गया! ({pool.target_cases}/{pool.target_cases} केस)</b>\n"
            f"<b>{sku_hi}</b> · {disc:.0f}% थोक छूट अनलॉक!\n"
            f"डिस्ट्रीब्यूटर: <b>{dist_name}</b>\n"
            f"एस्क्रो सुरक्षित है — डिलीवरी पर QR स्कैन करें।"
        )
        en = (
            f"🎉 <b>Pool Funded! ({pool.target_cases}/{pool.target_cases} cases)</b>\n"
            f"<b>{sku_en}</b> · {disc:.0f}% bulk slab unlocked!\n"
            f"Distributor: <b>{dist_name}</b>\n"
            f"Escrow locked — scan Delivery QR on arrival."
        )
        subs = await _recipients(
            session, roles=("ops", "customer"), merchant_ids=merchant_ids, distributor_id=pool.distributor_id
        )
        await _broadcast(subs, hi, en)
    except Exception as e:  # noqa: BLE001
        log.warning("notify_pool_funded error: %s", e)


async def notify_pool_failed(session: AsyncSession, pool: Pool, merchant_ids: list[uuid.UUID]) -> None:
    if not enabled():
        return
    try:
        st = await cache.static(session)
        sku = st.skus.get(pool.sku_id)
        sku_en = sku.name if sku else "Stock"
        sku_hi = sku.name_hi if sku else "माल"
        hi = (
            f"↩️ <b>पूल रद्द — पूरा रिफंड जारी</b>\n"
            f"<b>{sku_hi}</b> ({pool.area_name}) समय सीमा में पूरा नहीं हुआ।\n"
            f"सभी दुकानदारों का पैसा वापस कर दिया गया है।"
        )
        en = (
            f"↩️ <b>Pool Expired — Full Refund Issued</b>\n"
            f"<b>{sku_en}</b> ({pool.area_name}) did not reach target in time.\n"
            f"All committed funds have been refunded in full."
        )
        subs = await _recipients(session, roles=("ops",), merchant_ids=merchant_ids)
        await _broadcast(subs, hi, en)
    except Exception as e:  # noqa: BLE001
        log.warning("notify_pool_failed error: %s", e)


async def notify_delivery_confirmed(
    session: AsyncSession,
    pool: Pool,
    merchant: Merchant,
    payout_paise: int,
    fee_paise: int,
    trust_score: int,
    delta: int,
) -> None:
    if not enabled():
        return
    try:
        st = await cache.static(session)
        sku = st.skus.get(pool.sku_id)
        sku_en = sku.name if sku else "Stock"
        sku_hi = sku.name_hi if sku else "माल"
        sign = f"+{delta}" if delta >= 0 else str(delta)
        hi = (
            f"✅ <b>डिलीवरी कन्फर्म & पेमेंट रिलीज़</b>\n"
            f"दुकान: <b>{merchant.name}</b> · {sku_hi}\n"
            f"डिस्ट्रीब्यूटर पेआउट: <b>{_rupees(payout_paise)}</b> (Paytm शुल्क {_rupees(fee_paise)})\n"
            f"⭐ ट्रस्ट स्कोर: <b>{trust_score}</b> ({sign})"
        )
        en = (
            f"✅ <b>Delivery Confirmed & Escrow Released</b>\n"
            f"Shop: <b>{merchant.name}</b> · {sku_en}\n"
            f"Distributor payout: <b>{_rupees(payout_paise)}</b> (Paytm fee {_rupees(fee_paise)})\n"
            f"⭐ Trust Score: <b>{trust_score}</b> ({sign})"
        )
        subs = await _recipients(
            session, roles=("ops", "customer"), merchant_ids=[merchant.id], distributor_id=pool.distributor_id
        )
        await _broadcast(subs, hi, en)
    except Exception as e:  # noqa: BLE001
        log.warning("notify_delivery_confirmed error: %s", e)


# ------------------------------------------------------------------ polling loop
async def poll_loop() -> None:
    if not enabled() or not settings.telegram_polling:
        return
    # Clear any stale webhook so getUpdates works cleanly
    await _call("deleteWebhook", {"drop_pending_updates": False})
    offset = 0
    log.info("Telegram polling started for @%s", bot_username())
    while True:
        try:
            updates = await _call(
                "getUpdates",
                {"offset": offset, "timeout": 25, "allowed_updates": ["message", "callback_query"]},
                timeout=35.0,
            )
            if updates:
                async with SessionLocal() as session:
                    for u in updates:
                        offset = max(offset, int(u["update_id"]) + 1)
                        try:
                            await handle_update(session, u)
                        except Exception as e:  # noqa: BLE001
                            log.warning("Telegram update error: %s", e)
        except asyncio.CancelledError:
            raise
        except Exception as e:  # noqa: BLE001
            log.warning("Telegram poll_loop error: %s", e)
            await asyncio.sleep(3)
