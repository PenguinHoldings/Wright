// Active-project approved-direction signal without the editorial dataset.
//
// editorial-brief.ts carries the 10 KB pair/collection tables; the per-tool-call
// protection gate only needs to know whether the active canonical project has a direction.
// Importing the full module from wright-tools.ts would drag those tables into the client
// bundle and regress the transfer budget (HANDOFF step 8), so this tiny synchronized signal
// lives here with no data dependencies. It is reset whenever the active project changes.

export const EDITORIAL_BRIEF_KEY = 'wright.pascal.editorial-brief.v1'

let activeApprovedDirection = false

export function setActiveApprovedDirection(direction: { version?: number } | null | undefined): void {
  activeApprovedDirection = direction?.version === 1
}

/** True when the active canonical project has an approved direction. */
export function hasApprovedDirection(): boolean {
  return activeApprovedDirection
}
