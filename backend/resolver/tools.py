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
        "description": "Place a furniture item from the asset catalog at an anchor waypoint. Pick the asset using the active profile's object_preferences when unspecified.",
        "input_schema": {
            "type": "object",
            "properties": {
                "asset_key": {"type": "string", "description": "Key from the asset catalog, e.g. 'sofa.linen_low_slung_cream'."},
                "anchor_waypoint": {"type": "string", "description": "Anchor waypoint, e.g. 'anchor:facing_window_1'."},
                "orientation": {"type": "number", "description": "Optional Y-rotation in degrees (0 = north). Defaults to the anchor's orientation."},
            },
            "required": ["asset_key", "anchor_waypoint"],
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
    {
        "name": "query_region",
        "description": "Resolve an ambiguous spatial phrase to a waypoint name. Call this only when you are unsure which waypoint a phrase refers to.",
        "input_schema": {
            "type": "object",
            "properties": {"description": {"type": "string", "description": "Natural-language spatial phrase."}},
            "required": ["description"],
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
