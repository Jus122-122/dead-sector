import { POI_CATEGORY_META } from '../data/constants'
import type {
  DangerLevel,
  MapBuilding,
  MapPoi,
  MapRoad,
  MapSector,
  PoiCategory,
} from '../types/game'
import { buildDangerZones, localMetersToLatLng, rollPoiLoot } from './osm'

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

const COUNTY_NAMES = [
  'Millbrook County',
  'Ashford Valley',
  'Redpine Township',
  'Cedar Creek Sector',
  'Blackwood Crossing',
  'Holloway District',
]

const STREET_NAMES_EW = [
  'Main St',
  'Oak Ave',
  'Mercer Blvd',
  'Industrial Pkwy',
  'Cedar Ln',
  'River Rd',
  'Sycamore St',
  '4th Ave',
  'Ridgeway Dr',
]

const STREET_NAMES_NS = [
  'State Hwy 9',
  'Lincoln Ave',
  'Railroad St',
  'Chestnut Way',
  'Depot Rd',
  'Pine St',
  'Harbor Blvd',
  'Walnut St',
  'County Rd 14',
]

const POI_NAMES: Record<PoiCategory, string[]> = {
  MEDICAL: [
    'St. Jude Urgent Care',
    'Mercer Pharmacy',
    'County Memorial Clinic',
    'Crossroads Apothecary',
  ],
  FOOD: [
    'Redpine Supermart',
    'Corner Pantry & Deli',
    'Valley Fresh Grocers',
    'QuickStop Mart',
    'Millbrook Bakery',
  ],
  HARDWARE: [
    'Ironworks Hardware',
    'Apex Lumber & Supply',
    'Freight Depot #4',
    'Baxter Auto & Tool',
    'Northside Warehouse',
  ],
  ARMORY: [
    'Precinct 4 Police Station',
    'County National Guard Annex',
    'Sheriff Outpost',
    'Fire & Rescue Station 2',
  ],
  FUEL: [
    'Route 9 Fuel Plaza',
    'Apex Diesel & Service',
    'Creekside Gas Station',
  ],
  RESIDENTIAL: [
    'Maple Terrace Apt',
    'Oakwood Duplex',
    'Brick Townhomes',
    'Cedar Hill House',
    'Quiet Cul-de-Sac Home',
    'Pinecrest Bungalow',
    'Sycamore Residence',
    'Old Mill Cottage',
    'Elm Street House',
    'Westfield Flats',
  ],
  COMMERCIAL: [
    'Midtown Strip Mall',
    'County Civic Annex',
    'Old Post Office',
    'Dry Goods Storefront',
  ],
}

function makeRotatedRect(
  cx: number,
  cy: number,
  w: number,
  h: number,
  angle: number,
): Array<[number, number]> {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const hw = w / 2
  const hh = h / 2
  const corners: Array<[number, number]> = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ]
  return corners.map(([dx, dy]) => [
    cx + dx * cos - dy * sin,
    cy + dx * sin + dy * cos,
  ])
}

export function generateProceduralSector(seed = Date.now(), customName?: string): MapSector {
  const rng = mulberry32(seed)
  const radiusMeters = 1800
  const centerLat = 39.7392 + (rng() - 0.5) * 4
  const centerLng = -104.9903 + (rng() - 0.5) * 8
  const sectorName =
    customName ||
    COUNTY_NAMES[Math.floor(rng() * COUNTY_NAMES.length)]

  const roads: MapRoad[] = []
  const buildings: MapBuilding[] = []
  const pois: MapPoi[] = []

  // Build organic grid road coordinates across a 3.6km x 3.6km county footprint
  const xs: number[] = [-1620, -1210, -800, -390, 0, 410, 820, 1240, 1640].map(
    (v, idx) => (idx === 4 ? v : v + (rng() - 0.5) * 75),
  )
  const ys: number[] = [-1600, -1180, -780, -370, 20, 420, 830, 1230, 1620].map(
    (v, idx) => (idx === 4 ? v : v + (rng() - 0.5) * 75),
  )

  // East-West streets
  ys.forEach((y, idx) => {
    const isArterial = idx === 4 || idx === 2 || idx === 6
    const pts: Array<[number, number]> = xs.map((x) => [
      x,
      y + (idx === 4 ? 0 : (rng() - 0.5) * 26),
    ])
    roads.push({
      id: `proc-ew-${idx}`,
      name: STREET_NAMES_EW[idx % STREET_NAMES_EW.length],
      highway: idx === 4 ? 'primary' : isArterial ? 'secondary' : 'residential',
      points: pts,
    })
  })

  // North-South streets
  xs.forEach((x, idx) => {
    const isArterial = idx === 4 || idx === 2 || idx === 6
    const pts: Array<[number, number]> = ys.map((y) => [
      x + (idx === 4 ? 0 : (rng() - 0.5) * 26),
      y,
    ])
    roads.push({
      id: `proc-ns-${idx}`,
      name: STREET_NAMES_NS[idx % STREET_NAMES_NS.length],
      highway: idx === 4 ? 'primary' : isArterial ? 'secondary' : 'residential',
      points: pts,
    })
  })

  // Diagonal county highway cutting through NE/SW edge
  roads.push({
    id: 'proc-diag-hwy',
    name: 'County Bypass 41',
    highway: 'trunk',
    points: [
      [-1720, -1220],
      [-920, -640],
      [-180, -190],
      [660, 460],
      [1720, 1260],
    ],
  })

  // Planned POI quota for guaranteed engaging tactical loop
  const plannedPois: PoiCategory[] = [
    'MEDICAL',
    'MEDICAL',
    'MEDICAL',
    'FOOD',
    'FOOD',
    'FOOD',
    'FOOD',
    'HARDWARE',
    'HARDWARE',
    'HARDWARE',
    'HARDWARE',
    'ARMORY',
    'ARMORY',
    'FUEL',
    'FUEL',
    'FUEL',
    'COMMERCIAL',
    'COMMERCIAL',
    'RESIDENTIAL',
    'RESIDENTIAL',
    'RESIDENTIAL',
    'RESIDENTIAL',
    'RESIDENTIAL',
    'RESIDENTIAL',
    'RESIDENTIAL',
    'RESIDENTIAL',
  ]

  // Shuffle planned POIs
  for (let i = plannedPois.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = plannedPois[i]
    plannedPois[i] = plannedPois[j]
    plannedPois[j] = tmp
  }

  const nameCounters: Record<PoiCategory, number> = {
    MEDICAL: 0,
    FOOD: 0,
    HARDWARE: 0,
    ARMORY: 0,
    FUEL: 0,
    RESIDENTIAL: 0,
    COMMERCIAL: 0,
  }

  let buildingCounter = 0

  // Populate city blocks between grid roads
  for (let gx = 0; gx < xs.length - 1; gx++) {
    for (let gy = 0; gy < ys.length - 1; gy++) {
      const x0 = xs[gx] + 22
      const x1 = xs[gx + 1] - 22
      const y0 = ys[gy] + 22
      const y1 = ys[gy + 1] - 22
      const bw = x1 - x0
      const bh = y1 - y0
      if (bw < 60 || bh < 60) continue

      const distFromCore = Math.hypot((x0 + x1) / 2, (y0 + y1) / 2)
      const isDowntown = distFromCore < 360
      const slots = isDowntown ? 2 : 3

      for (let s = 0; s < slots; s++) {
        if (rng() < 0.28) continue
        buildingCounter++
        const cx = x0 + 24 + rng() * Math.max(10, bw - 48)
        const cy = y0 + 24 + rng() * Math.max(10, bh - 48)

        // Avoid overlapping existing buildings
        if (buildings.some((b) => Math.hypot(b.center[0] - cx, b.center[1] - cy) < 52)) {
          continue
        }

        const assignPoi =
          plannedPois.length > 0 && (isDowntown ? rng() < 0.55 : rng() < 0.32)
        const category: PoiCategory = assignPoi
          ? (plannedPois.pop() as PoiCategory)
          : isDowntown
            ? rng() < 0.5
              ? 'COMMERCIAL'
              : 'RESIDENTIAL'
            : 'RESIDENTIAL'

        const width =
          category === 'HARDWARE' || category === 'FOOD' || category === 'MEDICAL'
            ? 34 + rng() * 28
            : category === 'ARMORY'
              ? 30 + rng() * 22
              : 18 + rng() * 18
        const height =
          category === 'HARDWARE' || category === 'FOOD'
            ? 24 + rng() * 22
            : 14 + rng() * 16
        const angle = (rng() - 0.5) * 0.14
        const poly = makeRotatedRect(cx, cy, width, height, angle)

        const bId = `proc-b-${buildingCounter}`
        const pool = POI_NAMES[category]
        const nameIdx = nameCounters[category]++
        const bName = assignPoi
          ? pool[nameIdx % pool.length] +
            (nameIdx >= pool.length ? ` #${nameIdx + 1}` : '')
          : undefined

        buildings.push({
          id: bId,
          polygon: poly,
          center: [cx, cy],
          area: width * height,
          name: bName,
          category,
        })

        if (assignPoi) {
          const meta = POI_CATEGORY_META[category]
          const ll = localMetersToLatLng(cx, cy, centerLat, centerLng)
          pois.push({
            id: `proc-poi-${pois.length + 1}`,
            buildingId: bId,
            name: bName || `${meta.label} #${pois.length + 1}`,
            category,
            x: cx,
            y: cy,
            lat: ll.lat,
            lng: ll.lng,
            danger: meta.baseDanger,
            noiseRisk: Math.min(95, Math.max(15, meta.baseNoise + Math.round((rng() - 0.5) * 16))),
            status: 'UNSEARCHED',
            lootRemaining: rollPoiLoot(category, rng),
            hasTrappedSurvivor:
              (category === 'RESIDENTIAL' || category === 'COMMERCIAL') && rng() < 0.35,
            timesRaided: 0,
          })
        }
      }
    }
  }

  // Ensure any leftover planned POIs are assigned onto existing buildings
  const usedIds = new Set(pois.map((p) => p.buildingId))
  for (const b of buildings) {
    if (plannedPois.length === 0) break
    if (usedIds.has(b.id)) continue
    const cat = plannedPois.pop() as PoiCategory
    b.category = cat
    const pool = POI_NAMES[cat]
    const idx = nameCounters[cat]++
    b.name = pool[idx % pool.length]
    const meta = POI_CATEGORY_META[cat]
    const ll = localMetersToLatLng(b.center[0], b.center[1], centerLat, centerLng)
    pois.push({
      id: `proc-poi-${pois.length + 1}`,
      buildingId: b.id,
      name: b.name,
      category: cat,
      x: b.center[0],
      y: b.center[1],
      lat: ll.lat,
      lng: ll.lng,
      danger: meta.baseDanger,
      noiseRisk: meta.baseNoise,
      status: 'UNSEARCHED',
      lootRemaining: rollPoiLoot(cat, rng),
      hasTrappedSurvivor: cat === 'RESIDENTIAL' && rng() < 0.35,
      timesRaided: 0,
    })
    usedIds.add(b.id)
  }

  const dangerZones = buildDangerZones(pois, buildings, radiusMeters)

  // Scale danger ratings near danger zones
  const dangerOrder: DangerLevel[] = ['LOW', 'MEDIUM', 'HIGH', 'EXTREME']
  for (const poi of pois) {
    let maxInfluence = 0
    for (const z of dangerZones) {
      const d = Math.hypot(poi.x - z.x, poi.y - z.y)
      if (d < z.radius) {
        maxInfluence = Math.max(maxInfluence, z.intensity * (1 - d / z.radius))
      }
    }
    const idx = dangerOrder.indexOf(poi.danger)
    if (maxInfluence > 0.58 && idx < 3) {
      poi.danger = dangerOrder[idx + 1]
    }
  }

  // Pick a calm residential safehouse somewhat outside the hottest core
  const safehouseBuilding =
    buildings
      .filter((b) => b.category === 'RESIDENTIAL')
      .sort((a, b) => {
        const da = Math.abs(Math.hypot(a.center[0], a.center[1]) - 360)
        const db = Math.abs(Math.hypot(b.center[0], b.center[1]) - 360)
        return da - db
      })[0] || buildings[0]

  if (safehouseBuilding && !safehouseBuilding.name) {
    safehouseBuilding.name = 'Safehouse Compound'
  }

  return {
    id: `proc-${seed}`,
    name: `${sectorName} (Offline)`,
    source: 'procedural',
    centerLat,
    centerLng,
    radiusMeters,
    downloadedAt: Date.now(),
    roads,
    buildings,
    pois,
    dangerZones,
    safehouseBuildingId: safehouseBuilding ? safehouseBuilding.id : null,
  }
}
