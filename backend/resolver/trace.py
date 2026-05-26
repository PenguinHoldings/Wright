"""Builds the human-readable reasoning trace shown in the chat (the TraceBlock)."""
from .base import TraceItem


def build_trace(name: str, args: dict) -> list[TraceItem]:
    items: list[TraceItem] = []
    if name == "place_object":
        anchor = args.get("anchor_waypoint", "")
        asset = args.get("asset_key", "")
        if anchor:
            items.append(TraceItem("resolved", "resolved", f"placement → {anchor}"))
        items.append(TraceItem("asset", "asset", asset))
        items.append(TraceItem("apply", "apply", f"place_object(asset='{asset}', anchor='{anchor}')"))
    elif name == "set_wall_material":
        mat = args.get("material_spec", {}) or {}
        rel, ref = args.get("relation"), args.get("relative_to")
        wall = f"{rel} {ref}" if rel and ref else args.get("wall_waypoint", "")
        items.append(TraceItem("resolved", "resolved", f"wall → {wall}"))
        items.append(TraceItem("apply", "apply", f"set_wall_material({wall}, '{mat.get('name', '')}')"))
    elif name == "set_floor_material":
        zone = args.get("zone_waypoint", "")
        mat = args.get("material_spec", {}) or {}
        items.append(TraceItem("resolved", "resolved", f"floor → {zone}"))
        items.append(TraceItem("apply", "apply", f"set_floor_material({zone}, '{mat.get('name', '')}')"))
    elif name == "move_object":
        target = args.get("target_waypoint", "")
        items.append(TraceItem("resolved", "resolved", f"move → {target}"))
        items.append(TraceItem("apply", "apply", f"move_object({args.get('item_id', '')}, {target})"))
    elif name == "rotate_object":
        items.append(TraceItem("apply", "apply", f"rotate_object({args.get('item_id', '')}, {args.get('degrees', 0)}°)"))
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
    else:
        items.append(TraceItem("apply", "apply", f"{name}({args})"))
    return items
