import os
from anthropic import Anthropic
from .provider import Resolver, ResolverResponse, TraceItem, ToolCall
from .tools import get_tool_schemas

_client: Anthropic | None = None

HAIKU = "claude-haiku-4-5-20251001"
SONNET = "claude-sonnet-4-6"


def _get_client() -> Anthropic:
    global _client
    if _client is None:
        _client = Anthropic(api_key=os.environ["ANTHROPIC_API_KEY"])
    return _client


class AnthropicResolver(Resolver):
    def __init__(self, model: str = HAIKU, _can_escalate: bool = True):
        self.model = model
        self._can_escalate = _can_escalate

    def resolve(
        self, messages: list[dict], system_prompt: str, tools: list[dict]
    ) -> ResolverResponse:
        client = _get_client()
        response = client.messages.create(
            model=self.model,
            max_tokens=4096,
            system=system_prompt,
            messages=messages,
            tools=get_tool_schemas("anthropic"),
        )

        tool_blocks = [b for b in response.content if b.type == "tool_use"]
        text_blocks = [b for b in response.content if b.type == "text"]

        # Escalate to Sonnet if Haiku returned no tool calls (likely ambiguous)
        if not tool_blocks and self._can_escalate and self.model == HAIKU:
            escalated = AnthropicResolver(model=SONNET, _can_escalate=False)
            return escalated.resolve(messages, system_prompt, tools)

        trace: list[TraceItem] = []
        tool_calls: list[ToolCall] = []
        for block in tool_blocks:
            trace.extend(_build_trace(block.name, block.input))
            tool_calls.append(ToolCall(name=block.name, arguments=block.input))

        message = text_blocks[0].text if text_blocks else None
        return ResolverResponse(trace=trace, tool_calls=tool_calls, message=message)


def _build_trace(name: str, args: dict) -> list[TraceItem]:
    items: list[TraceItem] = []
    if name == "place_object":
        anchor = args.get("anchor_waypoint", "")
        asset = args.get("asset_key", "")
        if anchor:
            items.append(TraceItem("resolved", "resolved", f'placement → {anchor}'))
        items.append(TraceItem("asset", "asset", asset))
        items.append(TraceItem("apply", "apply", f"place_object(asset='{asset}', anchor='{anchor}')"))
    elif name == "set_wall_material":
        wall = args.get("wall_waypoint", "")
        mat = args.get("material_spec", {})
        items.append(TraceItem("resolved", "resolved", f"wall → {wall}"))
        items.append(TraceItem("apply", "apply", f"set_wall_material({wall}, '{mat.get('name', '')}')"))
    elif name == "set_floor_material":
        zone = args.get("zone_waypoint", "")
        mat = args.get("material_spec", {})
        items.append(TraceItem("resolved", "resolved", f"floor → {zone}"))
        items.append(TraceItem("apply", "apply", f"set_floor_material({zone}, '{mat.get('name', '')}')"))
    elif name == "move_object":
        target = args.get("target_waypoint", "")
        items.append(TraceItem("resolved", "resolved", f"move → {target}"))
        items.append(TraceItem("apply", "apply", f"move_object({args.get('item_id', '')}, {target})"))
    elif name == "render_view":
        view = args.get("view_waypoint") or "current camera"
        items.append(TraceItem("apply", "apply", f"render_view({view})"))
    elif name == "save_state":
        items.append(TraceItem("apply", "apply", f"save_state('{args.get('name', '')}')"))
    elif name == "restore_state":
        items.append(TraceItem("apply", "apply", f"restore_state('{args.get('name', '')}')"))
    elif name == "apply_style_profile":
        items.append(TraceItem("apply", "apply", f"apply_style_profile('{args.get('profile_id', '')}')"))
    elif name == "set_lighting":
        items.append(TraceItem("apply", "apply", f"set_lighting('{args.get('preset', '')}')"))
    elif name == "query_region":
        items.append(TraceItem("info", "query", f'resolving "{args.get("description", "")}"…'))
    elif name == "list_scene":
        items.append(TraceItem("info", "list", "reading scene state…"))
    else:
        items.append(TraceItem("apply", "apply", f"{name}({args})"))
    return items
