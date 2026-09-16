"""Validate the committed Render Blueprint contract without external dependencies.

The repository intentionally does not make PyYAML a runtime dependency.  Render's
blueprint is a small, regular YAML subset, so this validator parses that subset
strictly and then enforces the Pascal web/API topology and environment contract.

The release proof runner calls this script before building anything.  Output is
JSON and contains only public configuration names/values; secret fields must be
represented by ``sync: false`` and are never printed.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any


class BlueprintError(ValueError):
    pass


def strip_comment(value: str) -> str:
    """Strip a YAML comment outside quoted strings."""

    quote: str | None = None
    escaped = False
    for index, char in enumerate(value):
        if quote == '"' and char == "\\" and not escaped:
            escaped = True
            continue
        if quote and char == quote and not escaped:
            quote = None
        elif not quote and char in {'"', "'"}:
            quote = char
        elif char == "#" and not quote and (index == 0 or value[index - 1].isspace()):
            return value[:index].rstrip()
        escaped = False
    return value.rstrip()


def scalar(raw: str, line_number: int) -> Any:
    raw = strip_comment(raw).strip()
    if not raw:
        return None
    if raw in {"true", "True", "TRUE"}:
        return True
    if raw in {"false", "False", "FALSE"}:
        return False
    if raw in {"null", "Null", "NULL", "~"}:
        return None
    if len(raw) >= 2 and raw[0] == raw[-1] and raw[0] in {'"', "'"}:
        if raw[0] == '"':
            try:
                return json.loads(raw)
            except json.JSONDecodeError as error:
                raise BlueprintError(f"line {line_number}: invalid quoted scalar") from error
        return raw[1:-1].replace("''", "'")
    if raw.startswith("[") or raw.startswith("{"):
        raise BlueprintError(f"line {line_number}: inline collections are not supported")
    return raw


def key_value(text: str, line_number: int) -> tuple[str, Any]:
    if ":" not in text:
        raise BlueprintError(f"line {line_number}: expected key: value")
    key, raw = text.split(":", 1)
    key = key.strip()
    if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_-]*", key):
        raise BlueprintError(f"line {line_number}: invalid key {key!r}")
    return key, scalar(raw, line_number)


def parse_subset(path: Path) -> dict[str, Any]:
    lines = path.read_text(encoding="utf-8-sig").splitlines()
    services: list[dict[str, Any]] = []
    root_seen = False
    service: dict[str, Any] | None = None
    env: dict[str, Any] | None = None
    section: str | None = None

    for line_number, raw_line in enumerate(lines, 1):
        if "\t" in raw_line:
            raise BlueprintError(f"line {line_number}: tabs are not valid indentation")
        if not raw_line.strip() or raw_line.lstrip().startswith("#"):
            continue
        indent = len(raw_line) - len(raw_line.lstrip(" "))
        text = strip_comment(raw_line[indent:]).strip()
        if not text:
            continue

        if indent == 0:
            if text != "services:":
                raise BlueprintError(f"line {line_number}: only services: is allowed at root")
            if root_seen:
                raise BlueprintError(f"line {line_number}: duplicate services key")
            root_seen = True
            section = "services"
            continue

        if not root_seen:
            raise BlueprintError(f"line {line_number}: content appears before services:")

        if indent == 2 and text.startswith("- "):
            if text == "-":
                raise BlueprintError(f"line {line_number}: empty service entry")
            key, value = key_value(text[2:].strip(), line_number)
            service = {key: value, "envVars": []}
            services.append(service)
            env = None
            section = "services"
            continue

        if service is None:
            raise BlueprintError(f"line {line_number}: service entry must start at indent 2")

        if indent == 4:
            if text == "envVars:":
                section = "envVars"
                env = None
                continue
            if section == "envVars":
                raise BlueprintError(f"line {line_number}: service field after envVars")
            key, value = key_value(text, line_number)
            if key in service:
                raise BlueprintError(f"line {line_number}: duplicate service key {key!r}")
            service[key] = value
            continue

        if indent == 6 and text.startswith("- ") and section == "envVars":
            key, value = key_value(text[2:].strip(), line_number)
            if key != "key":
                raise BlueprintError(f"line {line_number}: env var entry must start with key:")
            env = {"key": value}
            service["envVars"].append(env)
            continue

        if indent == 8 and section == "envVars" and env is not None:
            key, value = key_value(text, line_number)
            if key in env:
                raise BlueprintError(f"line {line_number}: duplicate env var field {key!r}")
            env[key] = value
            continue

        raise BlueprintError(f"line {line_number}: unexpected indentation or YAML shape")

    if not root_seen:
        raise BlueprintError("missing services:")
    if not services:
        raise BlueprintError("services must contain at least one entry")
    return {"services": services}


def require(condition: bool, message: str) -> None:
    if not condition:
        raise BlueprintError(message)


def env_map(service: dict[str, Any]) -> dict[str, dict[str, Any]]:
    entries = service.get("envVars")
    require(isinstance(entries, list), f"{service.get('name', '<unnamed>')}: envVars must be a list")
    result: dict[str, dict[str, Any]] = {}
    for entry in entries:
        require(isinstance(entry, dict), "envVars entries must be maps")
        name = entry.get("key")
        require(isinstance(name, str) and name, "every env var needs a non-empty key")
        require(name not in result, f"{service.get('name', '<unnamed>')}: duplicate env var {name}")
        result[name] = entry
    return result


def validate(data: dict[str, Any]) -> dict[str, Any]:
    services = data.get("services")
    require(isinstance(services, list) and len(services) == 2, "expected exactly two services")
    by_name: dict[str, dict[str, Any]] = {}
    for service in services:
        require(isinstance(service, dict), "service entries must be maps")
        name = service.get("name")
        require(isinstance(name, str) and name, "every service needs a name")
        require(name not in by_name, f"duplicate service name {name}")
        by_name[name] = service
        for field in ("type", "runtime", "plan", "healthCheckPath"):
            require(field in service, f"{name}: missing {field}")
        require(service["type"] == "web", f"{name}: type must be web")
        require(service["runtime"] == "docker", f"{name}: runtime must be docker")
        require(service["plan"] == "starter", f"{name}: plan must be starter")
        rendered = json.dumps(service, sort_keys=True).lower()
        require("deepseek" not in rendered, f"{name}: legacy DeepSeek configuration is forbidden")
        require("cloudflare" not in rendered, f"{name}: legacy Cloudflare runtime is forbidden")

    require(set(by_name) == {"wright-web", "wright-api"}, "services must be wright-web and wright-api")
    web = by_name["wright-web"]
    api = by_name["wright-api"]
    require(web.get("dockerfilePath") == "./pascal-experiment/Dockerfile", "wright-web: wrong dockerfilePath")
    require(web.get("dockerContext") == "./pascal-experiment", "wright-web: wrong dockerContext")
    require("rootDir" not in web, "wright-web: rootDir must be omitted when context is explicit")
    require(web.get("healthCheckPath") == "/health", "wright-web: healthCheckPath must be /health")
    require(api.get("rootDir") == "backend", "wright-api: rootDir must be backend")
    require(api.get("dockerfilePath") == "./Dockerfile", "wright-api: wrong dockerfilePath")
    require("dockerContext" not in api, "wright-api: dockerContext must be omitted with rootDir")
    require(api.get("healthCheckPath") == "/api/health", "wright-api: healthCheckPath must be /api/health")

    web_env = env_map(web)
    api_env = env_map(api)
    web_sync = {
        "WRIGHT_API_ORIGIN",
        "NEXT_PUBLIC_SUPABASE_URL",
        "NEXT_PUBLIC_SUPABASE_ANON_KEY",
        "NEXT_PUBLIC_OPENROUTER_MODEL",
    }
    for key in web_sync:
        require(web_env.get(key, {}).get("sync") is False, f"wright-web: {key} must be sync: false")
    for key in ("NEXT_PUBLIC_ASSET_BASE_URL", "NEXT_PUBLIC_TEXTURE_BASE_URL", "R2_PUBLIC_BASE_URL"):
        entry = web_env.get(key)
        require(entry is not None and isinstance(entry.get("value"), str), f"wright-web: {key} needs a public value")
        value = entry["value"].rstrip("/")
        require(value.startswith("https://"), f"wright-web: {key} must use HTTPS")
        require("localhost" not in value.lower() and "127.0.0.1" not in value, f"wright-web: {key} cannot be local")
    require(
        web_env["NEXT_PUBLIC_ASSET_BASE_URL"]["value"].rstrip("/")
        == web_env["NEXT_PUBLIC_TEXTURE_BASE_URL"]["value"].rstrip("/"),
        "wright-web: asset and texture bases must be the same R2 host",
    )
    require(web_env["R2_PUBLIC_BASE_URL"]["value"].rstrip("/") == web_env["NEXT_PUBLIC_ASSET_BASE_URL"]["value"].rstrip("/"), "wright-web: R2 and public asset bases must match")

    require(api.get("envVars"), "wright-api: envVars are required")
    require(api_env.get("APP_ENV", {}).get("value") == "production", "wright-api: APP_ENV must be production")
    require(api_env.get("LLM_PROVIDER", {}).get("value") == "openrouter", "wright-api: LLM_PROVIDER must be openrouter")
    require(api_env.get("SHARE_LINK_TTL_SECONDS", {}).get("value") == "604800", "wright-api: share TTL must be seven days")
    require(api_env.get("PRIVATE_OBJECT_URL_TTL_SECONDS", {}).get("value") == "900", "wright-api: private-object URL TTL must be fifteen minutes")
    for key in (
        "OPENROUTER_MODEL",
        "ALLOWED_ORIGINS",
        "DATABASE_URL",
        "SUPABASE_URL",
        "OPENROUTER_API_KEY",
        "FAL_KEY",
        "GEMINI_API_KEY",
        "R2_BUCKET",
        "R2_ENDPOINT",
        "R2_ACCESS_KEY_ID",
        "R2_SECRET_ACCESS_KEY",
        "R2_PUBLIC_BASE_URL",
    ):
        require(api_env.get(key, {}).get("sync") is False, f"wright-api: {key} must be sync: false")

    return {
        "valid": True,
        "services": [
            {
                "name": name,
                "runtime": by_name[name]["runtime"],
                "plan": by_name[name]["plan"],
                "healthCheckPath": by_name[name]["healthCheckPath"],
                "envVarCount": len(by_name[name]["envVars"]),
            }
            for name in ("wright-web", "wright-api")
        ],
        "secretValuesOmitted": True,
    }


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("usage: validate_render_blueprint.py render.yaml", file=sys.stderr)
        return 2
    path = Path(argv[1]).resolve()
    try:
        result = validate(parse_subset(path))
    except (OSError, BlueprintError) as error:
        print(json.dumps({"valid": False, "error": str(error)}, sort_keys=True))
        return 1
    print(json.dumps(result, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
