/**
 * Developer surface flag. Anything that's a build/debug affordance — model & provider pickers,
 * the PBR/Procedural texture switch, the destructive Reset — renders only when the URL carries
 * `?dev`. The product surface (view chips, Shop, Render, the composer, an editable project name)
 * stays clean so a session recording shows a designer's tool, not developer furniture.
 */
export const DEV = new URLSearchParams(location.search).has('dev')
