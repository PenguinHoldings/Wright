"""A reference image must keep working after the turn it arrived on.

The client keeps image turns as multimodal content parts so a pinned reference anchors the
whole session. That makes a later, text-only turn still image-bearing -- and routing on the
current turn's attachments alone sent it to the text-only default, which cannot read them.
"""
from routes.chat import _history_has_images, _fitout


TEXT = [{"role": "user", "content": "add a sofa"}]
WITH_IMAGE = [
    {"role": "user", "content": [
        {"type": "text", "text": "like this"},
        {"type": "image_url", "image_url": {"url": "https://x/1.png"}},
    ]},
    {"role": "assistant", "content": "placed a sofa"},
    {"role": "user", "content": "now a coffee table"},
]


def test_plain_text_history_needs_no_vision_model():
    assert not _history_has_images(TEXT)
    assert not _history_has_images([])


def test_an_earlier_image_turn_is_detected():
    assert _history_has_images(WITH_IMAGE)


def test_a_text_part_alone_is_not_an_image():
    assert not _history_has_images([{"role": "user", "content": [{"type": "text", "text": "hi"}]}])


def test_malformed_content_does_not_raise():
    for bad in ([{"role": "user", "content": None}], [{"role": "user"}], [{"role": "user", "content": [None, 3]}]):
        assert not _history_has_images(bad)


def test_fitout_detection_still_reads_multimodal_turns():
    # _fitout concatenates text parts; an image turn must not blind it to the words.
    msgs = [{"role": "user", "content": [
        {"type": "text", "text": "add power sockets to the living room"},
        {"type": "image_url", "image_url": {"url": "https://x/1.png"}},
    ]}]
    assert _fitout(msgs)


class _Res:
    """Stand-in resolver that just records what model it was pointed at."""
    def __init__(self, model="default/model"):
        self.model = model


class _Req:
    def __init__(self, messages, attached=(), model=None):
        self.messages = messages
        self.attached_ref_urls = list(attached)
        self.model = model


def test_no_rerouting_when_the_default_is_multimodal(monkeypatch):
    # VISION_MODEL is empty by default because the default model reads images itself. The
    # session must then stay on ONE model start to finish -- switching mid-conversation was
    # what put every reference-led turn on a model that scored 0/2 on the co-edit check.
    import routes.chat as chat

    monkeypatch.setattr(chat, "VISION_MODEL", "")
    r = _Res()
    chat._prepare(_Req(TEXT, attached=["https://x/1.png"]), r, "openrouter")
    assert r.model == "default/model"

    r2 = _Res()
    chat._prepare(_Req(WITH_IMAGE), r2, "openrouter")
    assert r2.model == "default/model"


def test_an_image_turn_routes_when_a_vision_fallback_is_configured(monkeypatch):
    # Someone pinning a text-only default can still set VISION_MODEL to keep images working.
    import routes.chat as chat

    monkeypatch.setattr(chat, "VISION_MODEL", "some/vision-model")
    r = _Res()
    chat._prepare(_Req(TEXT, attached=["https://x/1.png"]), r, "openrouter")
    assert r.model == "some/vision-model"


def test_history_images_route_a_text_turn_when_configured(monkeypatch):
    import routes.chat as chat

    monkeypatch.setattr(chat, "VISION_MODEL", "some/vision-model")
    r = _Res()
    chat._prepare(_Req(WITH_IMAGE), r, "openrouter")
    assert r.model == "some/vision-model"


def test_an_explicitly_chosen_model_is_not_overridden(monkeypatch):
    # The UI picker (and the eval harness) must win: silently rerouting made it impossible to
    # judge a multimodal model on the very turns that need one.
    import routes.chat as chat

    monkeypatch.setattr(chat, "VISION_MODEL", "some/vision-model")
    r = _Res(model="qwen/qwen3.7-flash")
    chat._prepare(_Req(WITH_IMAGE, attached=["https://x/1.png"], model="qwen/qwen3.7-flash"), r, "openrouter")
    assert r.model == "qwen/qwen3.7-flash"


def test_a_plain_text_turn_keeps_the_default_model():
    from routes.chat import _prepare

    r = _Res()
    _prepare(_Req(TEXT), r, "openrouter")
    assert r.model == "default/model"
