"""Provider failures are classified into safe, user-presentable messages."""
import httpx
import pytest

from designer import llm
from designer.prompt import DesignerPrompt
from resolver.errors import ResolverFailure, classify_resolver_error


def test_socket_permission_error_is_classified_through_nested_os_cause():
    request = httpx.Request("POST", "https://openrouter.ai/api/v1/chat/completions")
    error = httpx.ConnectError("All connection attempts failed", request=request)
    error.__cause__ = PermissionError(10013, "socket forbidden")
    failure = classify_resolver_error(error)
    assert failure.code == "network_permission"
    assert "socket forbidden" not in failure.detail


def test_designer_boundary_maps_connect_error(monkeypatch):
    class _Client:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, *args, **kwargs):
            raise httpx.ConnectError("[WinError 10013] socket forbidden", request=httpx.Request("POST", "https://openrouter.ai"))

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(httpx, "Client", _Client)
    with pytest.raises(ResolverFailure) as raised:
        llm.run_round([{"role": "user", "content": "hi"}], DesignerPrompt(stable="s", volatile="v"))
    assert raised.value.code == "network_permission"
    assert "socket forbidden" not in str(raised.value)


def test_raw_provider_failure_falls_back_to_a_generic_safe_message():
    failure = classify_resolver_error(RuntimeError("provider payload includes sk-secret and SQL"))
    assert failure.code == "provider_error"
    assert "sk-secret" not in failure.detail


def test_missing_key_is_a_safe_configuration_failure(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    with pytest.raises(ResolverFailure) as raised:
        llm.run_round([{"role": "user", "content": "hi"}], DesignerPrompt(stable="s", volatile="v"))
    assert raised.value.code == "provider_config"
    assert "OPENROUTER_API_KEY" not in raised.value.detail
