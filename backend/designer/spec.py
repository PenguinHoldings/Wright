"""The room designer's model call: a prompt (and product photographs) in, one JSON object out.

The browser runs the designer (engine/src/agent/designer.ts): it builds every prompt, searches the
catalogue and lays the room out; this only reaches a model. Providers, in order:
- OpenRouter, when OPENROUTER_API_KEY is set (the product);
- the owner's Claude subscription through `claude -p`, when DEV_LLM=claude (local development, no spend);
- none: returns None, and the app designs a plain stand-in room in the browser.
"""
from __future__ import annotations

import json
import logging
import os
import re
import shutil
import subprocess
from urllib.parse import quote, urlsplit, urlunsplit

import httpx

from resolver.errors import ResolverFailure, classify_resolver_error, provider_status_failure

log = logging.getLogger("wright.designer")

OPENROUTER_BASE = "https://openrouter.ai/api/v1"
# Statuses that mean "this request" (not the key, credit or rate): with photographs attached, the
# commonest cause is one photograph the provider can't fetch or read.
REQUEST_REFUSED = {400, 413, 415, 422}


def _clean_url(url: str) -> str:
    """A photograph's address as a valid URL: shops publish names with spaces and "×" in them."""
    parts = urlsplit(url)
    return urlunsplit((parts.scheme, parts.netloc, quote(parts.path, safe="/%:@-._~!$&'()*+,;="), quote(parts.query, safe="=&%:@-._~!$'()*+,;/?"), ""))
DEFAULT_MODEL = "anthropic/claude-sonnet-4.5"


def provider() -> str | None:
    if os.environ.get("OPENROUTER_API_KEY"):
        return "openrouter"
    if os.environ.get("DEV_LLM") == "claude" and shutil.which("claude"):
        return "claude-cli"
    return None


def _instructions(prompt: str, schema: dict) -> str:
    return f"{prompt}\n\nReply with ONLY one JSON object matching this JSON Schema (no prose, no code fences):\n{json.dumps(schema)}"


def _parse(text: str) -> dict:
    """The JSON object in a model's reply, fences and stray prose aside."""
    t = text.strip()
    m = re.search(r"```(?:json)?\s*(\{.*\})\s*```", t, re.S)
    if m:
        t = m.group(1)
    start, end = t.find("{"), t.rfind("}")
    if start < 0 or end < start:
        raise ValueError("the model's reply holds no JSON object")
    body = t[start : end + 1]
    try:
        return json.loads(body)
    except json.JSONDecodeError:
        # The commonest slip in a long answer: a trailing comma before a closing bracket.
        return json.loads(re.sub(r",(\s*[}\]])", r"\1", body))


def _openrouter(prompt: str, schema: dict, images: list[str]) -> dict:
    model = os.environ.get("DESIGNER_SPEC_MODEL") or DEFAULT_MODEL
    content = [{"type": "image_url", "image_url": {"url": _clean_url(url)}} for url in images[:60]]
    content.append({"type": "text", "text": _instructions(prompt, schema)})
    # usage.include asks OpenRouter for the call's cost in dollars beside the token counts.
    payload = {"model": model, "messages": [{"role": "user", "content": content}], "temperature": 0.4, "max_tokens": 8000, "usage": {"include": True}}
    headers = {"Authorization": f"Bearer {os.environ['OPENROUTER_API_KEY']}", "Content-Type": "application/json", "X-Title": "Wright"}
    try:
        with httpx.Client(timeout=240) as client:
            resp = client.post(f"{OPENROUTER_BASE}/chat/completions", json=payload, headers=headers)
        if not resp.is_success:
            # The provider's own words go to the server log (never to the visitor): without them a
            # refusal can't be diagnosed from the deployment.
            log.warning("openrouter %s for %s (%d images): %s", resp.status_code, model, len(images), resp.text[:800])
            raise provider_status_failure(resp.status_code, body=resp.text)
        data = resp.json()
    except ResolverFailure:
        raise
    except Exception as exc:  # noqa: BLE001 — provider boundary
        raise classify_resolver_error(exc) from exc
    text = ((data.get("choices") or [{}])[0].get("message") or {}).get("content") or ""
    return {"json": _parse(text), "model": model, "usage": data.get("usage")}


def _claude_cli(prompt: str, schema: dict, images: list[str]) -> dict:
    """Local development only: the owner's subscription, text only (photographs are left out)."""
    model = os.environ.get("CLAUDE_MODEL", "sonnet")
    out = subprocess.run(
        [shutil.which("claude") or "claude", "-p", "--model", model, "--output-format", "json",
         "--system-prompt", "You answer with one JSON object and nothing else.",
         "--disallowedTools", "Bash,Edit,Write,Read,Glob,Grep,WebFetch,WebSearch,Task,NotebookEdit", "--no-session-persistence"],
        input=_instructions(prompt, schema), capture_output=True, text=True, encoding="utf-8", timeout=600,
    )
    if out.returncode != 0:
        raise RuntimeError(f"claude -p failed: {out.stderr[-400:]}")
    result = json.loads(out.stdout)
    return {"json": _parse(result.get("result", "")), "model": f"claude-cli:{model}", "usage": result.get("usage")}


def ask(prompt: str, schema: dict, images: list[str]) -> dict | None:
    """{"json": {...}, "model": str, "usage": ...}, or None when there is no model to ask."""
    p = provider()
    if p is None:
        return None
    call = _openrouter if p == "openrouter" else _claude_cli
    try:
        return call(prompt, schema, images)
    except ResolverFailure as failure:
        # A request refused with photographs attached is tried once without them: the designer then
        # chooses from the products' names and descriptions, and the room still gets designed.
        if images and failure.status_code in REQUEST_REFUSED:
            log.warning("designer: retrying without %d photographs after a %s", len(images), failure.status_code)
            return ask(prompt, schema, [])
        raise
    except (ValueError, json.JSONDecodeError):
        # An answer that isn't readable JSON: ask once more, saying so.
        return call(f"{prompt}\n\nYour last answer was not valid JSON. Answer again with one valid JSON object.", schema, images)
