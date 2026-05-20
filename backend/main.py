import base64
import io
import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Literal

import fal_client
import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from huggingface_hub import InferenceClient
from pydantic import BaseModel

_BACKEND_DIR = Path(__file__).parent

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


class InterpretFloorPlanRequest(BaseModel):
    floor_plan_url: str


class AnalyseRequest(BaseModel):
    reference_image_urls: list[str]


class DisambiguateRequest(BaseModel):
    raw_profile: dict
    answers: dict[str, str]


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    messages: list[ChatMessage]
    profile_id: str = "japandi"
    provider: Literal["anthropic", "gemini", "ollama", "openrouter", "groq"] | None = None


class RenderViewRequest(BaseModel):
    scene_description: str
    profile_id: str = "japandi"
    view_waypoint: str | None = None
    floor_plan_url: str | None = None


# ── Routes ───────────────────────────────────────────────────────────────────


@app.get("/api/health")
def health():
    return {"status": "ok", "google_available": GOOGLE_AVAILABLE}


# ── Seed data routes ─────────────────────────────────────────────────────────


@app.get("/api/scene/seed")
def get_seed_scene():
    path = _BACKEND_DIR / "seed_scene.json"
    if not path.exists():
        raise HTTPException(status_code=404, detail="seed_scene.json not found")
    return json.loads(path.read_text())


@app.get("/api/profiles")
def get_profiles():
    path = _BACKEND_DIR / "seed_profiles.json"
    if not path.exists():
        raise HTTPException(status_code=404, detail="seed_profiles.json not found")
    return json.loads(path.read_text())


@app.get("/api/assets")
def get_assets():
    path = _BACKEND_DIR / "seed_assets.json"
    if not path.exists():
        raise HTTPException(status_code=404, detail="seed_assets.json not found")
    return json.loads(path.read_text())


# ── Compiler routes ───────────────────────────────────────────────────────────


@app.post("/api/chat")
def chat(req: ChatRequest):
    from llm.provider import get_resolver
    import dataclasses

    provider = req.provider or os.environ.get("LLM_PROVIDER", "anthropic")
    resolver = get_resolver(provider)

    profiles = json.loads((_BACKEND_DIR / "seed_profiles.json").read_text())
    assets = json.loads((_BACKEND_DIR / "seed_assets.json").read_text())
    scene = json.loads((_BACKEND_DIR / "seed_scene.json").read_text())

    profile = next((p for p in profiles if p["id"] == req.profile_id), profiles[0])
    waypoints = scene["nodes"]["level_hpf001"]["metadata"]["waypoints"]

    system_prompt = _build_chat_system_prompt(profile, assets, waypoints)
    messages = [{"role": m.role, "content": m.content} for m in req.messages]

    result = resolver.resolve(messages=messages, system_prompt=system_prompt, tools=[])

    return {
        "trace": [dataclasses.asdict(t) for t in result.trace],
        "tool_calls": [dataclasses.asdict(tc) for tc in result.tool_calls],
        "message": result.message,
        "provider": provider,
    }


@app.post("/api/render-view")
def render_view(req: RenderViewRequest):
    profiles = json.loads((_BACKEND_DIR / "seed_profiles.json").read_text())
    profile = next((p for p in profiles if p["id"] == req.profile_id), profiles[0])

    view_hint = f" Camera: {req.view_waypoint}." if req.view_waypoint else ""
    prompt = (
        f"Photorealistic interior render of a residential apartment. "
        f"{req.scene_description}. "
        f"{profile['render_style_prompt']}.{view_hint} "
        f"Professional architectural photography, magazine quality. "
        f"No text, no labels, no watermarks."
    )

    if req.floor_plan_url:
        result = fal_client.subscribe(
            "fal-ai/nano-banana-2/edit",
            arguments={
                "prompt": prompt,
                "image_urls": [req.floor_plan_url],
                "aspect_ratio": "16:9",
                "num_images": 1,
                "thinking_level": "high",
            },
        )
    else:
        result = fal_client.subscribe(
            "fal-ai/flux/dev",
            arguments={
                "prompt": prompt,
                "image_size": "landscape_16_9",
                "num_images": 1,
            },
        )

    return {"image_url": result["images"][0]["url"], "profile_id": req.profile_id}


def _build_chat_system_prompt(profile: dict, assets: list, waypoints: dict) -> str:
    asset_summary = {}
    for a in assets:
        cat = a["category"]
        asset_summary.setdefault(cat, []).append(a["key"])

    # Build compact coordinate-aware waypoint summary for system prompt
    wall_lines = []
    for k, v in waypoints.get("walls", {}).items():
        if isinstance(v, dict):
            wall_lines.append(f"  {k}: start={v['start']} end={v['end']} ({v.get('description', '')})")
        else:
            wall_lines.append(f"  {k}: nodeId={v}")

    region_lines = []
    for k, v in waypoints.get("regions", {}).items():
        if isinstance(v, dict):
            region_lines.append(f"  {k}: bounds={v['bounds']} ({v.get('description', '')})")
        else:
            region_lines.append(f"  {k}: nodeId={v}")

    anchor_lines = []
    for k, v in waypoints.get("anchors", {}).items():
        anchor_lines.append(f"  {k}: pos={v['position']} rot={v.get('rotation', 0)}° ({v.get('description', '')})")

    view_lines = [f"  {k}" for k in waypoints.get("views", {}).keys()]

    return f"""You are Wright's design assistant — a precise interior design compiler.

You help the user edit their 3D home scene by calling tools. You ONLY call tools; you do not generate images or describe scenes in prose.

ACTIVE STYLE PROFILE: {profile["name"]}
{profile["description"]}
Material palette: {json.dumps(profile["material_palette"])}
Object preferences: {json.dumps(profile["object_preferences"])}
Lighting default: {profile["lighting_default"]}

SPATIAL WAYPOINTS — coordinates are in metres, origin at floor plan south-west corner.
Use these names in tool arguments. Never emit raw coordinates.

Walls (start/end are 2D floor-plan points):
{chr(10).join(wall_lines)}

Regions (axis-aligned bounding boxes [[minX,minY],[maxX,maxY]]):
{chr(10).join(region_lines)}

Anchors (furniture placement points, position=[x,y], rot=Y-axis degrees):
{chr(10).join(anchor_lines)}

Camera views:
{chr(10).join(view_lines)}

ASSET CATALOG:
{json.dumps(asset_summary, indent=2)}

RULES:
- Use spatial waypoints in tool arguments (wall:back, anchor:facing_window_1, etc.) — never raw coordinates.
- When a spatial reference is ambiguous, call query_region first.
- Use profile object_preferences when picking furniture.
- Emit one tool call per discrete action; for compound requests emit multiple calls.
- Do not explain what you are about to do in prose before calling tools.
- If you cannot fulfill a request with the available tools or assets, say so briefly."""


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


@app.post("/api/interpret-floorplan")
def interpret_floorplan(req: InterpretFloorPlanRequest):
    import time
    print(f"[interpret] START floor_plan_url={req.floor_plan_url[:60]}...")
    t0 = time.time()
    try:
        result = _interpret_floorplan(req.floor_plan_url)
        print(f"[interpret] DONE in {time.time() - t0:.1f}s — {len(result.get('nodes', {}))} nodes")
        return result
    except Exception as e:
        print(f"[interpret] ERROR after {time.time() - t0:.1f}s: {e}")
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


def _interpret_floorplan(floor_plan_url: str) -> dict:
    """Two-step floor plan interpretation:
    Step 1: Vision model extracts a compact room layout (rooms + doors + windows)
    Step 2: Python builds the Pascal SceneGraph from that layout
    """
    import time
    import hashlib

    def _make_id(prefix: str, seed: str) -> str:
        return f"{prefix}_{hashlib.md5(seed.encode()).hexdigest()[:8]}"

    # ── Step 1: Ask the model for a compact room layout ──────────────────
    layout_prompt = (
        "You are an expert architectural floor plan reader. Analyze this floor plan image "
        "and extract the room layout as JSON.\n\n"
        "Return ONLY valid JSON with this structure:\n"
        "{\n"
        '  "rooms": [\n'
        '    {"name": "Living Room", "polygon": [[x1,y1],[x2,y2],...], "type": "living"},\n'
        '    {"name": "Kitchen", "polygon": [[x1,y1],[x2,y2],...], "type": "kitchen"}\n'
        "  ],\n"
        '  "doors": [\n'
        '    {"position": [x,y], "width": 0.9}\n'
        "  ],\n"
        '  "windows": [\n'
        '    {"position": [x,y], "width": 1.5, "wall_start": [x1,y1], "wall_end": [x2,y2]}\n'
        "  ]\n"
        "}\n\n"
        "RULES:\n"
        "- All coordinates in METERS. Place bottom-left corner of apartment at [0,0].\n"
        "- X increases rightward, Y increases upward.\n"
        "- Each room polygon is a list of [x,y] corner points forming a closed boundary (clockwise).\n"
        "- Room types: living, bedroom, kitchen, bathroom, hallway, dining, terrace, storage, entrance\n"
        "- Read dimension annotations from the floor plan if visible (e.g. '4.75 x 3.40').\n"
        "- If no dimensions shown, estimate from proportions. A standard door is ~0.9m wide.\n"
        "- Door position is the center point [x,y] of the door opening.\n"
        "- Window wall_start/wall_end define which wall the window is on.\n"
        "- Include ALL rooms, doors, and windows visible in the floor plan.\n"
        "- Rooms should share edges where they are adjacent (no gaps between rooms).\n\n"
        "EXAMPLE for a 2-room apartment:\n"
        '{"rooms":[{"name":"Living Room","polygon":[[0,0],[6,0],[6,4],[0,4]],"type":"living"},'
        '{"name":"Bedroom","polygon":[[6,0],[10,0],[10,4],[6,4]],"type":"bedroom"}],'
        '"doors":[{"position":[6,2],"width":0.9}],'
        '"windows":[{"position":[3,0],"width":1.5,"wall_start":[0,0],"wall_end":[6,0]}]}\n\n'
        "Analyze the floor plan. Return ONLY JSON, no fences, no explanation."
    )

    print(f"[interpret] Step 1: Extracting room layout via gemini-2.5-flash")
    t0 = time.time()

    result = fal_client.subscribe(
        "fal-ai/any-llm/vision",
        arguments={
            "prompt": layout_prompt,
            "image_urls": [floor_plan_url],
            "model": "google/gemini-2.5-flash",
            "max_tokens": 8000,
            "temperature": 0.1,
        },
    )
    raw_output = result["output"]
    print(f"[interpret] Step 1 responded in {time.time() - t0:.1f}s, {len(raw_output)} chars")
    print(f"[interpret] First 300 chars: {raw_output[:300]}")
    print(f"[interpret] Last 200 chars: ...{raw_output[-200:]}")

    layout = _repair_and_parse_json(raw_output.strip())
    rooms = layout.get("rooms", [])
    doors = layout.get("doors", [])
    windows = layout.get("windows", [])
    print(f"[interpret] Extracted {len(rooms)} rooms, {len(doors)} doors, {len(windows)} windows")

    # ── Step 2: Build Pascal SceneGraph from layout ──────────────────────
    print(f"[interpret] Step 2: Building Pascal scene graph")

    ZONE_COLORS = {
        "bedroom": "#E8D5B7", "living": "#D4E6C3", "kitchen": "#F5E6CC",
        "bathroom": "#D5E8E8", "hallway": "#E0DDD5", "dining": "#E6D8C3",
        "terrace": "#C8DFC8", "storage": "#DDD8D0", "entrance": "#E0DDD5",
    }

    site_id = _make_id("site", "site")
    building_id = _make_id("building", "building")
    level_id = _make_id("level", "level")

    nodes = {}
    level_children = []

    # Create walls from room polygons — deduplicate shared edges
    wall_map = {}  # (rounded_start, rounded_end) -> wall_id

    def _round_pt(pt):
        return (round(pt[0], 2), round(pt[1], 2))

    def _edge_key(p1, p2):
        a, b = _round_pt(p1), _round_pt(p2)
        return (min(a, b), max(a, b))

    for ri, room in enumerate(rooms):
        polygon = room.get("polygon", [])
        if len(polygon) < 3:
            continue

        for i in range(len(polygon)):
            p1 = polygon[i]
            p2 = polygon[(i + 1) % len(polygon)]
            key = _edge_key(p1, p2)

            if key not in wall_map:
                wall_id = _make_id("wall", f"wall_{key}")
                wall_map[key] = wall_id
                nodes[wall_id] = {
                    "object": "node", "id": wall_id, "type": "wall",
                    "parentId": level_id, "visible": True, "metadata": {},
                    "start": [key[0][0], key[0][1]],
                    "end": [key[1][0], key[1][1]],
                    "children": [],
                    "frontSide": "interior", "backSide": "exterior",
                }
                level_children.append(wall_id)

    print(f"[interpret] Created {len(wall_map)} deduplicated walls")

    # Create zones from rooms
    for ri, room in enumerate(rooms):
        polygon = room.get("polygon", [])
        if len(polygon) < 3:
            continue
        zone_id = _make_id("zone", f"zone_{ri}_{room.get('name', '')}")
        rtype = room.get("type", "living")
        color = ZONE_COLORS.get(rtype, "#D4E6C3")
        nodes[zone_id] = {
            "object": "node", "id": zone_id, "type": "zone",
            "parentId": level_id, "visible": True, "metadata": {},
            "name": room.get("name", f"Room {ri+1}"),
            "polygon": polygon,
            "color": color,
        }
        level_children.append(zone_id)

    # Create slab from outer boundary (convex hull of all room points)
    all_points = []
    for room in rooms:
        all_points.extend(room.get("polygon", []))

    if all_points:
        min_x = min(p[0] for p in all_points)
        max_x = max(p[0] for p in all_points)
        min_y = min(p[1] for p in all_points)
        max_y = max(p[1] for p in all_points)
        slab_id = _make_id("slab", "slab")
        nodes[slab_id] = {
            "object": "node", "id": slab_id, "type": "slab",
            "parentId": level_id, "visible": True, "metadata": {},
            "polygon": [[min_x, min_y], [max_x, min_y], [max_x, max_y], [min_x, max_y]],
            "holes": [], "elevation": 0.05,
        }
        level_children.append(slab_id)

    # Create door nodes — find which wall they belong to
    for di, door in enumerate(doors):
        pos = door.get("position", [0, 0])
        width = door.get("width", 0.9)

        # Find the closest wall to this door position
        best_wall_id = None
        best_dist = float("inf")
        best_t = 0.5

        for key, wid in wall_map.items():
            (x1, y1), (x2, y2) = key
            # Project door position onto wall segment
            dx, dy = x2 - x1, y2 - y1
            wall_len_sq = dx * dx + dy * dy
            if wall_len_sq < 0.001:
                continue
            t = max(0, min(1, ((pos[0] - x1) * dx + (pos[1] - y1) * dy) / wall_len_sq))
            px, py = x1 + t * dx, y1 + t * dy
            dist = ((pos[0] - px) ** 2 + (pos[1] - py) ** 2) ** 0.5
            if dist < best_dist:
                best_dist = dist
                best_wall_id = wid
                best_t = t

        if best_wall_id and best_dist < 1.0:
            door_id = _make_id("door", f"door_{di}")
            nodes[door_id] = {
                "object": "node", "id": door_id, "type": "door",
                "parentId": best_wall_id, "visible": True, "metadata": {},
                "wallId": best_wall_id, "side": "front",
                "width": width, "height": 2.1,
                "position": round(best_t, 3), "rotation": 0,
            }
            nodes[best_wall_id]["children"].append(door_id)
            level_children.append(door_id)

    # Create window nodes — similar to doors
    for wi, window in enumerate(windows):
        pos = window.get("position", [0, 0])
        width = window.get("width", 1.5)

        best_wall_id = None
        best_dist = float("inf")
        best_t = 0.5

        for key, wid in wall_map.items():
            (x1, y1), (x2, y2) = key
            dx, dy = x2 - x1, y2 - y1
            wall_len_sq = dx * dx + dy * dy
            if wall_len_sq < 0.001:
                continue
            t = max(0, min(1, ((pos[0] - x1) * dx + (pos[1] - y1) * dy) / wall_len_sq))
            px, py = x1 + t * dx, y1 + t * dy
            dist = ((pos[0] - px) ** 2 + (pos[1] - py) ** 2) ** 0.5
            if dist < best_dist:
                best_dist = dist
                best_wall_id = wid
                best_t = t

        if best_wall_id and best_dist < 1.0:
            window_id = _make_id("window", f"window_{wi}")
            nodes[window_id] = {
                "object": "node", "id": window_id, "type": "window",
                "parentId": best_wall_id, "visible": True, "metadata": {},
                "wallId": best_wall_id, "side": "front",
                "width": width, "height": 1.5,
                "position": round(best_t, 3), "rotation": 0,
            }
            nodes[best_wall_id]["children"].append(window_id)
            level_children.append(window_id)

    # Assemble hierarchy
    nodes[level_id] = {
        "object": "node", "id": level_id, "type": "level",
        "parentId": building_id, "visible": True, "metadata": {},
        "level": 0, "children": level_children,
    }
    nodes[building_id] = {
        "object": "node", "id": building_id, "type": "building",
        "parentId": site_id, "visible": True, "metadata": {},
        "children": [level_id], "position": [0, 0, 0], "rotation": [0, 0, 0],
    }
    nodes[site_id] = {
        "object": "node", "id": site_id, "type": "site",
        "parentId": None, "visible": True, "metadata": {},
        "polygon": {"type": "polygon", "points": [[-50, -50], [50, -50], [50, 50], [-50, 50]]},
        "children": [building_id], "position": [0, 0, 0],
    }

    scene = {"rootNodeIds": [site_id], "nodes": nodes}

    node_types = {}
    for n in nodes.values():
        t = n.get("type", "?")
        node_types[t] = node_types.get(t, 0) + 1
    print(f"[interpret] Built {len(nodes)} nodes: {node_types}")
    elapsed = time.time() - t0
    print(f"[interpret] Total time: {elapsed:.1f}s")
    return scene


def _analyse_room(dollhouse_url: str, floor_plan_url: str, room_name: str) -> str:
    """Pass 1: Use a vision model to extract a detailed text description of a specific room."""
    import time

    analysis_prompt = (
        f"You are a senior interior architect conducting a detailed site survey. "
        f"You have two images:\n\n"
        f"IMAGE 1: The original 2D architectural floor plan of the apartment. "
        f"This floor plan may contain room dimensions in meters (e.g. '4.75 x 3.40'), "
        f"room labels, door swing arcs, and window markings. Extract any dimensions or "
        f"measurements you can read for the {room_name}.\n\n"
        f"IMAGE 2: A photorealistic 3D dollhouse cutaway render generated from that floor plan, "
        f"showing the furnished interior from above.\n\n"
        f"Focus ONLY on the {room_name}. Produce an exhaustive description covering ALL of "
        f"the following categories. Be extremely specific and factual — only describe what you "
        f"can actually see. Do NOT invent or assume anything not visible.\n\n"
        f"1. ROOM DIMENSIONS & SHAPE:\n"
        f"   - Read the exact dimensions from the floor plan (Image 1) if visible "
        f"(e.g. '4.75m x 3.40m'). If no dimensions are readable, estimate based on "
        f"the room's proportion relative to the overall apartment.\n"
        f"   - Shape: rectangular, square, L-shaped, irregular?\n"
        f"   - Ceiling height estimate based on wall proportions in the 3D render.\n"
        f"   - Aspect ratio: is it long and narrow, or roughly square?\n\n"
        f"2. WALL-BY-WALL SURVEY (use clock directions from the top-down view):\n"
        f"   For each wall of the {room_name}, describe:\n"
        f"   - What is mounted or placed against it (cabinets, shelving, TV, artwork, mirror, nothing)\n"
        f"   - Wall finish/color (painted white, wood paneling, tile, etc.)\n"
        f"   - Whether it has a window (size: small/medium/large/floor-to-ceiling, type: single/double/sliding)\n"
        f"   - Whether it has a door opening (width, does it have a door or is it an open archway)\n"
        f"   - What room or space is on the other side of this wall\n"
        f"   If a wall has NOTHING on it, explicitly state 'This wall is blank.'\n"
        f"   If a wall has NO window, explicitly state 'No window on this wall.'\n\n"
        f"3. DOORS & CIRCULATION:\n"
        f"   - Total number of door openings into the room\n"
        f"   - For each: which wall, approximate width, door type (hinged/sliding/open archway)\n"
        f"   - Which room or corridor each door connects to\n\n"
        f"4. WINDOWS (CRITICAL — be precise):\n"
        f"   - Total number of windows in this room. If ZERO, state: 'This room has NO windows.'\n"
        f"   - For each window: which wall, size relative to the wall, type "
        f"(single pane, double, floor-to-ceiling sliding, etc.)\n"
        f"   - What is visible outside (sky, building exterior, terrace, nothing visible)\n\n"
        f"5. FURNITURE INVENTORY (every single piece):\n"
        f"   For each item describe:\n"
        f"   - What it is (e.g. 'queen bed', 'L-shaped sectional sofa', '4-seater dining table')\n"
        f"   - Material and finish (e.g. 'light oak wood frame', 'white marble top', "
        f"'light gray linen upholstery')\n"
        f"   - Color (be specific: 'warm beige', 'charcoal gray', 'off-white')\n"
        f"   - Exact placement (e.g. 'centered against the north wall', "
        f"'in the corner between the east and south walls')\n"
        f"   - Approximate size relative to room (e.g. 'takes up about 40% of the floor area')\n\n"
        f"6. FIXTURES & BUILT-INS:\n"
        f"   - Kitchen: countertop material/color, cabinet material/color/style, "
        f"appliances visible (oven, fridge, cooktop, sink), backsplash material\n"
        f"   - Bathroom: vanity type/material, mirror shape, shower type "
        f"(walk-in/tub/glass partition), toilet style, tile pattern and color\n"
        f"   - Any built-in wardrobes, closets, or shelving units\n\n"
        f"7. FLOORING:\n"
        f"   - Material (hardwood, tile, marble, carpet)\n"
        f"   - Color and finish (e.g. 'light oak wide-plank, matte oiled finish')\n"
        f"   - Pattern or grain direction if visible\n"
        f"   - Any rugs: size, color, material, placement\n\n"
        f"8. LIGHTING:\n"
        f"   - Natural light: where does it enter from? Which direction? How strong?\n"
        f"   - Artificial lights visible: pendant lamps, recessed ceiling spots, table lamps, "
        f"wall sconces — describe each with style and placement\n"
        f"   - Overall light temperature (warm/cool/neutral)\n"
        f"   - Shadow patterns visible on the floor or walls\n\n"
        f"9. DECORATIVE ELEMENTS:\n"
        f"   - Plants (type, size, placement — e.g. 'tall fiddle-leaf fig in corner')\n"
        f"   - Artwork or wall decor\n"
        f"   - Textiles: throw pillows (count, color), blankets, curtains (color, material, style)\n"
        f"   - Small objects: vases, books, candles, decorative bowls\n\n"
        f"10. SPATIAL RELATIONSHIPS:\n"
        f"   - What rooms are adjacent on each side\n"
        f"   - Is the room open-plan or fully enclosed\n"
        f"   - Sightlines: what can you see through door openings\n\n"
        f"Write in dense, descriptive prose. This description will be used to recreate "
        f"this exact room as a first-person interior photograph, so every detail matters."
    )

    print(f"[room-analysis] Calling fal-ai/any-llm/vision to analyse {room_name}")
    t0 = time.time()

    result = fal_client.subscribe(
        "fal-ai/any-llm/vision",
        arguments={
            "prompt": analysis_prompt,
            "image_urls": [floor_plan_url, dollhouse_url],
            "model": "google/gemini-2.5-flash-lite",
            "max_tokens": 3000,
            "temperature": 0.1,
        },
    )
    description = result["output"]
    print(f"[room-analysis] Done in {time.time() - t0:.1f}s")
    print(f"[room-analysis] Description:\n{description}")
    return description


def _generate_floorplan_room(
    floor_plan_url: str, previous_generation_url: str,
    style_prompt: str, room_name: str,
) -> dict:
    """Pass 2: Generate room photo using dollhouse as visual source + analysis as guardrails."""
    import time

    # Pass 1: analyse the room for spatial guardrails
    description = _analyse_room(previous_generation_url, floor_plan_url, room_name)

    # Pass 2: generate using dollhouse image + description as guardrails
    prompt = (
        f"Look at the {room_name} in this 3D dollhouse cutaway render. "
        f"Generate a photorealistic first-person interior photograph taken from inside "
        f"that exact {room_name}, at eye level (~1.6m camera height), as if you are standing "
        f"in the doorway looking into the room.\n\n"
        f"You MUST preserve from the dollhouse render:\n"
        f"- The exact same furniture pieces, in the same positions\n"
        f"- The exact same materials, textures, and colors\n"
        f"- The exact same flooring\n"
        f"- The same warm lighting mood and color temperature\n"
        f"- The same overall style and atmosphere\n\n"
        f"Use the following architectural survey as SPATIAL GUARDRAILS to ensure accuracy. "
        f"These details override any assumptions you might make:\n\n"
        f"---\n{description}\n---\n\n"
        f"CRITICAL RULES:\n"
        f"- If the survey says 'no windows', there must be ZERO windows in the render\n"
        f"- The room size must match the dimensions in the survey — do not make it larger or smaller\n"
        f"- Only include doors and openings mentioned in the survey\n"
        f"- Do not add any furniture, fixtures, or elements not visible in the dollhouse render\n\n"
        f"Interior style: {style_prompt}. "
        f"Shot on a 24mm wide-angle lens, warm golden-hour ambient light, "
        f"editorial interior design photography, Architectural Digest quality. "
        f"No text, no labels, no watermarks."
    )

    print(f"[room-gen] Calling fal-ai/nano-banana-2/edit (image + guardrails)")
    print(f"[room-gen] Prompt length: {len(prompt)} chars")
    t0 = time.time()

    def on_queue_update(update):
        print(f"[room-gen] Queue update ({time.time() - t0:.1f}s): {update}")

    result = fal_client.subscribe(
        "fal-ai/nano-banana-2/edit",
        arguments={
            "prompt": prompt,
            "image_urls": [previous_generation_url],
            "aspect_ratio": "16:9",
            "num_images": 1,
            "thinking_level": "high",
        },
        on_queue_update=on_queue_update,
    )
    print(f"[room-gen] fal_client.subscribe returned in {time.time() - t0:.1f}s")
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


def _repair_and_parse_json(text: str) -> dict:
    """Attempt to parse JSON, with aggressive repair for truncated LLM output."""
    # Step 1: strip markdown fences
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("```", 1)[1]
        if cleaned.startswith("json"):
            cleaned = cleaned[4:]
        if "```" in cleaned:
            cleaned = cleaned.split("```")[0]
        cleaned = cleaned.strip()

    # Step 2: try direct parse
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError as e:
        print(f"[json-repair] Direct parse failed at char {e.pos}: {e.msg}")
        print(f"[json-repair] Context around error: ...{cleaned[max(0,e.pos-80):e.pos]}<<<HERE>>>{cleaned[e.pos:e.pos+80]}...")

    # Step 3: truncation repair — find last complete node object
    # Search backwards for "}," which marks the end of a complete node in the flat dict
    import re

    repaired = cleaned

    # Find all positions where a complete node ends: "}," followed by a new key
    # In minified JSON nodes dict: ..."field":val},"next_id":{...
    # We search for }," which is the boundary between complete nodes
    last_node_end = -1
    # Search for the pattern },"<type>_ which marks end of one node, start of next
    node_boundary = re.compile(r'\},"(?:site_|building_|level_|wall_|door_|window_|zone_|slab_)')
    for m in node_boundary.finditer(repaired):
        last_node_end = m.start()  # position of the }

    print(f"[json-repair] Last complete node boundary at position {last_node_end}, total length {len(repaired)}")

    if last_node_end > 0:
        # Truncate right after the last complete node's }
        repaired = repaired[:last_node_end + 1]

        # Close the remaining structure: we need to close "nodes":{...} and the root {}
        # Count what's still open
        open_b = repaired.count("{") - repaired.count("}")
        open_k = repaired.count("[") - repaired.count("]")
        print(f"[json-repair] After truncation: {len(repaired)} chars, unclosed braces={open_b}, brackets={open_k}")

        repaired += "}" * max(0, open_b)

        try:
            result = json.loads(repaired)
            node_count = len(result.get("nodes", {}))
            print(f"[json-repair] SUCCESS — recovered {node_count} nodes from truncated output")
            return result
        except json.JSONDecodeError as e2:
            print(f"[json-repair] Truncation repair failed: {e2}")
            print(f"[json-repair] Last 200 chars after repair: ...{repaired[-200:]}")

    # Step 4: nuclear option — try to extract whatever valid nodes we can
    # Find the "nodes":{...} section and parse what we can
    nodes_start = cleaned.find('"nodes"')
    if nodes_start > 0:
        print(f"[json-repair] Attempting node-by-node extraction...")
        # Extract individual node objects using regex
        import re
        node_pattern = re.compile(
            r'"((?:site|building|level|wall|door|window|zone|slab)_[^"]+)"\s*:\s*(\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\})',
        )
        nodes = {}
        root_ids = []
        for match in node_pattern.finditer(cleaned):
            node_id = match.group(1)
            try:
                node = json.loads(match.group(2))
                nodes[node_id] = node
                if node.get("type") == "site":
                    root_ids.append(node_id)
            except json.JSONDecodeError:
                print(f"[json-repair] Skipping malformed node: {node_id}")
                continue

        if nodes:
            print(f"[json-repair] PARTIAL RECOVERY — extracted {len(nodes)} nodes, roots={root_ids}")
            return {"rootNodeIds": root_ids, "nodes": nodes}

    raise ValueError(
        f"Could not parse or repair LLM output ({len(cleaned)} chars). "
        f"The floor plan may be too complex — try cropping to fewer rooms."
    )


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
