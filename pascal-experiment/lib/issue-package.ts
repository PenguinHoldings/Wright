import type { EditorialBrief } from './editorial-brief'
import { billFor, roomReadiness } from './wright-scene'
import type { WrightScene } from './wright-types'

export const ISSUE_PACKAGE_FORMAT = 'wright.issue-package.v1' as const

export function buildIssuePackage(scene: WrightScene, editorialBrief: EditorialBrief | null, issuedAt = new Date().toISOString()) {
  return {
    format: ISSUE_PACKAGE_FORMAT,
    issuedAt,
    status: 'schematic — professional review required before construction',
    editorialBrief,
    scene,
    bill: billFor(scene),
    roomReadiness: roomReadiness(scene),
  }
}
