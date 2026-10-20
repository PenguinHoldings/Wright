"""Slimming a model's textures (services/glb_slim.py): smaller, same structure, never broken."""
import io
import json
import random
import struct

from PIL import Image

from services.glb_slim import sizes, slim


def _glb(side: int, mime: str = "image/jpeg") -> bytes:
    """A one-triangle GLB carrying one noisy `side`-pixel texture, laid out geometry first."""
    rnd = random.Random(7)
    im = Image.frombytes("RGB", (side, side), bytes(rnd.getrandbits(8) for _ in range(side * side * 3)))
    buf = io.BytesIO()
    im.save(buf, "JPEG" if mime == "image/jpeg" else "WEBP", quality=90)
    image = buf.getvalue()
    geometry = struct.pack("<9f", 0, 0, 0, 1, 0, 0, 0, 1, 0)
    pad = b"\x00" * (-len(geometry) % 4)
    binary = geometry + pad + image
    binary += b"\x00" * (-len(binary) % 4)
    doc = {
        "asset": {"version": "2.0"},
        "buffers": [{"byteLength": len(binary)}],
        "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": len(geometry)}, {"buffer": 0, "byteOffset": len(geometry) + len(pad), "byteLength": len(image)}],
        "accessors": [{"bufferView": 0, "componentType": 5126, "count": 3, "type": "VEC3"}],
        "images": [{"bufferView": 1, "mimeType": mime}],
        "textures": [{"source": 0}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}}]}],
    }
    text = json.dumps(doc).encode()
    text += b" " * (-len(text) % 4)
    total = 12 + 8 + len(text) + 8 + len(binary)
    return b"glTF" + struct.pack("<II", 2, total) + struct.pack("<I", len(text)) + b"JSON" + text + struct.pack("<I", len(binary)) + b"BIN\x00" + binary


def _geometry(glb: bytes) -> bytes:
    n = struct.unpack_from("<I", glb, 12)[0]
    doc = json.loads(glb[20 : 20 + n])
    v = doc["bufferViews"][0]
    start = 20 + n + 8 + v["byteOffset"]
    return glb[start : start + v["byteLength"]]


def test_a_large_texture_is_scaled_down_and_the_shape_is_untouched():
    big = _glb(512)
    small = slim(big, max_side=128)
    assert len(small) < len(big) / 2
    assert [(m, w, h) for m, w, h, _ in sizes(small)] == [("image/jpeg", 128, 128)]
    assert _geometry(small) == _geometry(big)
    # The file says its own length, and every view sits on a four-byte boundary inside the buffer.
    assert struct.unpack_from("<I", small, 8)[0] == len(small)
    doc = json.loads(small[20 : 20 + struct.unpack_from("<I", small, 12)[0]])
    assert all(v["byteOffset"] % 4 == 0 and v["byteOffset"] + v["byteLength"] <= doc["buffers"][0]["byteLength"] for v in doc["bufferViews"])


def test_a_texture_already_small_enough_is_left_exactly_as_it_was():
    glb = _glb(128, "image/webp")
    assert slim(glb, max_side=256) is glb


def test_anything_that_is_not_a_glb_comes_back_unchanged():
    for junk in (b"", b"not a model", b"glTF" + b"\x00" * 30):
        assert slim(junk) is junk
