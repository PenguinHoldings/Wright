"""Job handlers — the actual work each job kind performs. Kept separate from jobs.py so the
worker/registry has no dependency on FAL/render internals (and no import cycle). Imported once
at app startup to register the handlers.

Handlers are pure functions of `params` returning a result dict; the job runner records
status and usage around them. Output that comes back on an ephemeral FAL URL is copied into
our own storage here (the copy-on-completion blocker) before the URL is stored on the job.
"""
from config import get_profile
from jobs import handler
from storage import persist_external_url


@handler("render")
def run_render(params: dict) -> dict:
    import os

    description = params["description"]
    if params.get("render_style"):
        profile = {"id": params.get("look_id") or "look", "render_style_prompt": params["render_style"]}
    else:
        profile = get_profile(params.get("profile_id", "japandi"))

    # No FAL key (dev/CI): the honest result is the 3D capture itself, labelled as such.
    if not os.environ.get("FAL_KEY"):
        if not params.get("viewport_image_url"):
            raise RuntimeError("photoreal rendering is not configured")
        return {"image_url": params["viewport_image_url"], "mode": "capture", "profile_id": profile["id"],
                "note": "Photoreal rendering is not configured; this is the 3D capture."}

    from render.fal import render_from_viewport, render_scene
    view_hint = params.get("view_hint")

    if params.get("viewport_image_url"):
        url = render_from_viewport(
            description,
            params["viewport_image_url"],
            profile,
            params.get("reference_urls") or [],
            view_hint,
        )
        mode = "viewport"
    else:
        url = render_scene(description, profile, view_hint)
        mode = "text"

    # FAL URLs expire — copy off the ephemeral host before we hand the URL back / store it.
    durable = persist_external_url(url, key_prefix="renders")
    return {"image_url": durable, "source_url": url, "mode": mode, "profile_id": profile["id"]}
