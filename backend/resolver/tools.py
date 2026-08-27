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
        "name": "add_opening",
        "description": (
            "Add a door or window to a wall. Address the wall the SAME way as set_wall_material: "
            "a direct 'wall_waypoint' (e.g. 'wall:back', 'wall:left'), or 'relation'+'relative_to'. "
            "Omit width/height/position to use sensible defaults (door 0.9x2.1 m, window 1.2x1.4 m "
            "with a 0.9 m sill) placed in the first free spot on the wall. Give 'position' (0..1 "
            "along the wall) and 'width'/'height'/'sill' (metres) only when the user is specific. "
            "The edit is refused if it will not fit clear of the wall ends and other openings."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "type": {"type": "string", "enum": ["door", "window"]},
                "wall_waypoint": {"type": "string", "description": "Direct surface waypoint, e.g. 'wall:back'. Omit if using relation+relative_to."},
                "relation": {"type": "string", "enum": ["opposite", "adjacent", "left_of", "right_of"]},
                "relative_to": {"type": "string", "description": "Reference surface for 'relation'."},
                "position": {"type": "number", "description": "Centre along the wall, 0 (start) to 1 (end). Optional."},
                "width": {"type": "number", "description": "Metres. Optional."},
                "height": {"type": "number", "description": "Metres. Optional."},
                "sill": {"type": "number", "description": "Window sill height in metres (ignored for doors). Optional."},
            },
            "required": ["type"],
        },
    },
    {
        "name": "move_opening",
        "description": (
            "Slide an existing door/window along its wall to a new 'position' (0..1). Address the "
            "wall like set_wall_material, then pick the opening with 'opening_type' (door|window) "
            "and 'index' (0 = first from the wall start; default 0). Refused if it would collide."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "wall_waypoint": {"type": "string"},
                "relation": {"type": "string", "enum": ["opposite", "adjacent", "left_of", "right_of"]},
                "relative_to": {"type": "string"},
                "opening_type": {"type": "string", "enum": ["door", "window"], "description": "Narrow to doors or windows on the wall. Optional."},
                "index": {"type": "integer", "description": "Which one along the wall (0-based from the start). Default 0."},
                "position": {"type": "number", "description": "New centre, 0..1 along the wall."},
            },
            "required": ["position"],
        },
    },
    {
        "name": "resize_opening",
        "description": (
            "Change the size of an existing door/window. Address the wall + opening like "
            "move_opening (wall_waypoint/relation, opening_type, index), then give any of 'width', "
            "'height', 'sill' (metres). Refused if the new width no longer fits the wall."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "wall_waypoint": {"type": "string"},
                "relation": {"type": "string", "enum": ["opposite", "adjacent", "left_of", "right_of"]},
                "relative_to": {"type": "string"},
                "opening_type": {"type": "string", "enum": ["door", "window"]},
                "index": {"type": "integer"},
                "width": {"type": "number"},
                "height": {"type": "number"},
                "sill": {"type": "number"},
            },
            "required": [],
        },
    },
    {
        "name": "remove_opening",
        "description": (
            "Remove an existing door/window. Address the wall + opening like move_opening "
            "(wall_waypoint/relation, opening_type, index)."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "wall_waypoint": {"type": "string"},
                "relation": {"type": "string", "enum": ["opposite", "adjacent", "left_of", "right_of"]},
                "relative_to": {"type": "string"},
                "opening_type": {"type": "string", "enum": ["door", "window"]},
                "index": {"type": "integer"},
            },
            "required": [],
        },
    },
    {
        "name": "layout_kitchen",
        "description": (
            "Fill a kitchen with editable base + wall cabinet units along its best clear wall — "
            "the fitted run the user can then move, swap or delete. Identify the kitchen by region "
            "waypoint (e.g. 'region:kitchen'). Re-running replaces the existing cabinets. Add "
            "appliances and an island separately with place_object using the kitchen asset keys "
            "(cabinet.island, appliance.fridge, appliance.cooker, appliance.dishwasher)."
        ),
        "input_schema": {
            "type": "object",
            "properties": {"zone_waypoint": {"type": "string", "description": "Kitchen region waypoint, e.g. 'region:kitchen'."}},
            "required": ["zone_waypoint"],
        },
    },
    {
        "name": "place_object",
        "description": (
            "Place a generic built-in furniture item from the asset catalog — the fallback for "
            "quick staging or when add_to_room finds no real product (add_to_room is the default "
            "for furniture, since it binds a real, priced product). Say WHERE with `at` — one "
            "waypoint for every kind of placement:\n"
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
        "name": "furnish_room",
        "description": (
            "Furnish ONE room as a composed ensemble — the preferred tool whenever the "
            "directive is to furnish/stage/design a room (not a single-item add). Emit a "
            "declarative spec; the editor compiles it deterministically: seating_group = "
            "sofa on the best wall + rug under the seat fronts + coffee table + armchair(s) "
            "angled toward the sofa + side table + lamp + corner plant; bed_wall = bed "
            "centred + nightstands both sides + wardrobe on a windowless wall; dining_set = "
            "table + chairs around it; corner_accents = plant + floor lamp in free corners. "
            "Idempotent: pieces the room already has are KEPT, not duplicated — so it is "
            "also how you re-stage a room while keeping what the user likes. Pick specific "
            "asset keys per role in `assets` to control the look (e.g. {'sofa': "
            "'sofa.white_linen', 'rug': 'rug.sage_wool'}); omit a role to let the compiler "
            "choose. Do NOT hand-place staging pieces one by one with place_object."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "region": {"type": "string", "description": "Region waypoint, e.g. 'region:living_room'."},
                "groups": {
                    "type": "array",
                    "minItems": 1,
                    "items": {
                        "type": "object",
                        "properties": {
                            "template": {"type": "string", "enum": ["seating_group", "bed_wall", "dining_set", "corner_accents"]},
                            "wall": {"type": "string", "description": "Optional wall waypoint for the anchor piece (sofa/bed). Omit to auto-pick (seating faces the windows)."},
                            "seats": {"type": "integer", "description": "seating_group: total seats (default 4). dining_set: 4 or 6."},
                            "assets": {
                                "type": "object",
                                "description": "Optional explicit catalog keys by role: sofa, chair, rug, coffee_table, side_table, lamp, plant, bed, nightstand, wardrobe, table.",
                                "additionalProperties": {"type": "string"},
                            },
                        },
                        "required": ["template"],
                    },
                },
            },
            "required": ["region", "groups"],
        },
    },
    {
        "name": "design_services",
        "description": (
            "Design the MEP services for the WHOLE flat in one pass — power, lighting, "
            "cooling and water. Use this for any whole-flat services directive ('do the "
            "electrical', 'sort out the plumbing', 'design the services') and as part of a "
            "full fit-out. It decides what each room needs from what the room is FOR — "
            "socket density by room use and area, a light switch at every door, ceiling "
            "points per m², a split AC on an exterior wall in every habitable room (Cairo "
            "summer design temperature ~40 C), no general sockets in wet rooms, and supply "
            "plus drainage at every fixture — and it places every point from the room's own "
            "geometry. Takes no arguments; it reads the scene. "
            "Do NOT place services with individual annotate_construction calls when the user "
            "asks for services across the flat — use this. Keep annotate_construction for "
            "single, specific requests ('add a socket behind the TV') and for wall removals."
        ),
        "input_schema": {"type": "object", "properties": {}},
    },
    {
        "name": "design_apartment",
        "description": (
            "Design the WHOLE apartment in one compile — the required tool for whole-space "
            "directives ('design the apartment', 'furnish everything'). One call: an "
            "optional palette applied to every wall and floor, plus a furnish_room spec per "
            "room. Never paint walls one by one or stage rooms with individual place_object "
            "calls for these directives. Rooms typically get: living → seating_group (+ "
            "dining_set if the room is large), bedrooms → bed_wall + corner_accents, "
            "kitchen → corner_accents."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "palette": {
                    "type": "object",
                    "description": "Applied to EVERY wall/floor. Omit either to leave as-is.",
                    "properties": {
                        "walls": {
                            "type": "object",
                            "properties": {"name": {"type": "string"}, "color": {"type": "string"}, "texture": {"type": "string"}},
                            "required": ["name", "color"],
                        },
                        "floors": {
                            "type": "object",
                            "properties": {"name": {"type": "string"}, "color": {"type": "string"}, "texture": {"type": "string"}},
                            "required": ["name", "color"],
                        },
                    },
                },
                "rooms": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "region": {"type": "string"},
                            "groups": {
                                "type": "array",
                                "items": {
                                    "type": "object",
                                    "properties": {
                                        "template": {"type": "string", "enum": ["seating_group", "bed_wall", "dining_set", "corner_accents"]},
                                        "wall": {"type": "string"},
                                        "seats": {"type": "integer"},
                                        "assets": {"type": "object", "additionalProperties": {"type": "string"}},
                                    },
                                    "required": ["template"],
                                },
                            },
                        },
                        "required": ["region", "groups"],
                    },
                },
            },
            "required": ["rooms"],
        },
    },
    {
        "name": "add_to_room",
        "description": (
            "The DEFAULT way to add furniture: bind a REAL, buyable retail product from the "
            "scraped Egyptian price catalog (IKEA Egypt, Ariika, Cleopatra…). Searches the price "
            "book by keywords, places a clean category proxy INSTANTLY (no cost), and BINDS the "
            "real product so the bill prices it EXACTLY and links to the retailer. Use it for any "
            "furniture add ('add a 3-seat sofa', 'an oak dining table', 'an IKEA wardrobe') so the "
            "bill is exact out of the box — just as fast as place_object but with a real price "
            "attached. If it reports no product matched, fall back to place_object. Say WHERE with "
            "`at` (same forms as place_object); omitted, the item lands in the middle of the "
            "largest room."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Product search keywords, e.g. 'ikea 3-seat sofa dark grey'."},
                "category": {"type": "string", "description": "Optional category filter, e.g. 'sofa', 'lamp'."},
                "at": {
                    "type": "object",
                    "description": "Where to place it — same waypoint forms as place_object.",
                    "properties": {
                        "ref": {"type": "string", "description": "wall:* | anchor:* | focal_point:* | region:*."},
                        "relation": {"type": "string", "enum": ["opposite", "adjacent", "left_of", "right_of"]},
                        "relative_to": {"type": "string"},
                        "align": {"description": "Along a wall: 'left' | 'center' | 'right' or 0..1."},
                    },
                    "required": ["ref"],
                },
                "dimensions": {
                    "type": "object",
                    "description": "Real product dimensions in METRES if the user stated them (spec-sheet accuracy beats the category default).",
                    "properties": {
                        "width": {"type": "number"},
                        "depth": {"type": "number"},
                        "height": {"type": "number"},
                    },
                    "required": ["width", "depth", "height"],
                },
            },
            "required": ["query"],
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
        "name": "annotate_construction",
        "description": (
            "Add a CONSTRUCTION-INTENT annotation to the scene — the buildable markup a "
            "contractor quotes against and Wright verifies (wall removals, electrical/water/AC "
            "points). Use when the user describes structural or MEP work: 'knock down the "
            "wall between the living room and kitchen', 'add outlets on the back wall', 'put a "
            "light switch by the door', 'AC in the master bedroom', 'a drain for the kitchen "
            "sink'. `kind` is one of: remove_wall, add_outlet, add_switch, light_point, "
            "ac_unit, drainage_point, plumbing_point. Say WHERE with `at`: a wall waypoint "
            "(wall:*, or relation+relative_to) for wall removals and wall-mounted points; a "
            "region waypoint (region:*) for ceiling/floor points (light_point, drainage). "
            "remove_wall is ALWAYS flagged for structural verification — Wright quantifies and "
            "specifies, a human engineer certifies. One annotation per call."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "kind": {
                    "type": "string",
                    "enum": ["remove_wall", "add_outlet", "add_switch", "light_point", "ac_unit", "drainage_point", "plumbing_point"],
                    "description": "The construction action.",
                },
                "at": {
                    "type": "object",
                    "description": "Where — a wall waypoint (wall removals, outlets, switches, AC) or a region waypoint (light/drain points). Same forms as place_object `at`.",
                    "properties": {
                        "ref": {"type": "string", "description": "wall:* for wall work, region:* for room points."},
                        "relation": {"type": "string", "enum": ["opposite", "adjacent", "left_of", "right_of"]},
                        "relative_to": {"type": "string"},
                        "align": {"description": "Along a wall: 'left' | 'center' | 'right' or 0..1. Default center."},
                    },
                    "required": ["ref"],
                },
                "note": {"type": "string", "description": "Optional spec, e.g. 'double socket', 'split AC 1.5HP', 'confirm load-bearing'."},
            },
            "required": ["kind", "at"],
        },
    },
    {
        "name": "remove_annotation",
        "description": (
            "Remove a construction annotation. Identify it with `annotation_ref`: an exact "
            "annotation id, a kind ('add_outlet', 'remove_wall', …) to drop the most recent of "
            "that kind, or 'last'/'it' for the most recent. Use for 'remove that outlet', "
            "'cancel the wall removal', 'undo the last annotation'."
        ),
        "input_schema": {
            "type": "object",
            "properties": {"annotation_ref": {"type": "string", "description": "Annotation id, kind, or 'last'/'it'."}},
            "required": ["annotation_ref"],
        },
    },
    {
        "name": "set_budget",
        "description": (
            "Set (or clear) the project's target budget in EGP. When the user names a total "
            "fit-out budget — 'design this for 400k', 'keep the whole thing under 250,000 EGP', "
            "'my budget is 1.2 million' — call this. Wright then fits the finish grades across "
            "the scope to land under it (premium on the biggest/most-visible surfaces first), "
            "and the LIVE BILL TOTAL reflects that budget-fit mix. Pass amount_egp=0 to clear "
            "the budget and go back to a single uniform grade. Setting a budget does not change "
            "furniture choices — swap items with swap_object if the budget still can't be met."
        ),
        "input_schema": {
            "type": "object",
            "properties": {"amount_egp": {"type": "number", "description": "Target total in EGP, or 0 to clear."}},
            "required": ["amount_egp"],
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
