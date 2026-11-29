"""Groq through its OpenAI-compatible API. Everything here is optional: callers fall back to templates."""

from __future__ import annotations

import base64
import json
import logging
import re

from ..core.config import settings

log = logging.getLogger("mohalla.llm")
_client = None


def client():
    global _client
    if not settings.llm_enabled:
        return None
    if _client is None:
        from openai import AsyncOpenAI

        _client = AsyncOpenAI(api_key=settings.groq_api_key, base_url=settings.groq_base_url,
                              timeout=settings.llm_timeout_seconds, max_retries=1)
    return _client


def _extract_json(text: str) -> dict | None:
    m = re.search(r"\{.*\}", text or "", re.S)
    if not m:
        return None
    try:
        return json.loads(m.group(0))
    except ValueError:
        return None


async def chat_json(system: str, user: str, max_tokens: int = 600, timeout: float | None = None) -> dict | None:
    """JSON-only completion. Tries Groq JSON mode, then plain text + extraction.
    `timeout` overrides LLM_TIMEOUT_SECONDS for background work that can afford to wait."""
    c = client()
    if c is None:
        return None
    if timeout is not None:
        c = c.with_options(timeout=timeout)
    msgs = [{"role": "system", "content": system + " Output only the JSON object."}, {"role": "user", "content": user}]
    for kwargs in ({"response_format": {"type": "json_object"}}, {}):
        try:
            r = await c.chat.completions.create(model=settings.groq_model_agent, temperature=0.3,
                                                max_tokens=max_tokens, messages=msgs,
                                                extra_body={"reasoning_effort": "low"}, **kwargs)
            out = _extract_json(r.choices[0].message.content or "")
            if out:
                return out
        except Exception as e:  # noqa: BLE001 - any LLM failure means "use the template"
            log.warning("LLM json call failed: %s", e)
    return None


_SYMBOLS = re.compile("[←-􏿿]")


def clean_speech(text: str) -> str:
    """Drop emojis/symbols that text-to-speech would read out; keep Devanagari, Latin and ₹."""
    return re.sub(r"\s{2,}", " ", _SYMBOLS.sub("", text or "")).strip()


async def transcribe(audio: bytes, filename: str, content_type: str | None, lang: str = "hi") -> str | None:
    c = client()
    if c is None:
        return None
    try:
        r = await c.audio.transcriptions.create(model=settings.groq_model_stt,
                                                file=(filename or "audio.webm", audio, content_type or "audio/webm"),
                                                language=lang if lang in ("hi", "en") else "hi")
        return (r.text or "").strip()
    except Exception as e:  # noqa: BLE001
        log.warning("STT failed: %s", e)
        return None


async def vision_json(
    system: str,
    user: str,
    image_bytes: bytes,
    content_type: str = "image/jpeg",
    max_tokens: int = 900,
) -> dict | None:
    """Multimodal vision JSON extraction via Groq (tries configured vision model, then llama-4-scout fallback)."""
    c = client()
    if c is None:
        return None
    b64 = base64.b64encode(image_bytes).decode("ascii")
    mime = content_type if content_type and content_type.startswith("image/") else "image/jpeg"
    data_url = f"data:{mime};base64,{b64}"
    msgs = [
        {"role": "system", "content": system + " Output only a valid JSON object."},
        {
            "role": "user",
            "content": [
                {"type": "text", "text": user},
                {"type": "image_url", "image_url": {"url": data_url}},
            ],
        },
    ]
    models_to_try = []
    for m in (settings.groq_model_vision, "meta-llama/llama-4-scout-17b-16e-instruct"):
        if m and m not in models_to_try:
            models_to_try.append(m)
    for model in models_to_try:
        try:
            r = await c.chat.completions.create(
                model=model,
                temperature=0.1,
                max_tokens=max_tokens,
                messages=msgs,
            )
            out = _extract_json(r.choices[0].message.content or "")
            if out:
                return out
        except Exception as e:  # noqa: BLE001
            log.warning("Vision call (%s) failed: %s", model, e)
    return None
