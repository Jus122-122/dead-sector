import { POI_CATEGORY_META } from './constants'
import rawUtah from './utah193Raw.json'
import {
  buildDangerZones,
  classifyOsmTags,
  latLngToLocalMeters,
  localMetersToLatLng,
  rollPoiLoot,
} from '../lib/osm'
import type {
  DangerLevel,
  MapBuilding,
  MapPoi,
  MapRoad,
  MapSector,
  PoiCategory,
} from '../types/game'

interface RawUtahPayload {
  lat: number
  lng: number
  halfSide: number
  roads: MapRoad[]
  buildings: Array<{
    id: string
    polygon: Array<[number, number]>
    tags: Record<string, string>
  }>
  poiNodes: Array<{
    id: string
    lat: number
    lon: number
    tags: Record<string, string>
  }>
}

function seededRng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function polyArea(poly: Array<[number, number]>): number {
  let sum = 0
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i]
    const [x2, y2] = poly[(i + 1) % poly.length]
    sum += x1 * y2 - x2 * y1
  }
  return Math.abs(sum) * 0.5
}

function polyCenter(poly: Array<[number, number]>): [number, number] {
  let sx = 0
  let sy = 0
  for (const [x, y] of poly) {
    sx += x
    sy += y
  }
  return [sx / Math.max(1, poly.length), sy / Math.max(1, poly.length)]
}

export function createUtah193Sector(): MapSector {
  const raw = rawUtah as unknown as RawUtahPayload
  const rng = seededRng(1930935)
  const buildings: MapBuilding[] = []

  for (const b of raw.buildings) {
    const area = polyArea(b.polygon)
    if (area < 18) continue
    const center = polyCenter(b.polygon)
    const classified = classifyOsmTags(b.tags || {})
    buildings.push({
      id: b.id,
      polygon: b.polygon,
      center,
      area,
      name: b.tags?.name || b.tags?.['addr:housename'] || undefined,
      category: classified.category,
    })
  }

  const pois: MapPoi[] = []
  const usedBuildings = new Set<string>()

  for (const node of raw.poiNodes) {
    const classified = classifyOsmTags(node.tags || {})
    if (!classified.isNotable) continue
    const [x, y] = latLngToLocalMeters(node.lat, node.lon, raw.lat, raw.lng)
    let nearest: MapBuilding | null = null
    let nearestDist = 55
    for (const b of buildings) {
      const d = Math.hypot(b.center[0] - x, b.center[1] - y)
      if (d < nearestDist) {
        nearestDist = d
        nearest = b
      }
    }
    const targetId = nearest ? nearest.id : `virt-${node.id}`
    const name =
      node.tags?.name ||
      `${POI_CATEGORY_META[classified.category].label} #${pois.length + 1}`
    if (nearest) {
      nearest.category = classified.category
      nearest.name = name
      usedBuildings.add(nearest.id)
    }
    if (
      pois.some((p) => Math.hypot(p.x - (nearest ? nearest.center[0] : x), p.y - (nearest ? nearest.center[1] : y)) < 220)
    ) {
      continue
    }
    const meta = POI_CATEGORY_META[classified.category]
    pois.push({
      id: `poi-${node.id}`,
      buildingId: targetId,
      name,
      category: classified.category,
      x: nearest ? nearest.center[0] : x,
      y: nearest ? nearest.center[1] : y,
      lat: node.lat,
      lng: node.lon,
      danger: meta.baseDanger,
      noiseRisk: meta.baseNoise,
      status: 'UNSEARCHED',
      lootRemaining: rollPoiLoot(classified.category, rng),
      timesRaided: 0,
    })
  }

  const notableCats = new Set<PoiCategory>(['MEDICAL', 'FOOD', 'HARDWARE', 'ARMORY', 'FUEL'])
  for (const b of buildings) {
    if (usedBuildings.has(b.id) || pois.length >= 22) continue
    if (notableCats.has(b.category) || b.name) {
      if (pois.some((p) => Math.hypot(p.x - b.center[0], p.y - b.center[1]) < 260)) {
        continue
      }
      usedBuildings.add(b.id)
      const meta = POI_CATEGORY_META[b.category]
      const ll = localMetersToLatLng(b.center[0], b.center[1], raw.lat, raw.lng)
      pois.push({
        id: `poi-${b.id}`,
        buildingId: b.id,
        name: b.name || `${meta.label} Block`,
        category: b.category,
        x: b.center[0],
        y: b.center[1],
        lat: ll.lat,
        lng: ll.lng,
        danger: meta.baseDanger,
        noiseRisk: meta.baseNoise,
        status: 'UNSEARCHED',
        lootRemaining: rollPoiLoot(b.category, rng),
        hasTrappedSurvivor:
          (b.category === 'RESIDENTIAL' || b.category === 'COMMERCIAL') && rng() < 0.28,
        timesRaided: 0,
      })
    }
  }

  // Distribute remaining scavenging targets evenly across the 4km x 4km corridor (>=320m spacing)
  const extraCats: PoiCategory[] = [
    'FOOD',
    'MEDICAL',
    'HARDWARE',
    'FUEL',
    'ARMORY',
    'HARDWARE',
    'FOOD',
    'COMMERCIAL',
  ]
  const remaining = buildings.filter((b) => !usedBuildings.has(b.id))
  const stride = Math.max(1, Math.floor(remaining.length / 28))
  for (let i = 0; i < remaining.length && pois.length < 26; i += stride) {
    const b = remaining[i]
    if (pois.some((p) => Math.hypot(p.x - b.center[0], p.y - b.center[1]) < 320)) {
      continue
    }
    const cat: PoiCategory =
      extraCats.length > 0 && b.area > 300
        ? (extraCats.shift() as PoiCategory)
        : b.area > 600
          ? 'HARDWARE'
          : b.category
    b.category = cat
    const meta = POI_CATEGORY_META[cat]
    const ll = localMetersToLatLng(b.center[0], b.center[1], raw.lat, raw.lng)
    pois.push({
      id: `poi-${b.id}`,
      buildingId: b.id,
      name:
        b.name ||
        (cat === 'RESIDENTIAL'
          ? `Hwy 193 Residence #${pois.length + 1}`
          : `${meta.label} #${pois.length + 1}`),
      category: cat,
      x: b.center[0],
      y: b.center[1],
      lat: ll.lat,
      lng: ll.lng,
      danger: meta.baseDanger,
      noiseRisk: meta.baseNoise,
      status: 'UNSEARCHED',
      lootRemaining: rollPoiLoot(cat, rng),
      hasTrappedSurvivor:
        (cat === 'RESIDENTIAL' || cat === 'COMMERCIAL') && rng() < 0.3,
      timesRaided: 0,
    })
  }

  const dangerZones = buildDangerZones(pois, buildings, raw.halfSide)
  const dangerOrder: DangerLevel[] = ['LOW', 'MEDIUM', 'HIGH', 'EXTREME']
  for (const poi of pois) {
    let maxHeat = 0
    for (const dz of dangerZones) {
      const d = Math.hypot(poi.x - dz.x, poi.y - dz.y)
      if (d < dz.radius) {
        maxHeat = Math.max(maxHeat, dz.intensity * (1 - d / dz.radius))
      }
    }
    const idx = dangerOrder.indexOf(poi.danger)
    if (maxHeat > 0.6 && idx < 3) poi.danger = dangerOrder[idx + 1]
  }

  // Pick the closest building to 935 East Highway 193 (origin 0,0) as starting Safehouse
  const safehouse =
    [...buildings].sort(
      (a, b) => Math.hypot(a.center[0], a.center[1]) - Math.hypot(b.center[0], b.center[1]),
    )[0] || buildings[0]

  if (safehouse) {
    safehouse.name = '935 E Hwy 193 Safehouse'
  }

  return {
    id: 'osm-utah-935-hwy-193',
    name: '935 E Hwy 193, Clearfield UT',
    source: 'osm',
    centerLat: raw.lat,
    centerLng: raw.lng,
    radiusMeters: raw.halfSide,
    downloadedAt: Date.now(),
    roads: raw.roads,
    buildings,
    pois,
    dangerZones,
    safehouseBuildingId: safehouse ? safehouse.id : null,
  }
}
