const ICONS: Record<string, string> = {
  'mesh.webp': '<path d="M4 7 12 3l8 4-8 4-8-4Zm0 5 8 4 8-4M4 17l8 4 8-4"/>',
  'floorplan.webp': '<path d="M4 4h16v16H4zM10 4v7h10M4 14h6v6"/>',
  'rotate.webp': '<path d="M20 7v5h-5M4 17v-5h5M6.1 9a7 7 0 0 1 11.8-2L20 9M4 15l2.1 2A7 7 0 0 0 18 15"/>',
  'topview.webp': '<path d="m12 3 9 5-9 5-9-5 9-5Zm-7 9 7 4 7-4M5 16l7 4 7-4"/>',
  'select.webp': '<path d="m5 3 14 9-6 2-3 6-5-17Z"/>',
  'zone.webp': '<path d="M4 5h16v14H4zM9 5v8h11M4 13h5"/>',
}

export async function GET(_request: Request, context: { params: Promise<{ name: string }> }) {
  const { name } = await context.params
  const path = ICONS[name]
  if (!path) return new Response('not found', { status: 404 })
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`
  return new Response(svg, {
    headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=31536000, immutable' },
  })
}
