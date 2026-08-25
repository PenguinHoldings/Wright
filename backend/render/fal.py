"""The Render stage (Stage 4) — a photoreal projection of the live scene state.

This is the ONLY place an expensive generative model is used. It is stateless and never
iterates on its own output: each render begins from a fresh, faithful description of the
current scene + the active Style Profile, so drift is impossible by construction.

Two paths behind one contract (W5):

- `render_from_viewport` — the real one. The viewport capture is the *structure*: the
  model is told to keep the geometry, camera and furniture placement exactly and only
  change how the room is lit and materialised. Reference images ride along as look
  guidance. Nothing about the room is invented, because the room is already in the input.
- `render_scene` — text-only, kept as the fallback for when there is no capture. It draws
  the room from a description, so it will not match the built geometry. Never prefer it
  when an image exists.
"""
import os

import fal_client

# Config, not constants — a deploy can retarget models without a code change.
RENDER_MODEL = os.environ.get("FAL_RENDER_MODEL", "fal-ai/flux/dev")
EDIT_MODEL = os.environ.get("FAL_EDIT_MODEL", "fal-ai/nano-banana-2/edit")

# The whole point of the image-to-image path: the capture is load-bearing structure, not a
# suggestion. Said plainly and up front, because a model that "improves" the layout has
# broken the product — the render must show the apartment that was actually specified and
# priced, or the bill underneath it is a lie.
_STRUCTURE_RULE = (
    "The first image is a 3D viewport capture of an apartment interior that has already "
    "been designed. Re-render it as a photograph. Keep the camera, the perspective, the "
    "room geometry, the window and door positions, and the position, orientation and "
    "identity of every piece of furniture EXACTLY as they are in that image. Do not add, "
    "remove, move, resize or restyle any furniture. Do not change the layout. "
    "Change only what a camera would change: lighting, shadows, material and texture "
    "realism, surface imperfection, depth of field."
)


def render_from_viewport(
    description: str,
    image_url: str,
    profile: dict,
    reference_urls: list[str] | None = None,
    view_hint: str | None = None,
) -> str:
    """Image-to-image: the viewport capture is the base, references are look guidance."""
    refs = (reference_urls or [])[:3]
    parts = [
        _STRUCTURE_RULE,
        f"The room: {description}",
        f"Target look: {profile['render_style_prompt']}.",
    ]
    if view_hint:
        parts.append(view_hint)
    if refs:
        parts.append(
            f"The remaining {len(refs)} image(s) are style references — take materials, "
            "colour and mood cues from them only. They do NOT describe this room's layout."
        )
    # "Photorealistic architectural render" reliably produces an architectural RENDER —
    # clean, evenly lit, plastic. The way out is to stop describing the output as a render
    # at all and describe the camera that took it: a real photograph has a lens, an
    # exposure, and imperfections, and naming those is what pushes it off the CG look.
    parts.append(
        "Output: a photograph of this room, taken on a full-frame camera with a 24mm lens "
        "at f/4. Directional daylight through the windows with visible falloff into the "
        "room, warm bounce off the floor, soft contact shadows under every object. "
        "Real material detail: fabric weave and slight slouch in upholstery, grain and "
        "subtle sheen variation in the timber, faint unevenness in the plaster. "
        "Slight lens vignetting and a natural, slightly imperfect white balance. "
        "It must look like an interior photograph a person took, NOT a 3D render, NOT an "
        "architectural visualisation, NOT CGI — no perfectly even lighting, no plastic "
        "surfaces, no artificial cleanliness. "
        "No text, no labels, no watermarks, no floor plan, no collage."
    )

    result = fal_client.subscribe(
        EDIT_MODEL,
        arguments={
            "prompt": " ".join(parts),
            # Order matters: the capture must be first — the structure rule refers to it.
            "image_urls": [image_url, *refs],
            "num_images": 1,
            "aspect_ratio": "16:9",
            "resolution": "2K",
            "output_format": "jpeg",
        },
    )
    return result["images"][0]["url"]


def render_scene(description: str, profile: dict, view_hint: str | None = None) -> str:
    prompt = (
        f"Photorealistic interior render. {description} "
        f"{profile['render_style_prompt']}. "
        f"{view_hint or ''} "
        f"Professional architectural photography, magazine quality, natural materials, "
        f"realistic global illumination. No text, no labels, no watermarks."
    )
    result = fal_client.subscribe(
        RENDER_MODEL,
        arguments={"prompt": prompt, "image_size": "landscape_16_9", "num_images": 1},
    )
    return result["images"][0]["url"]
