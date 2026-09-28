"""Structured (JSON-schema) model calls for the taste intake.

Providers, in order:
- `TASTE_LLM=codex` or `TASTE_LLM=opencode` (development only): the owner's Codex or OpenCode Go
  subscription through its CLI — free, slower (~5-10 s), for testing the real conversation
  locally. Refused when APP_ENV=production.
- OpenRouter when OPENROUTER_API_KEY is set (production): JSON-schema response format.
- Otherwise None: callers fall back to their deterministic stand-in.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import httpx

import config
from resolver.errors import ResolverFailure, classify_resolver_error, provider_status_failure

OPENROUTER_BASE = "https://openrouter.ai/api/v1"
DEFAULT_MODEL = "deepseek/deepseek-v4-flash"


OPENCODE = next((p for p in [str(Path.home() / "AppData/Local/OpenCode/opencode-cli.exe"), shutil.which("opencode")] if p and Path(p).exists()), None)


def provider() -> str | None:
    dev = os.environ.get("TASTE_LLM", "").strip().lower()
    if config.APP_ENV != "production":
        if dev == "codex" and shutil.which("codex"):
            return "codex"
        if dev == "opencode" and OPENCODE:
            return "opencode"
    if os.environ.get("OPENROUTER_API_KEY"):
        return "openrouter"
    return None


def complete_json(system: str, user: str, schema: dict, name: str) -> tuple[dict, str, dict | None]:
    """Return (object matching `schema`, model name, usage). Raises ResolverFailure."""
    which = provider()
    if which == "codex":
        return _codex(system, user, schema), "codex:" + os.environ.get("TASTE_CODEX_MODEL", "gpt-6-astra"), None
    if which == "opencode":
        model = os.environ.get("TASTE_OPENCODE_MODEL", "opencode-go/kimi-k3")
        return _opencode(system, user, schema, model), model, None
    if which == "openrouter":
        return _openrouter(system, user, schema, name)
    raise ResolverFailure("no_provider", "No model configured", status_code=503)


def _openrouter(system: str, user: str, schema: dict, name: str) -> tuple[dict, str, dict | None]:
    model = os.environ.get("TASTE_MODEL") or os.environ.get("DESIGNER_MODEL") or DEFAULT_MODEL
    payload = {
        "model": model,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "response_format": {"type": "json_schema", "json_schema": {"name": name, "strict": True, "schema": schema}},
        "temperature": float(os.environ.get("TASTE_TEMPERATURE", "0.5")),
        "max_tokens": 2048,
    }
    headers = {"Authorization": f"Bearer {os.environ['OPENROUTER_API_KEY']}", "Content-Type": "application/json", "X-Title": "Wright"}
    try:
        with httpx.Client(timeout=60) as client:
            resp = client.post(f"{OPENROUTER_BASE}/chat/completions", json=payload, headers=headers)
        if not resp.is_success:
            raise provider_status_failure(resp.status_code, body=resp.text)
        data = resp.json()
        content = (data.get("choices") or [{}])[0].get("message", {}).get("content") or "{}"
        return json.loads(content), model, data.get("usage")
    except ResolverFailure:
        raise
    except Exception as exc:  # noqa: BLE001 — provider boundary
        raise classify_resolver_error(exc) from exc


def _codex(system: str, user: str, schema: dict) -> dict:
    model = os.environ.get("TASTE_CODEX_MODEL", "gpt-6-astra")
    with tempfile.TemporaryDirectory() as tmp:
        schema_path = Path(tmp) / "schema.json"
        out_path = Path(tmp) / "out.json"
        schema_path.write_text(json.dumps(schema), encoding="utf-8")
        cmd = [shutil.which("codex") or "codex", "exec", "-m", model, "--ignore-user-config", "-c", 'model_reasoning_effort="low"',
               "-s", "read-only", "--ephemeral", "--skip-git-repo-check", "--output-schema", str(schema_path), "-o", str(out_path), "-"]
        prompt = f"{system}\n\n---\n\n{user}\n\nAnswer directly. Do not run any commands."
        try:
            subprocess.run(cmd, input=prompt.encode("utf-8"), capture_output=True, timeout=180, check=False)
            return json.loads(out_path.read_text(encoding="utf-8"))
        except Exception as exc:  # noqa: BLE001 — dev provider boundary
            raise ResolverFailure("codex_failed", "The local Codex model did not answer", status_code=502) from exc


def _opencode(system: str, user: str, schema: dict, model: str) -> dict:
    prompt = (f"{system}\n\n---\n\n{user}\n\nReply with ONLY one JSON object matching this JSON Schema "
              f"(no prose, no code fences, no tools):\n{json.dumps(schema)}")
    try:
        proc = subprocess.run([OPENCODE, "run", "--pure", "-m", model, "--", prompt], stdin=subprocess.DEVNULL, capture_output=True, timeout=90, check=False)
        text = proc.stdout.decode("utf-8", "replace")
        return json.loads(text[text.index("{"): text.rindex("}") + 1])
    except Exception as exc:  # noqa: BLE001 — dev provider boundary
        raise ResolverFailure("opencode_failed", "The local OpenCode model did not answer", status_code=502) from exc
