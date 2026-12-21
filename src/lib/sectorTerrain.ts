import type {
  MapBuilding,
  MapSector,
  ResourceBundle,
  SweptZone,
  TerrainPatch,
} from '../types/game'

function hashString(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Generates deterministic woodland groves, open fields, and neighborhood parks around
 * low-building-density pockets of any OSM or Procedural sector so maps feel rich,
 * natural, and support Field / Woodland foraging.
 */
export function ensureSectorTerrain(sector: MapSector): TerrainPatch[] {
  if (sector.terrainPatches && sector.terrainPatches.length > 0) {
    return sector.terrainPatches
  }

  const rng = mulberry32(hashString(sector.id + sector.name))
  const r = sector.radiusMeters
  const patches: TerrainPatch[] = []

  // Sample candidate grid cells across the sector to find open meadows & wooded edges
  const step = Math.max(260, Math.round(r * 0.24))
  let idx = 0
  for (let gy = -r + step * 0.5; gy <= r - step * 0.5; gy += step) {
    for (let gx = -r + step * 0.5; gx <= r - step * 0.5; gx += step) {
      const cx = gx + (rng() - 0.5) * step * 0.45
      const cy = gy + (rng() - 0.5) * step * 0.45
      const nearbyBuildings = sector.buildings.filter(
        (b) => Math.hypot(b.center[0] - cx, b.center[1] - cy) < 165,
      ).length

      if (nearbyBuildings > 5) continue

      const distFromCenter = Math.hypot(cx, cy)
      let kind: TerrainPatch['kind'] = 'field'
      if (nearbyBuildings <= 1 && distFromCenter > r * 0.48 && rng() < 0.58) {
        kind = 'woodland'
      } else if (nearbyBuildings >= 2 && rng() < 0.45) {
        kind = 'park'
      } else if (rng() < 0.32) {
        kind = 'woodland'
      } else {
        kind = 'field'
      }

      idx += 1
      const label =
        kind === 'woodland'
          ? `Timber Grove #${idx}`
          : kind === 'park'
            ? `Greenbelt Park #${idx}`
            : `Open Field #${idx}`

      patches.push({
        id: `tp-${idx}`,
        kind,
        x: Math.round(cx),
        y: Math.round(cy),
        radiusX: Math.round(115 + rng() * 115),
        radiusY: Math.round(90 + rng() * 95),
        rotation: (rng() - 0.5) * Math.PI,
        label,
      })

      if (patches.length >= 26) return patches
    }
  }

  return patches
}

export interface AoePreview {
  kind: SweptZone['kind']
  label: string
  houseCount: number
  nonPoiBuildings: MapBuilding[]
  alreadySwept: boolean
  expectedSummary: string
  dangerLabel: 'LOW' | 'MEDIUM' | 'HIGH'
}

export function evaluateAoeTarget(
  sector: MapSector,
  wx: number,
  wy: number,
  radius = 230,
): AoePreview {
  const poiIds = new Set(sector.pois.map((p) => p.buildingId))
  if (sector.safehouseBuildingId) poiIds.add(sector.safehouseBuildingId)

  const nonPoiBuildings = sector.buildings.filter(
    (b) =>
      !poiIds.has(b.id) &&
      Math.hypot(b.center[0] - wx, b.center[1] - wy) <= radius,
  )

  const sweptZones = sector.sweptZones || []
  const alreadySwept = sweptZones.some(
    (z) => Math.hypot(z.x - wx, z.y - wy) < Math.min(z.radius, radius) * 0.72,
  )

  const terrain = ensureSectorTerrain(sector)
  const hitPatch = terrain.find(
    (p) => Math.hypot(p.x - wx, p.y - wy) <= Math.max(p.radiusX, p.radiusY) + 45,
  )

  let kind: SweptZone['kind'] = 'houses'
  let label = `Neighborhood Block (${nonPoiBuildings.length} small houses)`
  let expectedSummary = 'Canned food, water, timber, nails, bandages, light scrap'
  let dangerLabel: 'LOW' | 'MEDIUM' | 'HIGH' = nonPoiBuildings.length > 14 ? 'MEDIUM' : 'LOW'

  if (nonPoiBuildings.length >= 3) {
    kind = 'houses'
    label = `Residential Sweep (${nonPoiBuildings.length} non-POI houses)`
    expectedSummary = 'Household rations, water, wood, nails, scrap, bandages'
  } else if (hitPatch?.kind === 'woodland') {
    kind = 'woodland'
    label = `${hitPatch.label} (Woodland Forage)`
    expectedSummary = 'Timber, wild herbs (bandages), seeds, firewood'
    dangerLabel = 'LOW'
  } else {
    kind = 'field'
    label = hitPatch ? `${hitPatch.label} (Field Forage)` : 'Open Fields & Lot Forage'
    expectedSummary = 'Wild seeds, scavenged food, rainwater, stray scrap'
    dangerLabel = 'LOW'
  }

  // Boost danger if inside a hot crimson danger zone
  for (const dz of sector.dangerZones) {
    const d = Math.hypot(wx - dz.x, wy - dz.y)
    if (d < dz.radius * 0.85 && dz.intensity > 0.55) {
      dangerLabel = dangerLabel === 'LOW' ? 'MEDIUM' : 'HIGH'
    }
  }

  return {
    kind,
    label,
    houseCount: nonPoiBuildings.length,
    nonPoiBuildings,
    alreadySwept,
    expectedSummary,
    dangerLabel,
  }
}

export function rollAoeSweepLoot(
  kind: SweptZone['kind'],
  houseCount: number,
  scavengeSkill: number,
  hasResourceful: boolean,
): Partial<ResourceBundle> {
  const mult = (0.85 + scavengeSkill * 0.05) * (hasResourceful ? 1.25 : 1)
  const loot: Partial<ResourceBundle> = {}

  if (kind === 'houses') {
    const scale = Math.min(2.2, Math.max(0.8, houseCount / 7))
    loot.food = Math.max(2, Math.round((2 + Math.random() * 4) * scale * mult))
    loot.water = Math.max(1, Math.round((2 + Math.random() * 3) * scale * mult))
    loot.wood = Math.max(2, Math.round((3 + Math.random() * 4) * scale * mult))
    loot.nails = Math.max(1, Math.round((1 + Math.random() * 4) * scale * mult))
    loot.scrap = Math.max(1, Math.round((2 + Math.random() * 4) * scale * mult))
    if (Math.random() < 0.65) {
      loot.bandages = Math.max(1, Math.round((1 + Math.random() * 2) * mult))
    }
    if (Math.random() < 0.35) {
      loot.ammo = Math.max(2, Math.round((2 + Math.random() * 5) * mult))
    }
  } else if (kind === 'woodland') {
    loot.wood = Math.max(5, Math.round((6 + Math.random() * 7) * mult))
    loot.seeds = Math.max(1, Math.round((1 + Math.random() * 3) * mult))
    loot.food = Math.max(1, Math.round((1 + Math.random() * 3) * mult))
    if (Math.random() < 0.55) {
      loot.bandages = Math.max(1, Math.round((1 + Math.random() * 2) * mult))
    }
  } else {
    // Open field / park forage
    loot.seeds = Math.max(2, Math.round((2 + Math.random() * 4) * mult))
    loot.food = Math.max(2, Math.round((2 + Math.random() * 4) * mult))
    loot.water = Math.max(1, Math.round((1 + Math.random() * 3) * mult))
    loot.wood = Math.max(1, Math.round((1 + Math.random() * 3) * mult))
    if (Math.random() < 0.4) {
      loot.scrap = Math.max(1, Math.round((1 + Math.random() * 3) * mult))
    }
  }

  return loot
}
