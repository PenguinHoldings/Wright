"""The tool surface — the typed unit edits the Resolver may emit (the moat, not the model).

Spatial arguments are always waypoint NAMES (e.g. 'wall:back'), never raw coordinates;
the frontend resolves names → geometry through the deterministic waypoint index.
"""

TOOL_SCHEMAS = [
    {
        "name": "set_wall_material",
        "description": (
            "Change the finish of a wall. Identify the wall in ONE of two ways: (a) a direct "
            "surface waypoint name in 'wall_waypoint' (e.g. 'wall:back', 'wall:front', "
            "'wall:left', 'wall:right', 'wall:feature'); or (b) RELATIONALLY, by setting "
            "'relation' + 'relative_to' for phrases like 'the wall opposite the back wall' "
            "(relation='opposite', relative_to='wall:back'). Use the relational form whenever "
            "the user describes a wall by its position relative to another one."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "wall_waypoint": {"type": "string", "description": "Direct surface waypoint name, e.g. 'wall:back'. Omit if using relation+relative_to."},
                "relation": {
                    "type": "string",
                    "enum": ["opposite", "adjacent", "left_of", "right_of"],
                    "description": "Resolve the wall relative to 'relative_to' instead of by name.",
                },
                "relative_to": {"type": "string", "description": "The reference surface waypoint for 'relation', e.g. 'wall:back'."},
                "material_spec": {
                    "type": "object",
                    "properties": {
                        "name": {"type": "string", "description": "Human-readable name, e.g. 'warm terracotta plaster'."},
                        "color": {"type": "string", "description": "Hex color for the 3D view, e.g. '#C97B5A'."},
                        "texture": {"type": "string", "description": "Texture keyword for the render, e.g. 'venetian plaster'."},
                    },
                    "required": ["name", "color"],
                },
            },
            "required": ["material_spec"],
        },
    },
    {
        "name": "set_floor_material",
        "description": "Change the floor finish of a zone identified by a region waypoint (e.g. 'region:living_room').",
        "input_schema": {
            "type": "object",
            "properties": {
                "zone_waypoint": {"type": "string", "description": "Region waypoint name, e.g. 'region:living'."},
                "material_spec": {
                    "type": "object",
                    "properties": {
                        "name": {"type": "string"},
                        "color": {"type": "string"},
                        "texture": {"type": "string"},
                    },
                    "required": ["name", "color"],
                },
            },
            "required": ["zone_waypoint", "material_spec"],
        },
    },
    {
        "name": "place_object",
        "description": (
            "Place a furniture item from the asset catalog. Say WHERE with `at` — one waypoint "
            "for every kind of placement:\n"
            "  • against a wall:        at={'ref':'wall:window_wall','align':'center'}  (align: "
            "'left'/'center'/'right' or 0..1; back face goes flush, clamped to fit)\n"
            "  • a relational wall:     at={'ref':'wall:back','relation':'opposite'}\n"
            "  • facing a focal point:  at={'ref':'focal_point:hearth'}\n"
            "  • flanking a focal point:at={'ref':'focal_point:hearth','relation':'left_of'}\n"
            "  • a named anchor:        at={'ref':'anchor:facing_window_1'}\n"
            "  • the middle of a room:  at={'ref':'region:living_room'}\n"
            "A bare string (at='wall:back') also works. Pick the asset from the active "
            "profile's object_preferences when the user is unspecific."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "asset_key": {"type": "string", "description": "Key from the asset catalog, e.g. 'sofa.leather_classic'."},
                "at": {
                    "type": "object",
                    "description": "Where to place it.",
                    "properties": {
                        "ref": {"type": "string", "description": "The anchoring waypoint: wall:* | anchor:* | focal_point:* | region:*."},
                        "relation": {"type": "string", "enum": ["opposite", "adjacent", "left_of", "right_of"], "description": "Relational walls, or left_of/right_of to flank a focal point."},
                        "relative_to": {"type": "string", "description": "Second waypoint a wall relation is measured from, e.g. 'wall:back'."},
                        "align": {"description": "Along a wall: 'left' | 'center' | 'right' or 0..1. Default 'center'."},
                    },
                    "required": ["ref"],
                },
                "orientation": {"type": "number", "description": "Optional Y-rotation override in degrees (0 = north)."},
                "against": {"type": "string", "description": "DEPRECATED — use `at`. Surface waypoint for the asset's back face."},
                "anchor_waypoint": {"type": "string", "description": "DEPRECATED — use `at`. Anchor waypoint."},
            },
            "required": ["asset_key"],
        },
    },
    {
        "name": "move_object",
        "description": (
            "Move a placed item somewhere else. Identify it with `item_ref` (item id, "
            "category, or 'it'/'that'). Say where with `at` — same waypoint forms as "
            "place_object (wall / relational wall / focal point / anchor / region)."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "item_ref": {"type": "string", "description": "Item id, category ('sofa'), or 'it'/'that'."},
                "at": {
                    "type": "object",
                    "description": "Destination — see place_object `at`.",
                    "properties": {
                        "ref": {"type": "string"},
                        "relation": {"type": "string", "enum": ["opposite", "adjacent", "left_of", "right_of"]},
                        "relative_to": {"type": "string"},
                        "align": {},
                    },
                    "required": ["ref"],
                },
                "target_waypoint": {"type": "string", "description": "DEPRECATED — use `at`. Target anchor waypoint."},
            },
            "required": ["item_ref"],
        },
    },
    {
        "name": "rotate_object",
        "description": (
            "Rotate a placed item by a delta in degrees (positive = counter-clockwise from "
            "above). Use this when the user says 'turn the sofa around', 'rotate it 90°', "
            "or 'face it the other way'. `item_id` accepts either an exact scene item id OR "
            "a category name like 'sofa', 'chair', 'lamp' — the latter targets the most "
            "recently placed item in that category."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "item_id": {"type": "string", "description": "Exact item id, or a category alias ('sofa', 'chair', …)."},
                "degrees": {"type": "number", "description": "Rotation delta in degrees. Common values: 90, 180, -90."},
            },
            "required": ["item_id", "degrees"],
        },
    },
    {
        "name": "delete_object",
        "description": (
            "Remove a placed item from the scene. Identify it with `item_ref`: an exact item "
            "id, a category ('sofa', 'chair', 'lamp', …) which targets the most recently placed "
            "item of that category, or 'it'/'that'/'the last one' for the most recent placement. "
            "Use for 'delete the sofa', 'remove that', 'get rid of the lamp'."
        ),
        "input_schema": {
            "type": "object",
            "properties": {"item_ref": {"type": "string", "description": "Item id, category, or 'it'/'that'/'the last one'."}},
            "required": ["item_ref"],
        },
    },
    {
        "name": "swap_object",
        "description": (
            "Replace a placed item with a different asset, keeping its position and facing "
            "(reflowed to fit the new size). Use for 'swap the sofa for the linen one', "
            "'make that a glass coffee table'. `item_ref` works like delete_object."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "item_ref": {"type": "string", "description": "Item id, category, or 'it'/'that'."},
                "new_asset_key": {"type": "string", "description": "Catalog key of the replacement, e.g. 'sofa.white_linen'."},
            },
            "required": ["item_ref", "new_asset_key"],
        },
    },
    {
        "name": "duplicate_object",
        "description": (
            "Copy an existing item. By default the copy lands beside the original (nudged so "
            "they don't overlap); pass `at` to place it somewhere specific (same waypoint "
            "forms as place_object). Use for 'add another one', 'duplicate the chair', "
            "'put another sofa against the opposite wall'. `item_ref` works like delete_object."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "item_ref": {"type": "string", "description": "Item id, category, or 'it'/'that'."},
                "at": {
                    "type": "object",
                    "description": "Optional destination — see place_object `at`. Omit to drop beside the original.",
                    "properties": {
                        "ref": {"type": "string"},
                        "relation": {"type": "string", "enum": ["opposite", "adjacent", "left_of", "right_of"]},
                        "relative_to": {"type": "string"},
                        "align": {},
                    },
                    "required": ["ref"],
                },
            },
            "required": ["item_ref"],
        },
    },
    {
        "name": "clear_region",
        "description": (
            "Remove every item inside a room. Use for 'clear the living room', 'empty the "
            "bedroom'. Identify the room with a region waypoint (e.g. 'region:living_room')."
        ),
        "input_schema": {
            "type": "object",
            "properties": {"region": {"type": "string", "description": "Region waypoint, e.g. 'region:living'."}},
            "required": ["region"],
        },
    },
    {
        "name": "scale_object",
        "description": (
            "Resize a decorative item by a factor (1.0 = unchanged, 0.5 = half, 2.0 = double). "
            "ONLY art, rugs, and mirrors can be scaled — scaling furniture (sofa, table, chair) "
            "is rejected, since size there is real proportion, not style. Use for 'make the "
            "artwork bigger', 'a larger rug'. `item_ref` works like delete_object."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "item_ref": {"type": "string", "description": "Item id, category ('art','rug','mirror'), or 'it'/'that'."},
                "factor": {"type": "number", "description": "Scale multiplier, clamped to 0.5–2.0."},
            },
            "required": ["item_ref", "factor"],
        },
    },
    {
        "name": "describe_scene",
        "description": (
            "Read-only: return a structured summary of the current scene (rooms, floors, items, "
            "wall finishes, lighting). Use when the user asks 'what's in the room?', 'describe "
            "the living room', 'what have we done so far'. Does NOT change anything. Optionally "
            "scope to one region waypoint."
        ),
        "input_schema": {
            "type": "object",
            "properties": {"region": {"type": "string", "description": "Optional region waypoint to scope to, e.g. 'region:living_room'."}},
        },
    },
    {
        "name": "set_lighting",
        "description": "Set the lighting preset for the space.",
        "input_schema": {
            "type": "object",
            "properties": {
                "preset": {
                    "type": "string",
                    "enum": ["golden_hour", "midday", "evening", "soft_diffuse"],
                    "description": "'golden_hour'=warm late afternoon, 'midday'=bright neutral, 'evening'=warm pools, 'soft_diffuse'=overcast studio.",
                }
            },
            "required": ["preset"],
        },
    },
    {
        "name": "set_lighting_intensity",
        "description": (
            "Brighten or dim the current lighting without changing its preset/mood. `level` is "
            "0..1 (1 = full). Use for 'make it brighter', 'dim the lights a bit', 'too dark'."
        ),
        "input_schema": {
            "type": "object",
            "properties": {"level": {"type": "number", "description": "Brightness 0..1, where 1 is full intensity."}},
            "required": ["level"],
        },
    },
    {
        "name": "set_time_of_day",
        "description": (
            "Set the time of day, driving the sun's angle and warmth (and the ambient light). "
            "`hour` is 0..24 (e.g. 8 = morning, 13 = midday, 18 = sunset, 22 = night). Use for "
            "'show it at sunset', 'what does it look like in the morning', 'make it golden hour'."
        ),
        "input_schema": {
            "type": "object",
            "properties": {"hour": {"type": "number", "description": "Hour of day, 0..24."}},
            "required": ["hour"],
        },
    },
    {
        "name": "apply_style_profile",
        "description": "Switch the active Style Profile (changes preferred materials, objects, render aesthetic).",
        "input_schema": {
            "type": "object",
            "properties": {"profile_id": {"type": "string"}},
            "required": ["profile_id"],
        },
    },
    {
        "name": "undo",
        "description": "Undo the last edit(s) — for 'undo that', 'no go back', 'revert that change'. Each prior turn is one step; pass `n` to undo several.",
        "input_schema": {
            "type": "object",
            "properties": {"n": {"type": "integer", "description": "How many steps to undo. Default 1."}},
        },
    },
    {
        "name": "redo",
        "description": "Redo the last undone edit(s) — for 'redo', 'actually keep that'. Pass `n` to redo several.",
        "input_schema": {
            "type": "object",
            "properties": {"n": {"type": "integer", "description": "How many steps to redo. Default 1."}},
        },
    },
    {
        "name": "save_state",
        "description": "Save the current scene as a named temporal waypoint ('save this', 'remember this version').",
        "input_schema": {
            "type": "object",
            "properties": {"name": {"type": "string", "description": "Short name, lowercase_underscores."}},
            "required": ["name"],
        },
    },
    {
        "name": "restore_state",
        "description": "Restore a previously saved temporal waypoint ('go back', 'undo to ...').",
        "input_schema": {
            "type": "object",
            "properties": {"name": {"type": "string"}},
            "required": ["name"],
        },
    },
    {
        "name": "ask_user",
        "description": (
            "Ask the user ONE visual question when a directive is genuinely ambiguous after "
            "checking CONFIRMED PREFERENCES and REFERENCE LIBRARY MATCHES, or when it conflicts "
            "with a confirmed preference. NEVER ask when the directive is fully specified. "
            "Options should be visual (reference/swatch/asset) whenever possible. At most one "
            "ask_user per turn. The user's choice arrives as this tool's result "
            "('chosen: <label>'); then act on it."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "question": {"type": "string", "description": "One short, concrete question."},
                "target": {"type": "string", "description": "Waypoint or item id to frame in the camera, e.g. 'wall:back'."},
                "options": {
                    "type": "array",
                    "minItems": 2,
                    "maxItems": 4,
                    "items": {
                        "type": "object",
                        "properties": {
                            "label": {"type": "string"},
                            "kind": {"type": "string", "enum": ["reference", "swatch", "asset", "text"]},
                            "ref_id": {"type": "string", "description": "Library reference id (from REFERENCE LIBRARY MATCHES) for kind 'reference'."},
                            "hex": {"type": "string", "description": "Hex colour for kind 'swatch'."},
                            "texture": {"type": "string", "description": "Texture keyword for kind 'swatch', e.g. 'red brick'."},
                            "asset_key": {"type": "string", "description": "Catalog key for kind 'asset'."},
                        },
                        "required": ["label", "kind"],
                    },
                },
            },
            "required": ["question", "options"],
        },
    },
    {
        "name": "render_view",
        "description": "Trigger a photoreal render of the current scene using the active Style Profile.",
        "input_schema": {
            "type": "object",
            "properties": {
                "view_waypoint": {"type": "string", "description": "Optional view waypoint, e.g. 'view:hero_3q'. Omit for current camera."}
            },
            "required": [],
        },
    },
]


def _clean(schema: dict) -> dict:
    out = dict(schema)
    if out.get("required") == []:
        del out["required"]
    return out


def get_tool_schemas(fmt: str = "anthropic") -> list[dict]:
    if fmt == "anthropic":
        return TOOL_SCHEMAS
    if fmt in ("openai", "gemini"):
        return [
            {"type": "function", "function": {"name": t["name"], "description": t["description"], "parameters": _clean(t["input_schema"])}}
            for t in TOOL_SCHEMAS
        ]
    raise ValueError(f"Unknown fmt {fmt!r}")
