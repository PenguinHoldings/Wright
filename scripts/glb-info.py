"""What a GLB is made of: python scripts/glb-info.py a.glb [b.glb …] — size raw and gzipped, extensions, textures, triangles."""
import gzip
import json
import struct
import sys


def info(path: str) -> dict:
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    j = json.loads(b[20 : 20 + n])
    views = j.get("bufferViews", [])
    images = j.get("images", [])
    acc = j.get("accessors", [])
    tris = 0
    for m in j.get("meshes", []):
        for p in m.get("primitives", []):
            i = p.get("indices")
            tris += (acc[i]["count"] if i is not None else acc[p["attributes"]["POSITION"]]["count"]) // 3
    return {
        "file": path.replace("\\", "/").split("/")[-1],
        "raw_kB": len(b) // 1024,
        "gz_kB": len(gzip.compress(b, 6)) // 1024,
        "ext": j.get("extensionsUsed", []),
        "images": [(i.get("mimeType", "?").split("/")[-1], views[i["bufferView"]]["byteLength"] // 1024) for i in images if "bufferView" in i],
        "tris": tris,
        "meshes": len(j.get("meshes", [])),
        "materials": len(j.get("materials", [])),
    }


if __name__ == "__main__":
    for p in sys.argv[1:]:
        try:
            print(info(p))
        except Exception as e:  # noqa: BLE001
            print(p, "unreadable:", e)
