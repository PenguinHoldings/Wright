"""The Render stage (Stage 4) — a photoreal projection of the live scene state.

This is the ONLY place an expensive generative model is used. It is stateless and never
iterates on its own output: each render begins from a fresh, faithful description of the
current scene + the active Style Profile, so drift is impossible by construction.
"""
import fal_client

RENDER_MODEL = "fal-ai/flux/dev"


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
