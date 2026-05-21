# Real PBR texture sets

Drop scanned material sets here to replace the procedural textures with photoreal ones.

## Where to get them (free, CC0)
- **ambientCG.com** — download "1K-JPG". Files look like `Wood063_1K-JPG_Color.jpg`,
  `..._NormalGL.jpg`, `..._Roughness.jpg`, `..._AmbientOcclusion.jpg`.
- **polyhaven.com/textures** — download 1K. Files look like `oak_diff_1k.jpg`,
  `oak_nor_gl_1k.jpg`, `oak_rough_1k.jpg`, `oak_ao_1k.jpg`.

Use the **OpenGL** normal map (`NormalGL` / `nor_gl`), not DirectX.

## Layout
One folder per material:

```
public/textures/
  carrara/
    Marble012_1K-JPG_Color.jpg
    Marble012_1K-JPG_NormalGL.jpg
    Marble012_1K-JPG_Roughness.jpg
    Marble012_1K-JPG_AmbientOcclusion.jpg
```

You do **not** need to rename — just tell me the folder name + the four filenames and the
material keyword (e.g. "marble"), and I register it in `TEXTURE_SETS` (src/render3d/textures.ts):

```ts
{ match: 'marble', dir: 'carrara', files: {
    albedo: 'Marble012_1K-JPG_Color.jpg',
    normal: 'Marble012_1K-JPG_NormalGL.jpg',
    roughness: 'Marble012_1K-JPG_Roughness.jpg',
    ao: 'Marble012_1K-JPG_AmbientOcclusion.jpg',
} },
```

Any material whose name contains the keyword then renders with the real maps. Everything
else stays procedural. `tile` (metres) can be added to a set to tune real-world scale.
