/**
 * The review message — what the agent is shown after a round that changed the room.
 *
 * WHY IT READS LIKE AN INVENTORY. The first version asked the model to judge its own work and
 * handed it the words to approve with ("if it is genuinely right, say so"). Given a room
 * containing nothing but two finish changes, a model replied that the room was "genuinely
 * right: seating is composed around the rug and coffee table, circulation remains clear" —
 * describing furniture that had never been placed, and ending the turn on it.
 *
 * So this never asks whether the model is happy. It counts what is in each room and states it,
 * naming empty roles outright. An opinion can be talked around; "seating: NONE" cannot.
 */

/** What a room needs to be livable, and the catalogue categories that satisfy each. */
export const REVIEW_ROLES: [string, string[]][] = [
  ['seating', ['sofa', 'armchair', 'chair', 'stool']],
  ['surface', ['table', 'nightstand', 'dining_table', 'desk']],
  ['rug', ['rug']],
  ['lighting', ['floor_lamps', 'lamp']],
  ['storage', ['console', 'shelf', 'wardrobe']],
]

interface ReviewScene {
  zones: { name: string; polygon: [number, number][] }[]
  items: { assetKey: string; position: [number, number] }[]
}

const inside = (p: [number, number], poly: [number, number][]): boolean => {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}

export function reviewPrompt(scene: ReviewScene, peekedRooms: string[] = [], composition = ''): string {
  const lines = scene.zones.map((z) => {
    const items = scene.items.filter((it) => inside(it.position, z.polygon))
    const filled = REVIEW_ROLES.map(([role, cats]) => {
      const n = items.filter((it) => cats.includes(it.assetKey.split('.')[0])).length
      return `${role}: ${n || 'NONE'}`
    })
    return `  ${z.name} — ${items.length} pieces. ${filled.join(', ')}`
  })

  // Rooms changed but never looked at. Telling the model it has not looked is far stronger
  // than telling it that looking is a good idea: it stops being advice and becomes an
  // outstanding item, named, in the same list as the empty roles.
  const unseen = scene.zones
    .filter((z) => scene.items.some((it) => inside(it.position, z.polygon)))
    .map((z) => z.name)
    .filter((n) => !peekedRooms.includes(n))

  return [
    'THIS IS WHAT IS ACTUALLY IN THE SCENE RIGHT NOW, counted from it:',
    ...lines,
    // Counts say the room is furnished; they cannot say it is composed. The composition read
    // is the missing half — what is grouped with what, what stands alone, what faces a wall,
    // and which side of the room is carrying everything. It is what a look SHOWS, put into
    // words the model can act on, which is why looking alone was not fixing anything.
    ...(composition ? ['', 'HOW IT IS COMPOSED, measured from the same scene:', composition] : []),
    ...(unseen.length ? [
      '',
      `YOU HAVE NOT LOOKED AT: ${unseen.join(', ')}.`,
      'You are judging a room you have not seen. Call peek_room on each of those before you say',
      'anything about how it looks — the counts above tell you WHAT is in there, not whether it',
      'reads as a room. Scale, spacing, whether a piece dominates, whether it looks finished:',
      'none of that is in a list.',
    ] : [
      '',
      `You have looked at: ${peekedRooms.join(', ')}. If you changed anything since that look,`,
      'look again — you are otherwise judging a photograph of a room that no longer exists.',
    ]),
    '',
    'Do not describe anything that is not in that list — if a role says NONE, that piece does not',
    'exist and you have not placed it yet. A room someone could live in needs somewhere to sit, a',
    'surface, a rug, light and storage; finishes alone are not a furnished room.',
    '',
    'Place whatever is missing now. Then check the arrangement against the PLAN above:',
    '- is any piece overlapping another, or standing where someone needs to walk?',
    '- does the seating face other seating, a window or a TV — rather than a wall or a door?',
    '- is the rug UNDER the front of the seating, not beside it?',
    '- are side tables beside a seat, and lamps beside something worth lighting?',
    '- does the result match what was asked for, including any reference image?',
    'Fix what is wrong with more tool calls — move_object and swap_object beat starting over.',
    'A group is the unit of a room, not a piece: seating should face seating, a lamp should stand',
    'beside something worth lighting, and a piece that belongs to nothing is either pulled into a',
    'group or taken out. Use relative placement to say so - at={of, relation} - rather than',
    'recomputing coordinates.',
    '',
    'You may only finish the turn when every role is filled, the composition read above names no',
    'problem you have not answered, you have LOOKED at every room you',
    'changed since your last look, and the arrangement survives that look. Then reply in one line',
    'and call no tools. Saying a room is right without having seen it is the one thing not to do.',
  ].join('\n')
}
