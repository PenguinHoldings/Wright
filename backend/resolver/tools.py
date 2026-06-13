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
            "Place a furniture item from the asset catalog. PREFER the constraint form for "
            "anything that goes against a wall (sofa, bookshelf, bed, console, art): pass "
            "`against` (a surface waypoint like 'wall:back') with optional `align` "
            "('left'/'center'/'right' or 0..1) and `clearance` (metres). The system aligns "
            "the asset's back face flush to the wall and clamps along its length so the "
            "footprint fits. Use the anchor form (`anchor_waypoint`) for free-standing pieces "
            "and 'facing window' style placements. Pick the asset using the active profile's "
            "object_preferences when the user is unspecific."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "asset_key": {"type": "string", "description": "Key from the asset catalog, e.g. 'sofa.leather_classic'."},
                "against": {"type": "string", "description": "Surface waypoint to align the asset's back face against, e.g. 'wall:back'. Preferred for wall-hugging furniture."},
                "align": {"description": "'left' | 'center' | 'right' or 0..1 along the wall. Default 'center'."},
                "clearance": {"type": "number", "description": "Gap in metres between the asset's back face and the wall. Default 0.05."},
                "anchor_waypoint": {"type": "string", "description": "Anchor waypoint, e.g. 'anchor:facing_window_1'. Use when the asset is NOT against a wall."},
                "orientation": {"type": "number", "description": "Optional Y-rotation override in degrees (0 = north)."},
            },
            "required": ["asset_key"],
        },
    },
    {
        "name": "move_object",
        "description": "Move a placed item to a different anchor waypoint.",
        "input_schema": {
            "type": "object",
            "properties": {
                "item_id": {"type": "string", "description": "Item id from the scene snapshot."},
                "target_waypoint": {"type": "string", "description": "Target anchor waypoint."},
            },
            "required": ["item_id", "target_waypoint"],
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
            "Place a second copy of an existing item beside it (same asset, position nudged so "
            "the two don't overlap). Use for 'add another one', 'duplicate the chair'. "
            "`item_ref` works like delete_object."
        ),
        "input_schema": {
            "type": "object",
            "properties": {"item_ref": {"type": "string", "description": "Item id, category, or 'it'/'that'."}},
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
        "name": "apply_style_profile",
        "description": "Switch the active Style Profile (changes preferred materials, objects, render aesthetic).",
        "input_schema": {
            "type": "object",
            "properties": {"profile_id": {"type": "string"}},
            "required": ["profile_id"],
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
