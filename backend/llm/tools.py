"""Shared tool schemas for all LLM providers."""

TOOL_SCHEMAS = [
    {
        "name": "list_scene",
        "description": (
            "Returns the current scene state: zones with names, walls with semantic labels, "
            "placed items, the full spatial waypoint registry, and named temporal waypoints. "
            "Call once at conversation start to ground yourself."
        ),
        "input_schema": {"type": "object", "properties": {}, "required": []},
    },
    {
        "name": "query_region",
        "description": (
            "Resolves a natural-language spatial reference to a waypoint name. "
            "E.g. 'the back wall' → 'wall:back', 'near the window' → 'anchor:facing_window_1'. "
            "Call this when you are not certain which waypoint to use."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "description": {
                    "type": "string",
                    "description": "Natural-language description of the region.",
                }
            },
            "required": ["description"],
        },
    },
    {
        "name": "set_wall_material",
        "description": "Changes the material finish of a wall identified by a spatial waypoint (e.g. 'wall:back').",
        "input_schema": {
            "type": "object",
            "properties": {
                "wall_waypoint": {
                    "type": "string",
                    "description": "Spatial waypoint name for the wall (e.g. 'wall:back', 'wall:left').",
                },
                "material_spec": {
                    "type": "object",
                    "description": "Material specification.",
                    "properties": {
                        "name": {"type": "string", "description": "Human-readable name (e.g. 'warm cream plaster')."},
                        "color": {"type": "string", "description": "Hex color for the 3D editor (e.g. '#F5ECD7')."},
                        "texture": {"type": "string", "description": "Texture keyword for the AI render (e.g. 'venetian stucco')."},
                    },
                    "required": ["name", "color"],
                },
            },
            "required": ["wall_waypoint", "material_spec"],
        },
    },
    {
        "name": "set_floor_material",
        "description": "Changes the floor finish of a zone identified by a spatial waypoint (e.g. 'region:living_room').",
        "input_schema": {
            "type": "object",
            "properties": {
                "zone_waypoint": {
                    "type": "string",
                    "description": "Spatial waypoint name for the zone (e.g. 'region:living_room').",
                },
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
        "description": "Places a furniture item from the asset catalog at a spatial anchor waypoint.",
        "input_schema": {
            "type": "object",
            "properties": {
                "asset_key": {
                    "type": "string",
                    "description": (
                        "Key from the asset catalog (e.g. 'sofa.linen_low_slung_cream', "
                        "'table.round_oak_coffee'). Use list_scene to see available assets."
                    ),
                },
                "anchor_waypoint": {
                    "type": "string",
                    "description": (
                        "Spatial anchor waypoint for placement "
                        "(e.g. 'anchor:facing_window_1', 'anchor:center_living')."
                    ),
                },
                "orientation": {
                    "type": "number",
                    "description": "Y-axis rotation in degrees (0=north). Defaults to anchor default.",
                },
            },
            "required": ["asset_key", "anchor_waypoint"],
        },
    },
    {
        "name": "move_object",
        "description": "Moves a placed item to a different spatial anchor waypoint.",
        "input_schema": {
            "type": "object",
            "properties": {
                "item_id": {
                    "type": "string",
                    "description": "Pascal node ID of the item (from list_scene).",
                },
                "target_waypoint": {
                    "type": "string",
                    "description": "Target spatial anchor waypoint.",
                },
            },
            "required": ["item_id", "target_waypoint"],
        },
    },
    {
        "name": "set_lighting",
        "description": "Sets the lighting preset for the space. Affects 3D view shading and AI render.",
        "input_schema": {
            "type": "object",
            "properties": {
                "preset": {
                    "type": "string",
                    "enum": ["golden_hour", "midday", "evening", "soft_diffuse"],
                    "description": (
                        "'golden_hour'=warm late afternoon, 'midday'=bright neutral, "
                        "'evening'=warm pools, 'soft_diffuse'=overcast studio."
                    ),
                }
            },
            "required": ["preset"],
        },
    },
    {
        "name": "apply_style_profile",
        "description": "Switches the active Style Profile. Changes preferred materials, objects, and render aesthetic.",
        "input_schema": {
            "type": "object",
            "properties": {
                "profile_id": {
                    "type": "string",
                    "enum": ["japandi", "tadao_ando", "kelly_wearstler"],
                }
            },
            "required": ["profile_id"],
        },
    },
    {
        "name": "save_state",
        "description": "Saves the current scene state as a named temporal waypoint. Use when the user says 'save this' or 'remember this version'.",
        "input_schema": {
            "type": "object",
            "properties": {
                "name": {
                    "type": "string",
                    "description": "Short name (lowercase, underscores) e.g. 'japandi_v1', 'before_sofa'.",
                }
            },
            "required": ["name"],
        },
    },
    {
        "name": "restore_state",
        "description": "Restores the scene to a previously saved temporal waypoint. Use when the user says 'go back' or 'undo'.",
        "input_schema": {
            "type": "object",
            "properties": {
                "name": {
                    "type": "string",
                    "description": "Name of the saved state to restore.",
                }
            },
            "required": ["name"],
        },
    },
    {
        "name": "render_view",
        "description": "Triggers a photoreal AI render of the current scene state using the active Style Profile.",
        "input_schema": {
            "type": "object",
            "properties": {
                "view_waypoint": {
                    "type": "string",
                    "description": "Optional named camera (e.g. 'view:hero_3q', 'view:kitchen'). Omit to use current camera.",
                }
            },
            "required": [],
        },
    },
]


def _clean_params(schema: dict) -> dict:
    """Strip empty required lists — some APIs (OpenRouter, Ollama) reject them."""
    out = dict(schema)
    if "required" in out and out["required"] == []:
        del out["required"]
    return out


def get_tool_schemas(fmt: str = "anthropic") -> list[dict]:
    """Return tool schemas formatted for the requested provider."""
    if fmt == "anthropic":
        return TOOL_SCHEMAS
    if fmt in ("openai", "gemini", "ollama", "openrouter"):
        return [
            {
                "type": "function",
                "function": {
                    "name": t["name"],
                    "description": t["description"],
                    "parameters": _clean_params(t["input_schema"]),
                },
            }
            for t in TOOL_SCHEMAS
        ]
    raise ValueError(f"Unknown fmt {fmt!r}")
