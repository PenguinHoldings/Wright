import base64
import io
import json
from concurrent.futures import ThreadPoolExecutor
from typing import Literal

import fal_client
import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from huggingface_hub import InferenceClient
from pydantic import BaseModel

# Keep google imports available but optional
try:
    from google import genai
    from google.genai import types as gtypes

    google_client = genai.Client()
    GOOGLE_AVAILABLE = True
except Exception:
    google_client = None
    GOOGLE_AVAILABLE = False

load_dotenv()

app = FastAPI(title="Wright API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

hf_client = InferenceClient()  # reads HF_TOKEN from env

VISION_MODEL = "meta-llama/Llama-3.2-11B-Vision-Instruct"
HF_IMAGE_MODEL = "black-forest-labs/FLUX.1-schnell"


# ── Request models ───────────────────────────────────────────────────────────


class GenerateRequest(BaseModel):
    prompt: str
    reference_image_urls: list[str] = []
    provider: Literal["fal", "huggingface", "google"] = "huggingface"
    style_fragment: str | None = None


class FloorPlanGenerateRequest(BaseModel):
    floor_plan_url: str
    prompt: str
    view_type: Literal["topdown", "room"] = "topdown"
    room_name: str | None = None
    model: Literal["flux-canny", "nano-banana"] = "flux-canny"
    previous_generation_url: str | None = None


class AnalyseRequest(BaseModel):
    reference_image_urls: list[str]


class DisambiguateRequest(BaseModel):
    raw_profile: dict
    answers: dict[str, str]


# ── Routes ───────────────────────────────────────────────────────────────────


@app.get("/api/health")
def health():
    return {"status": "ok", "google_available": GOOGLE_AVAILABLE}


@app.post("/api/generate")
def generate(req: GenerateRequest):
    prompt = req.prompt
    if req.style_fragment:
        prompt = f"{prompt}. {req.style_fragment}"

    if req.provider == "google":
        return _generate_google(prompt)
    if req.provider == "huggingface":
        return _generate_hf(prompt)
    return _generate_fal(prompt, req.reference_image_urls)


@app.post("/api/analyse")
def analyse(req: AnalyseRequest):
    if not req.reference_image_urls:
        return {"profile": None, "questions": []}

    with ThreadPoolExecutor(max_workers=5) as pool:
        per_image = list(pool.map(_extract_style_from_image, req.reference_image_urls))

    return _synthesise_profile(per_image)


@app.post("/api/disambiguate")
def disambiguate(req: DisambiguateRequest):
    return _apply_disambiguation(req.raw_profile, req.answers)


@app.post("/api/upload")
async def upload_image(file: UploadFile = File(...)):
    contents = await file.read()
    url = fal_client.upload(contents, content_type=file.content_type or "image/jpeg")
    return {"url": url}


@app.post("/api/generate-floorplan")
def generate_floorplan(req: FloorPlanGenerateRequest):
    import time
    print(f"[generate-floorplan] START model={req.model} view_type={req.view_type} prompt={req.prompt!r}")
    t0 = time.time()
    try:
        if req.view_type == "topdown":
            if req.model == "nano-banana":
                result = _generate_floorplan_topdown_nano(req.floor_plan_url, req.prompt)
            else:
                result = _generate_floorplan_topdown(req.floor_plan_url, req.prompt)
        else:
            if not req.previous_generation_url:
                raise ValueError("previous_generation_url is required for room view")
            result = _generate_floorplan_room(
                req.floor_plan_url, req.previous_generation_url,
                req.prompt, req.room_name or "room",
            )
        print(f"[generate-floorplan] DONE in {time.time() - t0:.1f}s → {result['image_url'][:60]}...")
        return result
    except Exception as e:
        print(f"[generate-floorplan] ERROR after {time.time() - t0:.1f}s: {e}")
        raise


# ── Generation helpers ───────────────────────────────────────────────────────


def _generate_fal(prompt: str, reference_image_urls: list[str]) -> dict:
    args: dict = {
        "prompt": prompt,
        "image_size": "landscape_16_9",
        "num_images": 1,
    }
    if reference_image_urls:
        args["reference_image_url"] = reference_image_urls[0]
        args["reference_strength"] = 0.65
        model = "fal-ai/flux-general"
    else:
        model = "fal-ai/flux/dev"

    result = fal_client.subscribe(model, arguments=args)
    return {"image_url": result["images"][0]["url"]}


def _generate_floorplan_topdown(floor_plan_url: str, style_prompt: str) -> dict:
    import time
    prompt = (
        f"Professional architectural visualization, ultra-realistic 3D dollhouse cutaway model "
        f"of a residential apartment photographed from above at a 30-degree isometric angle, "
        f"roof completely removed revealing all interior rooms, "
        f"constructed like a real architectural scale model with precise craftsmanship, "
        f"thick solid white plaster walls exactly matching the floor plan geometry with "
        f"correct wall positions wall angles door openings and window placements, "
        f"every single room from the original plan is present with correct proportions and shape, "
        f"no walls removed no rooms merged no layout changes, "
        f"room furnishings by function: "
        f"bedrooms have queen or king bed with crisp white linens plush pillows wooden nightstands and a table lamp, "
        f"living room has an L-shaped sectional sofa round marble coffee table woven area rug and floor-to-ceiling curtains, "
        f"kitchen has white marble countertops wooden cabinetry stainless steel sink and built-in appliances, "
        f"bathrooms have wall-mounted vanity round mirror walk-in rain shower with glass partition and white porcelain toilet, "
        f"dining area has rectangular wooden table with upholstered chairs and pendant light above, "
        f"hallways have console table and wall art, "
        f"terrace and balcony have outdoor lounge chair potted plants and wooden deck flooring, "
        f"{style_prompt}, "
        f"continuous wide-plank light oak hardwood flooring throughout with visible grain, "
        f"warm golden-hour sunlight streaming through windows casting long soft shadows on floors, "
        f"each room lit with warm 3000K ambient glow from recessed ceiling lights, "
        f"materials are photoreal: visible fabric weave on upholstery wood grain on furniture "
        f"grout lines on bathroom tiles brushed metal on fixtures, "
        f"shot on medium format digital camera shallow depth of field subtle vignette, "
        f"Unreal Engine 5 path tracing global illumination subsurface scattering on fabrics, "
        f"absolutely no text no labels no watermarks no annotations no dimensions no arrows"
    )
    print(f"[topdown] Calling fal-ai/flux-pro/v1/canny")
    print(f"[topdown] Prompt: {prompt}")
    t0 = time.time()

    def on_queue_update(update):
        print(f"[topdown] Queue update ({time.time() - t0:.1f}s): {update}")

    result = fal_client.subscribe(
        "fal-ai/flux-pro/v1/canny",
        arguments={
            "prompt": prompt,
            "control_image_url": floor_plan_url,
            "image_size": "landscape_16_9",
            "num_images": 1,
            "num_inference_steps": 50,
            "guidance_scale": 20,
        },
        on_queue_update=on_queue_update,
    )
    print(f"[topdown] fal_client.subscribe returned in {time.time() - t0:.1f}s")
    return {"image_url": result["images"][0]["url"]}


def _generate_floorplan_topdown_nano(floor_plan_url: str, style_prompt: str) -> dict:
    import time
    prompt = (
        f"Transform this 2D floor plan into a photorealistic 3D dollhouse cutaway model "
        f"viewed from above at a 30-degree isometric angle with the roof completely removed. "
        f"Follow the exact layout: keep every wall position, every door opening, every room shape "
        f"and proportion exactly as shown in this floor plan. Do not remove walls, merge rooms, "
        f"or change the layout in any way. "
        f"Furnish each room according to its function: "
        f"bedrooms get a bed with crisp white linens plush pillows and wooden nightstands, "
        f"living rooms get an L-shaped sectional sofa marble coffee table and woven area rug, "
        f"kitchens get white marble countertops wooden cabinetry and stainless steel appliances, "
        f"bathrooms get a wall-mounted vanity rain shower with glass partition and white porcelain toilet, "
        f"dining areas get a rectangular wooden table with upholstered chairs and pendant light, "
        f"terraces get outdoor lounge furniture and potted plants. "
        f"Interior style: {style_prompt}. "
        f"Continuous light oak hardwood flooring throughout with visible grain. "
        f"Warm golden-hour sunlight streaming through windows, soft shadows, 3000K ambient lighting. "
        f"Ultra-realistic materials: visible fabric weave, wood grain, grout lines, brushed metal fixtures. "
        f"Professional architectural visualization quality. "
        f"No text, no labels, no watermarks, no annotations, no measurements."
    )
    print(f"[topdown-nano] Calling fal-ai/nano-banana-2/edit")
    print(f"[topdown-nano] Prompt: {prompt}")
    t0 = time.time()

    def on_queue_update(update):
        print(f"[topdown-nano] Queue update ({time.time() - t0:.1f}s): {update}")

    result = fal_client.subscribe(
        "fal-ai/nano-banana-2/edit",
        arguments={
            "prompt": prompt,
            "image_urls": [floor_plan_url],
            "aspect_ratio": "16:9",
            "num_images": 1,
            "thinking_level": "high",
        },
        on_queue_update=on_queue_update,
    )
    print(f"[topdown-nano] fal_client.subscribe returned in {time.time() - t0:.1f}s")
    return {"image_url": result["images"][0]["url"]}


def _generate_floorplan_room(
    floor_plan_url: str, previous_generation_url: str,
    style_prompt: str, room_name: str,
) -> dict:
    import time
    prompt = (
        f"Image 1 is the original 2D floor plan of an apartment. "
        f"Image 2 is a photorealistic 3D dollhouse cutaway render generated from that floor plan. "
        f"Look at the {room_name} in the dollhouse render (Image 2). Study exactly what furniture "
        f"is in that specific room, what materials and colors are used, the spatial proportions, "
        f"and how the light falls. "
        f"Now generate a photorealistic first-person interior photograph taken from inside that exact "
        f"{room_name}, at eye level (camera height ~1.6m), as if you are standing in the doorway "
        f"looking into the room. "
        f"The photograph must show the exact same furniture, exact same materials, exact same colors, "
        f"and exact same layout as seen in the dollhouse render for this specific room. "
        f"Interior style: {style_prompt}. "
        f"Shot on a 24mm wide-angle lens, natural window light with warm ambient fill, "
        f"editorial interior design photography, Architectural Digest quality. "
        f"No text, no labels, no watermarks."
    )
    print(f"[room] Calling fal-ai/nano-banana-2/edit with 2 images")
    print(f"[room] Prompt: {prompt}")
    t0 = time.time()

    def on_queue_update(update):
        print(f"[room] Queue update ({time.time() - t0:.1f}s): {update}")

    result = fal_client.subscribe(
        "fal-ai/nano-banana-2/edit",
        arguments={
            "prompt": prompt,
            "image_urls": [floor_plan_url, previous_generation_url],
            "aspect_ratio": "16:9",
            "num_images": 1,
            "thinking_level": "high",
        },
        on_queue_update=on_queue_update,
    )
    print(f"[room] fal_client.subscribe returned in {time.time() - t0:.1f}s")
    return {"image_url": result["images"][0]["url"]}


def _generate_hf(prompt: str) -> dict:
    image = hf_client.text_to_image(
        prompt=prompt,
        model=HF_IMAGE_MODEL,
        width=1024,
        height=576,
    )
    buf = io.BytesIO()
    image.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode()
    return {"image_url": f"data:image/png;base64,{b64}"}


def _generate_google(prompt: str) -> dict:
    if not GOOGLE_AVAILABLE:
        raise ValueError("Google API not configured")
    response = google_client.models.generate_images(
        model="imagen-4.0-generate-001",
        prompt=prompt,
        config=gtypes.GenerateImagesConfig(
            number_of_images=1,
            aspect_ratio="16:9",
        ),
    )
    b64 = base64.b64encode(response.generated_images[0].image.image_bytes).decode()
    return {"image_url": f"data:image/png;base64,{b64}"}


# ── Style analysis (uses HF vision model) ────────────────────────────────────

_EXTRACT_PROMPT = """You are a professional interior design critic with deep expertise in materials, lighting, spatial composition, and design history.

Analyse this interior design reference image. Return ONLY valid JSON:

{
  "palette": {
    "dominant": ["2-3 dominant colors as natural language, e.g. 'warm ivory', 'charcoal'"],
    "accent": ["1-2 accent tones"],
    "temperature": "warm | cool | neutral"
  },
  "materials": {
    "walls": "be specific: 'honed plaster with subtle aggregate' not 'white wall'",
    "flooring": "e.g. 'wide-plank white oak, oiled finish'",
    "fixtures": "e.g. 'brushed brass hardware, blackened steel frames'",
    "textiles": "e.g. 'heavy linen, undyed wool bouclé'"
  },
  "lighting": {
    "quality": "diffuse | directional | dramatic | ambient",
    "temperature": "warm (2700-3000K) | neutral (3500-4000K) | cool (5000K+)",
    "mood": "e.g. 'late afternoon golden, no hard shadows'"
  },
  "spatial": {
    "density": "sparse | balanced | layered | maximalist",
    "scale": "intimate | human-scaled | grand"
  },
  "era_movement": "e.g. 'Japandi', 'Art Deco', 'mid-century modern', 'wabi-sabi'",
  "mood_words": ["3-5 adjectives, e.g. 'serene', 'grounded', 'warm'"]
}

Use precise interior design vocabulary. Return ONLY the JSON."""

_SYNTHESIS_PROMPT = """You are an interior design director synthesising a designer's visual references into a coherent Style Profile.

Reference image analyses:
{extractions}

Tasks:
1. Find CONSISTENT signals across the majority of images.
2. Identify CONFLICTS — meaningful divergence (different materials, eras, lighting moods).
3. For each conflict (max 4), write a targeted disambiguation question with 2-3 concrete options.
4. Build a SYNTHESISED profile from consistent signals. Leave conflicting fields as your best guess.
5. Write a generation_prompt_fragment: a dense 40-80 word phrase for FLUX/Imagen structured as:
   "[photography style], [era/movement], [flooring], [wall treatment], [lighting], [spatial mood], [palette]"

Return ONLY valid JSON:
{{
  "palette": {{ "dominant": [...], "accent": [...], "temperature": "..." }},
  "materials": {{ "walls": "...", "flooring": "...", "fixtures": "...", "textiles": "..." }},
  "lighting": {{ "quality": "...", "temperature": "...", "mood": "..." }},
  "spatial": {{ "density": "...", "scale": "..." }},
  "era_movement": "...",
  "mood_words": [...],
  "generation_prompt_fragment": "...",
  "questions": [
    {{
      "id": "q1",
      "context": "What you observed across the references that created this tension.",
      "question": "Specific, concrete question for the designer.",
      "options": [
        {{ "id": "a", "label": "Option A" }},
        {{ "id": "b", "label": "Option B" }}
      ]
    }}
  ]
}}

If there are no conflicts, return an empty questions array."""

_DISAMBIG_PROMPT = """You are an interior design director finalising a Style Profile.

Current profile:
{profile}

The designer answered these disambiguation questions:
{answers}

Update the profile to incorporate these answers. Regenerate the generation_prompt_fragment to reflect the resolved profile.

Return ONLY the updated profile JSON (same structure, no questions field)."""


def _fetch_image(url: str) -> tuple[bytes, str]:
    r = httpx.get(url, timeout=30, follow_redirects=True)
    r.raise_for_status()
    mime = r.headers.get("content-type", "image/jpeg").split(";")[0]
    return r.content, mime


def _parse_json(text: str) -> dict:
    text = text.strip()
    if "```" in text:
        parts = text.split("```")
        text = parts[1] if len(parts) >= 3 else parts[-1]
        if text.startswith("json"):
            text = text[4:]
        if "```" in text:
            text = text.split("```")[0]
    return json.loads(text.strip())


def _hf_chat(messages: list[dict], max_tokens: int = 2000) -> str:
    """Call HF inference chat completion and return the text response."""
    response = hf_client.chat_completion(
        model=VISION_MODEL,
        messages=messages,
        max_tokens=max_tokens,
    )
    return response.choices[0].message.content


def _extract_style_from_image(image_url: str) -> dict:
    try:
        img_bytes, mime = _fetch_image(image_url)
        b64 = base64.b64encode(img_bytes).decode()

        text = _hf_chat([{
            "role": "user",
            "content": [
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:{mime};base64,{b64}"},
                },
                {"type": "text", "text": _EXTRACT_PROMPT},
            ],
        }])
        return _parse_json(text)
    except Exception as e:
        return {"_error": str(e), "_url": image_url}


def _synthesise_profile(per_image: list[dict]) -> dict:
    valid = [p for p in per_image if "_error" not in p]
    if not valid:
        errors = [p.get("_error", "unknown") for p in per_image if "_error" in p]
        return {"profile": None, "questions": [], "error": "; ".join(errors)}

    extractions = "\n\n".join(
        f"Reference {i + 1}:\n{json.dumps(e, indent=2)}" for i, e in enumerate(valid)
    )
    prompt = _SYNTHESIS_PROMPT.format(extractions=extractions)

    try:
        text = _hf_chat([{"role": "user", "content": prompt}], max_tokens=3000)
        result = _parse_json(text)
        questions = result.pop("questions", [])
        return {"profile": result, "questions": questions}
    except Exception as e:
        fallback = valid[0]
        fallback.setdefault("generation_prompt_fragment", "")
        return {"profile": fallback, "questions": [], "error": str(e)}


def _apply_disambiguation(raw_profile: dict, answers: dict[str, str]) -> dict:
    if not answers:
        return {"profile": raw_profile}

    answers_text = "\n".join(f"- {qid}: {ans}" for qid, ans in answers.items())
    prompt = _DISAMBIG_PROMPT.format(
        profile=json.dumps(raw_profile, indent=2),
        answers=answers_text,
    )

    try:
        text = _hf_chat([{"role": "user", "content": prompt}], max_tokens=3000)
        return {"profile": _parse_json(text)}
    except Exception:
        return {"profile": raw_profile}
