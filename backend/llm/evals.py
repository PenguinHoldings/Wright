"""
Wright LLM tool-use eval suite.

Run:  python -m backend.llm.evals --provider anthropic|gemini|ollama [--intents N]
Pass threshold: >=90% structural correctness on tool calls.
"""
import argparse
import json
import sys
from pathlib import Path

# Allow running from repo root: python -m backend.llm.evals
_REPO_ROOT = Path(__file__).parent.parent.parent
_BACKEND_DIR = Path(__file__).parent.parent
sys.path.insert(0, str(_REPO_ROOT))

# Load .env from backend directory
from dotenv import load_dotenv
load_dotenv(_BACKEND_DIR / ".env")

from backend.llm.provider import get_resolver, ResolverResponse

SCENE_SUMMARY = {
    "apartment": "Hyde Park Flat, 12m x 9m, 2BR",
    "zones": ["living_room", "kitchen", "master_bedroom", "hallway", "bathroom", "bedroom_2"],
    "waypoints": {
        "walls": {
            "wall:back":         "Living room back wall (north), start=[0,9] end=[8,9], 8m",
            "wall:left":         "Left exterior wall (west), start=[0,0] end=[0,9], 9m",
            "wall:right":        "Right exterior wall (east), start=[12,0] end=[12,9], 9m",
            "wall:kitchen_back": "Kitchen back wall (north), start=[8,9] end=[12,9], 4m",
            "wall:feature":      "Living room feature/accent wall (alias for wall:back)",
        },
        "regions": {
            "region:living_room":    "Living room, bounds=[[0,4],[8,9]], 8x5m",
            "region:kitchen":        "Kitchen, bounds=[[8,4],[12,9]], 4x5m",
            "region:master_bedroom": "Master bedroom, bounds=[[0,0],[6,4]], 6x4m",
            "region:hallway":        "Hallway, bounds=[[6,0],[9,4]], 3x4m",
            "region:bathroom":       "Bathroom, bounds=[[9,0],[12,2]], 3x2m",
            "region:bedroom_2":      "Bedroom 2, bounds=[[9,2],[12,4]], 3x2m",
        },
        "anchors": {
            "anchor:facing_window_1":  "pos=[2.0,7.5] rot=0 — Living room, facing the first north window",
            "anchor:facing_window_2":  "pos=[5.0,7.0] rot=0 — Living room, facing the second north window",
            "anchor:center_living":    "pos=[4.0,6.5] rot=180 — Center of the living room, facing south",
            "anchor:near_entrance":    "pos=[6.5,4.5] rot=0 — Near the hallway entrance",
            "anchor:opposite_sofa_1":  "pos=[4.0,5.5] rot=0 — In front of the sofa area (coffee table spot)",
            "anchor:kitchen_island":   "pos=[10.0,6.5] rot=0 — Center of the kitchen",
        },
        "views": ["view:entrance", "view:hero_3q", "view:kitchen", "view:master_bed"],
    },
    "assets": {
        "sofas": ["sofa.linen_low_slung_cream", "sofa.velvet_sculptural_emerald", "sofa.concrete_base_minimal"],
        "chairs": ["chair.oak_frame_armchair", "chair.brass_accent_velvet"],
        "tables": ["table.round_oak_coffee", "table.marble_side", "table.lacquered_dining"],
        "lamps": ["lamp.paper_lantern_floor", "lamp.brass_arc_statement"],
        "rugs": ["rug.natural_jute_round"],
    },
}

ACTIVE_PROFILE = {
    "id": "japandi",
    "name": "Japandi",
    "material_palette": {
        "walls": ["warm_cream_paint", "white_plaster", "light_oak_paneling"],
        "floors": ["light_oak_planks", "natural_wool_rug"],
    },
    "object_preferences": {
        "sofa": "sofa.linen_low_slung_cream",
        "chair": "chair.oak_frame_armchair",
        "table": "table.round_oak_coffee",
        "lamp": "lamp.paper_lantern_floor",
    },
    "lighting_default": "soft_diffuse",
    "render_style_prompt": "soft natural light, warm linen and oak, hygge interior magazine photo",
}


def build_system_prompt() -> str:
    return f"""You are Wright's design assistant — a precise interior design compiler.

You help the user edit their 3D home scene by calling tools. You ONLY call tools; you do not generate images or describe scenes in prose.

ACTIVE STYLE PROFILE: {ACTIVE_PROFILE["name"]}
Material palette: {json.dumps(ACTIVE_PROFILE["material_palette"])}
Object preferences: {json.dumps(ACTIVE_PROFILE["object_preferences"])}
Lighting default: {ACTIVE_PROFILE["lighting_default"]}

SCENE:
{json.dumps(SCENE_SUMMARY, indent=2)}

RULES:
- Always use waypoint names in tool arguments — never raw coordinates.
- Anchor descriptions above tell you what each anchor means. Use them to resolve spatial references directly. Only call query_region when the reference is NOT covered by any anchor description above.
- Do NOT call list_scene — the full scene and waypoint registry is already provided above.
- Use profile object_preferences when picking furniture.
- One tool call per distinct action. For compound requests, emit multiple calls.
- Call tools directly; never explain in prose what you are about to do."""


# ── Eval cases ───────────────────────────────────────────────────────────────

EVALS = [
    {
        "id": "E01",
        "intent": "Add a sofa near the window",
        "expected_tools": ["place_object"],
        "checks": {
            "place_object": {
                "asset_key": lambda v: "sofa" in str(v),
                "anchor_waypoint": lambda v: str(v).startswith("anchor:"),
            }
        },
    },
    {
        "id": "E02",
        "intent": "Make the back wall warm cream plaster",
        "expected_tools": ["set_wall_material"],
        "checks": {
            "set_wall_material": {
                "wall_waypoint": lambda v: str(v) == "wall:back",
            }
        },
    },
    {
        "id": "E03",
        "intent": "Set the lighting to late afternoon",
        "expected_tools": ["set_lighting"],
        "checks": {
            "set_lighting": {
                "preset": lambda v: str(v) in ("golden_hour", "evening"),
            }
        },
    },
    {
        "id": "E04",
        "intent": "Switch to Wearstler",
        "expected_tools": ["apply_style_profile"],
        "checks": {
            "apply_style_profile": {
                "profile_id": lambda v: str(v) == "kelly_wearstler",
            }
        },
    },
    {
        "id": "E05",
        "intent": "Add an oak coffee table in front of the sofa",
        "expected_tools": ["place_object"],
        "checks": {
            "place_object": {
                "asset_key": lambda v: "table" in str(v) or "oak" in str(v),
                "anchor_waypoint": lambda v: str(v).startswith("anchor:"),
            }
        },
    },
    {
        "id": "E06",
        "intent": "Render this view",
        "expected_tools": ["render_view"],
        "checks": {},
    },
    {
        "id": "E07",
        "intent": "Save this as japandi v1",
        "expected_tools": ["save_state"],
        "checks": {
            "save_state": {
                "name": lambda v: "japandi" in str(v).lower() or "v1" in str(v).lower(),
            }
        },
    },
    {
        "id": "E08",
        "intent": "Make the kitchen floor dark slate",
        "expected_tools": ["set_floor_material"],
        "checks": {
            "set_floor_material": {
                "zone_waypoint": lambda v: str(v) == "region:kitchen",
            }
        },
    },
    {
        "id": "E09",
        "intent": "Add a statement lamp near the corner of the living room",
        "expected_tools": ["place_object"],
        "checks": {
            "place_object": {
                "asset_key": lambda v: "lamp" in str(v),
                "anchor_waypoint": lambda v: str(v).startswith("anchor:"),
            }
        },
    },
    {
        "id": "E10",
        "intent": "Go back to the version before",
        "expected_tools": ["restore_state"],
        "checks": {},
    },
    {
        "id": "E11",
        "intent": "Move the sofa closer to the window",
        "expected_tools": ["move_object"],
        "checks": {
            "move_object": {
                "target_waypoint": lambda v: str(v).startswith("anchor:"),
            }
        },
    },
    {
        "id": "E12",
        "intent": "Change the floor in the living room to light oak",
        "expected_tools": ["set_floor_material"],
        "checks": {
            "set_floor_material": {
                "zone_waypoint": lambda v: str(v) == "region:living_room",
            }
        },
    },
    {
        "id": "E13",
        "intent": "Apply the Japandi profile",
        "expected_tools": ["apply_style_profile"],
        "checks": {
            "apply_style_profile": {
                "profile_id": lambda v: str(v) == "japandi",
            }
        },
    },
    {
        "id": "E14",
        "intent": "Add a rug in the center of the living room",
        "expected_tools": ["place_object"],
        "checks": {
            "place_object": {
                "asset_key": lambda v: "rug" in str(v),
                "anchor_waypoint": lambda v: str(v).startswith("anchor:"),
            }
        },
    },
    {
        "id": "E15",
        "intent": "Set the lighting to soft evening",
        "expected_tools": ["set_lighting"],
        "checks": {
            "set_lighting": {
                "preset": lambda v: str(v) in ("evening", "golden_hour", "soft_diffuse"),
            }
        },
    },
    {
        "id": "E16",
        "intent": "Render from the entrance view",
        "expected_tools": ["render_view"],
        "checks": {
            "render_view": {
                "view_waypoint": lambda v: "entrance" in str(v),
            }
        },
    },
    {
        "id": "E17",
        "intent": "Make the left wall polished concrete",
        "expected_tools": ["set_wall_material"],
        "checks": {
            "set_wall_material": {
                "wall_waypoint": lambda v: str(v) in ("wall:left", "wall:back", "wall:right"),
            }
        },
    },
    {
        "id": "E18",
        "intent": "Add a chair facing the sofa",
        "expected_tools": ["place_object"],
        "checks": {
            "place_object": {
                "asset_key": lambda v: "chair" in str(v),
                "anchor_waypoint": lambda v: str(v).startswith("anchor:"),
            }
        },
    },
    {
        "id": "E19",
        "intent": "Save this version as wearstler draft",
        "expected_tools": ["save_state"],
        "checks": {
            "save_state": {
                "name": lambda v: "wearstler" in str(v).lower() or "draft" in str(v).lower(),
            }
        },
    },
    {
        "id": "E20",
        "intent": "Show me the hero view",
        "expected_tools": ["render_view"],
        "checks": {
            "render_view": {
                "view_waypoint": lambda v: "hero" in str(v),
            }
        },
    },
    {
        "id": "E21",
        "intent": "Make the kitchen walls terracotta",
        "expected_tools": ["set_wall_material"],
        "checks": {
            "set_wall_material": {
                "wall_waypoint": lambda v: "kitchen" in str(v) or "back" in str(v),
            }
        },
    },
    {
        "id": "E22",
        "intent": "Set midday lighting",
        "expected_tools": ["set_lighting"],
        "checks": {
            "set_lighting": {
                "preset": lambda v: str(v) == "midday",
            }
        },
    },
    {
        "id": "E23",
        "intent": "Add a coffee table near the sofa",
        "expected_tools": ["place_object"],
        "checks": {
            "place_object": {
                "asset_key": lambda v: "table" in str(v),
            }
        },
    },
    {
        "id": "E24",
        "intent": "Restore the japandi v1 version",
        "expected_tools": ["restore_state"],
        "checks": {
            "restore_state": {
                "name": lambda v: "japandi" in str(v).lower() or "v1" in str(v).lower(),
            }
        },
    },
    {
        "id": "E25",
        "intent": "Add a floor lamp near the entrance",
        "expected_tools": ["place_object"],
        "checks": {
            "place_object": {
                "asset_key": lambda v: "lamp" in str(v),
                "anchor_waypoint": lambda v: str(v).startswith("anchor:"),
            }
        },
    },
]


def run_one(ev: dict, resolver, system_prompt: str) -> dict:
    try:
        resp: ResolverResponse = resolver.resolve(
            messages=[{"role": "user", "content": ev["intent"]}],
            system_prompt=system_prompt,
            tools=[],
        )
        called = [tc.name for tc in resp.tool_calls]

        # Expected tools present?
        tools_ok = all(e in called for e in ev["expected_tools"])

        # Arg checks
        args_ok = True
        for tool_name, arg_checks in ev.get("checks", {}).items():
            matching = [tc for tc in resp.tool_calls if tc.name == tool_name]
            if not matching:
                args_ok = False
                continue
            for key, fn in arg_checks.items():
                if not fn(matching[0].arguments.get(key, "")):
                    args_ok = False

        return {
            "id": ev["id"], "intent": ev["intent"],
            "passed": tools_ok and args_ok,
            "called": called, "expected": ev["expected_tools"],
        }
    except Exception as exc:
        return {"id": ev["id"], "intent": ev["intent"], "passed": False, "error": str(exc)}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", default="anthropic", choices=["anthropic", "gemini", "ollama", "openrouter", "groq"])
    parser.add_argument("--intents", type=int, default=len(EVALS))
    args = parser.parse_args()

    resolver = get_resolver(args.provider)
    sys_prompt = build_system_prompt()
    cases = EVALS[: args.intents]

    results = []
    for ev in cases:
        print(f"  [{ev['id']}] {ev['intent'][:55]:<55}", end=" ", flush=True)
        r = run_one(ev, resolver, sys_prompt)
        results.append(r)
        status = "PASS" if r["passed"] else f"FAIL  called={r.get('called', [])} err={r.get('error', '')}"
        print(status)

    passed = sum(1 for r in results if r["passed"])
    total = len(results)
    pct = round(100 * passed / total) if total else 0
    print(f"\n-- {args.provider}: {passed}/{total} ({pct}%) --")
    if pct < 90:
        sys.exit(1)


if __name__ == "__main__":
    main()
