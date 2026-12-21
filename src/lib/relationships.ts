import { COMPOUND_SIZE, STRUCTURE_SPECS } from '../data/constants'
import type {
  CompoundTile,
  Pawn,
  PawnMemory,
  PawnRelationship,
  RelationshipStatus,
} from '../types/game'

export function ensureRelationship(
  pawn: Pawn,
  otherId: string,
): PawnRelationship {
  if (!pawn.relationships) {
    pawn.relationships = {}
  }
  if (!pawn.relationships[otherId]) {
    pawn.relationships[otherId] = {
      affinity: 10,
      trust: 25,
      status: 'stranger',
    }
  }
  return pawn.relationships[otherId]
}

export function deriveStatusFromScores(
  current: RelationshipStatus,
  affinity: number,
  trust: number,
): RelationshipStatus {
  if (current === 'family') return 'family'
  if (current === 'partner') {
    if (affinity < -25) return 'rival'
    return 'partner'
  }
  if (affinity <= -20) return 'rival'
  if (affinity >= 40 && trust >= 45) return 'friend'
  if (current === 'rival' && affinity >= 5) return 'stranger'
  return current
}

export function adjustRelationshipPair(
  pawnA: Pawn,
  pawnB: Pawn,
  affinityDelta: number,
  trustDelta: number,
  forcedStatus?: RelationshipStatus,
): void {
  if (pawnA.id === pawnB.id) return
  const relA = ensureRelationship(pawnA, pawnB.id)
  const relB = ensureRelationship(pawnB, pawnA.id)

  relA.affinity = Math.max(-100, Math.min(100, Math.round(relA.affinity + affinityDelta)))
  relA.trust = Math.max(0, Math.min(100, Math.round(relA.trust + trustDelta)))
  relB.affinity = Math.max(-100, Math.min(100, Math.round(relB.affinity + affinityDelta)))
  relB.trust = Math.max(0, Math.min(100, Math.round(relB.trust + trustDelta)))

  if (forcedStatus) {
    // Prevent non-adult dependents from becoming romantic partners
    const allowForced =
      forcedStatus !== 'partner' || (!pawnA.isDependent && !pawnB.isDependent)
    if (allowForced) {
      relA.status = forcedStatus
      relB.status = forcedStatus
      if (forcedStatus === 'partner') {
        // Ensure a pawn doesn't hold multiple conflicting partners
        relA.affinity = Math.max(relA.affinity, 65)
        relA.trust = Math.max(relA.trust, 60)
        relB.affinity = Math.max(relB.affinity, 65)
        relB.trust = Math.max(relB.trust, 60)
      }
      return
    }
  }

  relA.status = deriveStatusFromScores(relA.status, relA.affinity, relA.trust)
  relB.status = deriveStatusFromScores(relB.status, relB.affinity, relB.trust)
}

export function addPawnMemory(
  pawn: Pawn,
  memory: Omit<PawnMemory, 'id'>,
  replaceTag?: PawnMemory['tag'],
): void {
  if (!pawn.memories) pawn.memories = []
  const filtered = replaceTag
    ? pawn.memories.filter((m) => m.tag !== replaceTag)
    : pawn.memories
  const entry: PawnMemory = {
    ...memory,
    id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  }
  pawn.memories = [entry, ...filtered].slice(0, 12)
}

export function decayPawnMemories(pawn: Pawn, hoursDelta: number): number {
  if (!pawn.memories || pawn.memories.length === 0) return 0
  let totalMoodOffset = 0
  const next: PawnMemory[] = []

  for (const mem of pawn.memories) {
    if (mem.remainingHours !== undefined && mem.maxHours && mem.maxHours > 0) {
      const rem = mem.remainingHours - hoursDelta
      if (rem > 0) {
        const ratio = rem / mem.maxHours
        totalMoodOffset += mem.moodDelta * ratio
        next.push({ ...mem, remainingHours: rem })
      }
    } else {
      // Permanent non-decaying story memory
      next.push(mem)
    }
  }

  pawn.memories = next
  return totalMoodOffset
}

export function getActiveMemoryMoodBonus(pawn: Pawn): number {
  if (!pawn.memories) return 0
  let total = 0
  for (const mem of pawn.memories) {
    if (mem.remainingHours !== undefined && mem.maxHours && mem.maxHours > 0) {
      total += mem.moodDelta * (mem.remainingHours / mem.maxHours)
    }
  }
  return Math.round(total)
}

export function findPartnerOf(pawn: Pawn, allPawns: Pawn[]): Pawn | null {
  if (!pawn.relationships) return null
  for (const [otherId, rel] of Object.entries(pawn.relationships)) {
    if (rel.status === 'partner') {
      const found = allPawns.find((p) => p.id === otherId)
      if (found) return found
    }
  }
  return null
}

/**
 * Checks whether a tile (such as a Double Bed) sits inside an enclosed private shelter room
 * bounded by walls/doors/barricades, and whether any non-partner beds share that room.
 */
export function evaluatePrivateShelterRoom(
  grid: CompoundTile[],
  startX: number,
  startY: number,
): { enclosed: boolean; roomTiles: Set<number>; otherBedsInRoom: number } {
  const visited = new Set<number>()
  const queue: Array<[number, number]> = [[startX, startY]]
  let enclosed = true
  let otherBedsInRoom = 0

  const isWallBoundary = (tile: CompoundTile) =>
    tile.structure === 'reinforced_wall' ||
    tile.structure === 'steel_door' ||
    tile.structure === 'wood_barricade'

  while (queue.length > 0) {
    const [x, y] = queue.shift()!
    if (x < 0 || y < 0 || x >= COMPOUND_SIZE || y >= COMPOUND_SIZE) {
      enclosed = false
      continue
    }
    const idx = y * COMPOUND_SIZE + x
    if (visited.has(idx)) continue
    const tile = grid[idx]
    if (!tile) continue
    if (isWallBoundary(tile) && !(x === startX && y === startY)) {
      continue
    }

    visited.add(idx)
    if (visited.size > 72) {
      // Too large / open yard
      enclosed = false
      break
    }

    if ((x !== startX || y !== startY) && (tile.structure === 'bed' || tile.structure === 'double_bed')) {
      otherBedsInRoom += 1
    }

    if (x === 0 || y === 0 || x === COMPOUND_SIZE - 1 || y === COMPOUND_SIZE - 1) {
      enclosed = false
    }

    queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1])
  }

  return { enclosed, roomTiles: visited, otherBedsInRoom }
}

/**
 * Computes squad high-trust synergy (+10% effectiveness per trusted/partner pair, capped at +20%)
 * and Asher's Protector / Sharp-Eyed squad bonuses.
 */
export function computeSquadSynergy(squad: Pawn[]): {
  effectivenessBonus: number
  hasTrustedPair: boolean
  hasProtectorAura: boolean
  hasSharpEyed: boolean
} {
  let trustedPairs = 0
  for (let i = 0; i < squad.length; i++) {
    for (let j = i + 1; j < squad.length; j++) {
      const rel = squad[i].relationships?.[squad[j].id]
      if (rel && (rel.trust >= 65 || rel.status === 'partner')) {
        trustedPairs += 1
      }
    }
  }
  const hasProtectorAura = squad.some((p) => p.traits.includes('protector'))
  const hasSharpEyed = squad.some((p) => p.traits.includes('sharp_eyed'))
  return {
    effectivenessBonus: Math.min(0.2, trustedPairs * 0.1) + (hasProtectorAura ? 0.08 : 0),
    hasTrustedPair: trustedPairs > 0,
    hasProtectorAura,
    hasSharpEyed,
  }
}

/**
 * Backfills Pass 2 fields onto older Phase 1 saves so IndexedDB & JSON imports stay 100% compatible.
 */
const DEFAULT_DESIRED_POOLS: string[][] = [
  ['brass_locket', 'polaroid_camera', 'vintage_coffee', 'cedar_candle'],
  ['mechanic_toolkit', 'acoustic_guitar', 'sketchbook_set'],
  ['surgical_kit', 'vintage_coffee', 'bourbon_flask'],
  ['hunting_rifle', 'silver_watch', 'bourbon_flask'],
  ['music_box', 'cedar_candle', 'polaroid_camera'],
]

export function migratePawnsToPass2(pawns: Pawn[]): Pawn[] {
  const migrated = pawns.map((p, idx) => {
    const isAsher = p.heroId === 'asher' || p.name.toLowerCase().startsWith('asher')
    const defaultDesired = isAsher
      ? ['recon_binoculars', 'bourbon_flask', 'patrol_carbine']
      : p.isDependent
        ? ['sketchbook_set', 'music_box']
        : DEFAULT_DESIRED_POOLS[idx % DEFAULT_DESIRED_POOLS.length]
    return {
      ...p,
      age: typeof p.age === 'number' ? p.age : 24 + ((idx * 5) % 16),
      isPlayerMc: p.isPlayerMc ?? (isAsher ? true : undefined),
      desiredItemIds:
        Array.isArray(p.desiredItemIds) && p.desiredItemIds.length > 0
          ? [...p.desiredItemIds]
          : [...defaultDesired],
      relationships: p.relationships ? { ...p.relationships } : {},
      memories: Array.isArray(p.memories) ? [...p.memories] : [],
      familyGrowthAllowed: p.familyGrowthAllowed ?? false,
      familyProgressDays: p.familyProgressDays ?? 0,
      backstoryTags: p.backstoryTags ?? [],
    }
  })

  // Ensure every pair has initialized relationship entries
  for (let i = 0; i < migrated.length; i++) {
    for (let j = i + 1; j < migrated.length; j++) {
      ensureRelationship(migrated[i], migrated[j].id)
      ensureRelationship(migrated[j], migrated[i].id)
    }
  }

  return migrated
}

/**
 * Returns whether a tile is passable for a pawn (helper re-export).
 */
export function isStructurePassableForPawn(tile: CompoundTile): boolean {
  return STRUCTURE_SPECS[tile.structure].passableForPawn
}
