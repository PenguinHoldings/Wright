"""Tool schemas for the designer agent. Tools edit a Design's CHOICES — never geometry, SKUs or
prices. They execute in the browser against the engine; results come back as tool messages."""

GRADES = ["lux", "super_lux", "ultra_super_lux"]

TOOLS: list[dict] = [
    {
        "name": "recommend_look",
        "description": "Recommend looks for this person, best first, each with a one-line reason. Use when they describe taste, share photos, or ask which look suits them.",
        "parameters": {
            "type": "object",
            "properties": {
                "ranked": {
                    "type": "array", "minItems": 1, "maxItems": 4,
                    "items": {
                        "type": "object",
                        "properties": {"look_id": {"type": "string"}, "reason": {"type": "string"}},
                        "required": ["look_id", "reason"],
                    },
                },
            },
            "required": ["ranked"],
        },
    },
    {
        "name": "set_look",
        "description": "Switch the whole home to another look. Resets product choices (they belong to a look); keeps plan, grades and budget.",
        "parameters": {"type": "object", "properties": {"look_id": {"type": "string"}}, "required": ["look_id"]},
    },
    {
        "name": "set_grade",
        "description": "Set the finishing grade for the whole home, or one room if room_id is given. Resets choices in that scope to the grade's defaults.",
        "parameters": {
            "type": "object",
            "properties": {"grade": {"type": "string", "enum": GRADES}, "room_id": {"type": "string"}},
            "required": ["grade"],
        },
    },
    {
        "name": "list_options",
        "description": "List the vetted options for a furniture slot or finish surface in a room. The ONLY source of option ids for swap.",
        "parameters": {
            "type": "object",
            "properties": {"room_id": {"type": "string"}, "target": {"type": "string", "description": "A slot (sofa, rug, bed…) or surface (floor, walls, ceiling, bath_walls, kitchen_fronts, doors…)"}},
            "required": ["room_id", "target"],
        },
    },
    {
        "name": "swap",
        "description": "Swap a slot or surface to one of the ids list_options returned. scope 'home' applies a finish to every room with that surface.",
        "parameters": {
            "type": "object",
            "properties": {
                "room_id": {"type": "string"}, "target": {"type": "string"}, "option_id": {"type": "string"},
                "scope": {"type": "string", "enum": ["room", "home"]},
            },
            "required": ["room_id", "target", "option_id"],
        },
    },
    {
        "name": "set_layout",
        "description": "Use another furniture layout for a room (ids are listed in the design summary).",
        "parameters": {"type": "object", "properties": {"room_id": {"type": "string"}, "layout_id": {"type": "string"}}, "required": ["room_id", "layout_id"]},
    },
    {
        "name": "fit_budget",
        "description": "Fit the design to a total budget in EGP by choosing a grade per room. priorities: room ids or room types to spend on first. The arithmetic is done for you.",
        "parameters": {
            "type": "object",
            "properties": {"budget_egp": {"type": "number"}, "priorities": {"type": "array", "items": {"type": "string"}}},
            "required": ["budget_egp"],
        },
    },
    {
        "name": "adjust_taste",
        "description": "Taste designs only (the summary has a 'Taste:' line): move the person's taste along one plain slider and re-pick the whole home from it. light: darker (-) ↔ lighter (+); bold: calmer (-) ↔ bolder (+); warm: cooler (-) ↔ warmer (+). amount -1…1 (0.5 is a clear step).",
        "parameters": {
            "type": "object",
            "properties": {"slider": {"type": "string", "enum": ["light", "bold", "warm"]}, "amount": {"type": "number", "minimum": -1, "maximum": 1}},
            "required": ["slider", "amount"],
        },
    },
    {
        "name": "never",
        "description": "Taste designs only: exclude something everywhere, for good ('no grey', 'I hate gold'). chip is one of: grey, gold, chrome, dark_wood, black, gloss, pattern, marble, rattan, velvet, leather, bright.",
        "parameters": {"type": "object", "properties": {"chip": {"type": "string"}}, "required": ["chip"]},
    },
    {
        "name": "pin",
        "description": "Taste designs only: pin a specific piece the person loves (an id from list_options) so it goes in wherever it fits.",
        "parameters": {"type": "object", "properties": {"option_id": {"type": "string"}}, "required": ["option_id"]},
    },
    {
        "name": "read_bill",
        "description": "Read the real bill and contractor package: the whole-home total by trade, one trade's bill-of-quantities lines (trade: electrical, plumbing, floors, paint, gypsum, aluminium, doors, kitchen, bathrooms, ac …), or one room's furniture cost and service points (room_id). The first line is a complete answer. Use it for any question about cost, quantities, sockets, lights, AC or drawings — never compute these yourself.",
        "parameters": {"type": "object", "properties": {"trade": {"type": "string"}, "room_id": {"type": "string"}}},
    },
    {
        "name": "ask_user",
        "description": "Ask one short question when the request is genuinely ambiguous. Offer 2–4 choices. Ends your turn.",
        "parameters": {
            "type": "object",
            "properties": {"question": {"type": "string"}, "choices": {"type": "array", "minItems": 2, "maxItems": 4, "items": {"type": "string"}}},
            "required": ["question", "choices"],
        },
    },
]

TOOL_NAMES = [t["name"] for t in TOOLS]


def openai_tools() -> list[dict]:
    return [{"type": "function", "function": t} for t in TOOLS]
