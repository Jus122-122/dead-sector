import { POI_CATEGORY_META } from '../data/constants'
import type {
  DangerLevel,
  DangerZone,
  MapBuilding,
  MapPoi,
  MapRoad,
  MapSector,
  PoiCategory,
  ResourceBundle,
} from '../types/game'

export interface GeocodeResult {
  displayName: string
  shortName: string
  lat: number
  lng: number
}

const EARTH_RADIUS_M = 6378137

export function latLngToLocalMeters(
  lat: number,
  lng: number,
  centerLat: number,
  centerLng: number,
): [number, number] {
  const radLat = (centerLat * Math.PI) / 180
  const x = ((lng - centerLng) * Math.PI * EARTH_RADIUS_M * Math.cos(radLat)) / 180
  const y = ((lat - centerLat) * Math.PI * EARTH_RADIUS_M) / 180
  return [x, y]
}

export function localMetersToLatLng(
  x: number,
  y: number,
  centerLat: number,
  centerLng: number,
): { lat: number; lng: number } {
  const radLat = (centerLat * Math.PI) / 180
  const lat = centerLat + (y * 180) / (Math.PI * EARTH_RADIUS_M)
  const lng = centerLng + (x * 180) / (Math.PI * EARTH_RADIUS_M * Math.cos(radLat))
  return { lat, lng }
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] }
  properties?: {
    name?: string
    street?: string
    housenumber?: string
    city?: string
    county?: string
    state?: string
    country?: string
    postcode?: string
  }
}

async function geocodeWithPhoton(query: string): Promise<GeocodeResult[]> {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=5`
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 9000)

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) throw new Error(`Photon HTTP ${res.status}`)
    const data = (await res.json()) as { features?: PhotonFeature[] }
    const features = data.features || []
    return features
      .filter((f) => Array.isArray(f.geometry?.coordinates) && f.geometry!.coordinates!.length >= 2)
      .map((f) => {
        const [lng, lat] = f.geometry!.coordinates!
        const p = f.properties || {}
        const streetLine = [p.housenumber, p.street].filter(Boolean).join(' ')
        const primary = p.name || streetLine || p.city || 'Selected Location'
        const parts = [primary, p.city !== primary ? p.city : undefined, p.state, p.country].filter(
          Boolean,
        )
        const shortParts = [primary, p.state || p.country].filter(Boolean)
        return {
          displayName: parts.join(', '),
          shortName: shortParts.slice(0, 2).join(', '),
          lat,
          lng,
        }
      })
  } finally {
    window.clearTimeout(timeout)
  }
}

async function geocodeWithNominatim(query: string): Promise<GeocodeResult[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&addressdetails=1&q=${encodeURIComponent(query)}`
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 9000)

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`)
    const data = (await res.json()) as Array<{
      display_name: string
      lat: string
      lon: string
      name?: string
    }>
    return data.map((item) => {
      const parts = item.display_name.split(',').map((p) => p.trim())
      const shortName = item.name || parts.slice(0, 2).join(', ')
      return {
        displayName: item.display_name,
        shortName,
        lat: parseFloat(item.lat),
        lng: parseFloat(item.lon),
      }
    })
  } finally {
    window.clearTimeout(timeout)
  }
}

async function geocodeWithArcGis(query: string): Promise<GeocodeResult[]> {
  const url = `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?f=json&maxLocations=5&singleLine=${encodeURIComponent(query)}`
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 9000)

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) throw new Error(`ArcGIS HTTP ${res.status}`)
    const data = (await res.json()) as {
      candidates?: Array<{
        address?: string
        location?: { x: number; y: number }
        score?: number
      }>
    }
    return (data.candidates || [])
      .filter((c) => c.address && c.location && (c.score ?? 100) >= 65)
      .map((c) => {
        const parts = c.address!.split(',').map((p) => p.trim())
        return {
          displayName: c.address!,
          shortName: parts.slice(0, 2).join(', '),
          lat: c.location!.y,
          lng: c.location!.x,
        }
      })
  } finally {
    window.clearTimeout(timeout)
  }
}

/**
 * Strips apartment/trailer/unit/lot designators (e.g. "Trlr 60", "Apt 4B", "#12")
 * that OpenStreetMap geocoders do not index, and produces progressive fallback queries.
 */
function buildAddressVariants(raw: string): string[] {
  const cleaned = raw.replace(/\s+/g, ' ').trim()
  const variants: string[] = [cleaned]

  // Remove secondary unit designators like Trlr 60, Trailer 60, Apt 4B, Unit 12, Lot 5, Space 3, Suite 200, #60
  const withoutUnit = cleaned
    .replace(
      /(?:,?\s*\b(?:trlr|trailer|apt|apartment|unit|ste|suite|lot|spc|space|rm|room|bldg|building|fl|floor)\b\.?\s*[a-z0-9#-]*|\s*#[a-z0-9-]+)\b/gi,
      '',
    )
    .replace(/,\s*,/g, ',')
    .replace(/\s+/g, ' ')
    .replace(/,\s*$/, '')
    .trim()

  if (withoutUnit && withoutUnit !== cleaned) {
    variants.push(withoutUnit)
  }

  // Also try without leading house number in case exact street number isn't mapped in OSM
  const baseForStreet = withoutUnit || cleaned
  const withoutHouseNum = baseForStreet.replace(/^\d+[a-z]?\s+/i, '').trim()
  if (withoutHouseNum && withoutHouseNum.length >= 4 && !variants.includes(withoutHouseNum)) {
    variants.push(withoutHouseNum)
  }

  return variants
}

/**
 * Resolves a city, full street address (including unit/trailer numbers), or pasted "lat, lng"
 * using CORS-friendly OSM Photon first, with ArcGIS World & Nominatim fallbacks.
 */
export async function geocodeLocation(query: string): Promise<GeocodeResult[]> {
  const trimmed = query.trim()
  if (!trimmed) return []

  // Allow pasting direct "lat, lng" coordinates straight into the search box
  const coordMatch = trimmed.match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/)
  if (coordMatch) {
    const lat = parseFloat(coordMatch[1])
    const lng = parseFloat(coordMatch[2])
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return [
        {
          displayName: `Coordinates (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
          shortName: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
          lat,
          lng,
        },
      ]
    }
  }

  const variants = buildAddressVariants(trimmed)
  const errors: string[] = []

  // Pass 1: Photon (fast, CORS-open OSM geocoder) across normalized variants
  for (const variant of variants) {
    try {
      const photonHits = await geocodeWithPhoton(variant)
      if (photonHits.length > 0) return photonHits
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'Photon lookup failed')
      break
    }
  }

  // Pass 2: ArcGIS World Geocoder (CORS-open, great US street/rural address coverage)
  for (const variant of variants.slice(0, 2)) {
    try {
      const arcHits = await geocodeWithArcGis(variant)
      if (arcHits.length > 0) return arcHits
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'ArcGIS lookup failed')
      break
    }
  }

  // Pass 3: Nominatim fallback
  for (const variant of variants.slice(0, 2)) {
    try {
      const nomHits = await geocodeWithNominatim(variant)
      if (nomHits.length > 0) return nomHits
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'Nominatim lookup failed')
      break
    }
  }

  if (errors.length >= 2) {
    throw new Error(`Address lookup unavailable (${errors[0]}).`)
  }
  return []
}

export function classifyOsmTags(tags: Record<string, string>): {
  category: PoiCategory
  isNotable: boolean
} {
  const amenity = (tags.amenity || '').toLowerCase()
  const shop = (tags.shop || '').toLowerCase()
  const building = (tags.building || '').toLowerCase()
  const healthcare = (tags.healthcare || '').toLowerCase()
  const landuse = (tags.landuse || '').toLowerCase()

  if (
    amenity === 'pharmacy' ||
    amenity === 'hospital' ||
    amenity === 'clinic' ||
    amenity === 'doctors' ||
    amenity === 'dentist' ||
    healthcare !== '' ||
    building === 'hospital'
  ) {
    return { category: 'MEDICAL', isNotable: true }
  }

  if (
    shop === 'supermarket' ||
    shop === 'convenience' ||
    shop === 'grocery' ||
    shop === 'greengrocer' ||
    shop === 'bakery' ||
    shop === 'butcher' ||
    amenity === 'marketplace' ||
    amenity === 'restaurant' ||
    amenity === 'fast_food'
  ) {
    return { category: 'FOOD', isNotable: true }
  }

  if (
    shop === 'hardware' ||
    shop === 'doityourself' ||
    shop === 'trade' ||
    shop === 'garden_centre' ||
    shop === 'car_repair' ||
    building === 'industrial' ||
    building === 'warehouse' ||
    building === 'factory' ||
    landuse === 'industrial'
  ) {
    return { category: 'HARDWARE', isNotable: true }
  }

  if (
    amenity === 'police' ||
    amenity === 'fire_station' ||
    building === 'barracks' ||
    building === 'military' ||
    tags.military !== undefined ||
    shop === 'weapons' ||
    shop === 'outdoor'
  ) {
    return { category: 'ARMORY', isNotable: true }
  }

  if (amenity === 'fuel' || shop === 'fuel' || building === 'service') {
    return { category: 'FUEL', isNotable: true }
  }

  if (
    building === 'house' ||
    building === 'apartments' ||
    building === 'residential' ||
    building === 'detached' ||
    building === 'semidetached_house' ||
    building === 'terrace' ||
    building === 'bungalow' ||
    building === 'dormitory'
  ) {
    return { category: 'RESIDENTIAL', isNotable: false }
  }

  if (shop !== '' || amenity !== '' || building === 'commercial' || building === 'retail') {
    return { category: 'COMMERCIAL', isNotable: Boolean(tags.name || shop || amenity) }
  }

  return { category: 'RESIDENTIAL', isNotable: false }
}

export function rollPoiLoot(
  category: PoiCategory,
  rng: () => number = Math.random,
): Partial<ResourceBundle> {
  const meta = POI_CATEGORY_META[category]
  const loot: Partial<ResourceBundle> = {}
  for (const entry of meta.lootTable) {
    if (rng() <= entry.chance) {
      const amount = Math.floor(entry.min + rng() * (entry.max - entry.min + 1))
      if (amount > 0) {
        loot[entry.key] = (loot[entry.key] || 0) + amount
      }
    }
  }
  return loot
}

function polygonArea(poly: Array<[number, number]>): number {
  let sum = 0
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i]
    const [x2, y2] = poly[(i + 1) % poly.length]
    sum += x1 * y2 - x2 * y1
  }
  return Math.abs(sum) * 0.5
}

function polygonCenter(poly: Array<[number, number]>): [number, number] {
  if (poly.length === 0) return [0, 0]
  let sx = 0
  let sy = 0
  for (const [x, y] of poly) {
    sx += x
    sy += y
  }
  return [sx / poly.length, sy / poly.length]
}

export function buildDangerZones(
  pois: MapPoi[],
  buildings: MapBuilding[],
  radiusMeters: number,
): DangerZone[] {
  const zones: DangerZone[] = []
  const hotCategories = new Set<PoiCategory>(['FOOD', 'MEDICAL', 'ARMORY', 'FUEL', 'COMMERCIAL'])

  const hotPois = pois.filter((p) => hotCategories.has(p.category))
  const used = new Set<string>()
  const clusterRadius = Math.max(220, radiusMeters * 0.22)

  for (const poi of hotPois) {
    if (used.has(poi.id) || zones.length >= 7) continue
    const members = hotPois.filter((other) => {
      if (used.has(other.id)) return false
      const d = Math.hypot(other.x - poi.x, other.y - poi.y)
      return d <= clusterRadius
    })
    if (members.length === 0) continue
    members.forEach((m) => used.add(m.id))

    const cx = members.reduce((acc, m) => acc + m.x, 0) / members.length
    const cy = members.reduce((acc, m) => acc + m.y, 0) / members.length
    const base = Math.min(0.92, 0.34 + members.length * 0.12)
    zones.push({
      id: `dz-${zones.length + 1}`,
      x: cx,
      y: cy,
      radius: Math.min(360, 145 + members.length * 32),
      intensity: base,
      baseIntensity: base,
      label: members[0].name,
    })
  }

  if (zones.length < 3 && buildings.length > 0) {
    const stride = Math.max(1, Math.floor(buildings.length / 4))
    for (let i = 0; i < buildings.length && zones.length < 4; i += stride) {
      const b = buildings[i]
      zones.push({
        id: `dz-fallback-${zones.length + 1}`,
        x: b.center[0],
        y: b.center[1],
        radius: 190,
        intensity: 0.45,
        baseIntensity: 0.45,
        label: b.name || 'Commercial Cluster',
      })
    }
  }

  return zones
}

function adjustDangerByHeat(
  baseDanger: DangerLevel,
  x: number,
  y: number,
  zones: DangerZone[],
): DangerLevel {
  let maxHeat = 0
  for (const z of zones) {
    const d = Math.hypot(x - z.x, y - z.y)
    if (d < z.radius) {
      const influence = z.intensity * (1 - d / z.radius)
      if (influence > maxHeat) maxHeat = influence
    }
  }
  const order: DangerLevel[] = ['LOW', 'MEDIUM', 'HIGH', 'EXTREME']
  let idx = order.indexOf(baseDanger)
  if (maxHeat > 0.62 && idx < 3) idx += 1
  return order[idx]
}

interface OsmElement {
  type: 'node' | 'way' | 'relation'
  id: number
  lat?: number
  lon?: number
  nodes?: number[]
  geometry?: Array<{ lat: number; lon: number }>
  tags?: Record<string, string>
}

const OVERPASS_ENDPOINTS = [
  {
    name: 'Overpass FR',
    url: 'https://overpass.openstreetmap.fr/api/interpreter',
  },
  {
    name: 'Overpass DE',
    url: 'https://overpass-api.de/api/interpreter',
  },
  {
    name: 'Overpass Kumi',
    url: 'https://overpass.kumi.systems/api/interpreter',
  },
]

const VALID_HIGHWAYS = new Set([
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'unclassified',
  'residential',
  'living_street',
  'service',
])

async function fetchFromOverpass(
  endpointUrl: string,
  query: string,
  timeoutMs: number,
): Promise<OsmElement[]> {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(endpointUrl, {
      method: 'POST',
      body: `data=${encodeURIComponent(query)}`,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        Accept: 'application/json',
      },
      signal: controller.signal,
    })
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }
    const contentType = (response.headers.get('content-type') || '').toLowerCase()
    const rawText = await response.text()
    if (contentType.includes('text/html') || rawText.trimStart().startsWith('<')) {
      throw new Error('Mirror returned HTML error page')
    }
    const parsed = JSON.parse(rawText) as { elements?: OsmElement[] }
    if (!Array.isArray(parsed.elements)) {
      throw new Error('Malformed Overpass payload')
    }
    return parsed.elements
  } finally {
    window.clearTimeout(timeout)
  }
}

/**
 * Fallback directly to OpenStreetMap v0.6 Map API JSON (CORS-enabled, high availability).
 * Uses a ~1.1km x 1.1km bbox to stay well within the 50,000 node API cap.
 */
async function fetchFromOsmPrimaryApi(
  lat: number,
  lng: number,
  halfSideMeters: number,
): Promise<OsmElement[]> {
  const capped = Math.min(550, Math.max(350, halfSideMeters))
  const radLat = (lat * Math.PI) / 180
  const dLat = (capped * 180) / (Math.PI * EARTH_RADIUS_M)
  const dLng = (capped * 180) / (Math.PI * EARTH_RADIUS_M * Math.cos(radLat))
  const west = (lng - dLng).toFixed(6)
  const south = (lat - dLat).toFixed(6)
  const east = (lng + dLng).toFixed(6)
  const north = (lat + dLat).toFixed(6)
  const url = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${west},${south},${east},${north}`

  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 18000)
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) throw new Error(`OSM API HTTP ${res.status}`)
    const data = (await res.json()) as { elements?: OsmElement[] }
    if (!Array.isArray(data.elements)) {
      throw new Error('Malformed OSM API payload')
    }

    // Build node coordinate lookup to attach geometry onto ways
    const nodeCoords = new Map<number, { lat: number; lon: number }>()
    for (const el of data.elements) {
      if (el.type === 'node' && el.lat !== undefined && el.lon !== undefined) {
        nodeCoords.set(el.id, { lat: el.lat, lon: el.lon })
      }
    }

    const normalized: OsmElement[] = []
    for (const el of data.elements) {
      if (el.type === 'node' && el.tags && Object.keys(el.tags).length > 0) {
        normalized.push(el)
      } else if (el.type === 'way' && el.tags && Array.isArray(el.nodes)) {
        if (!el.tags.building && !(el.tags.highway && VALID_HIGHWAYS.has(el.tags.highway))) {
          continue
        }
        const geom: Array<{ lat: number; lon: number }> = []
        for (const nid of el.nodes) {
          const pt = nodeCoords.get(nid)
          if (pt) geom.push(pt)
        }
        if (geom.length >= 2) {
          normalized.push({ ...el, geometry: geom })
        }
      }
    }
    return normalized
  } finally {
    window.clearTimeout(timeout)
  }
}

export async function downloadOsmSector(params: {
  name: string
  lat: number
  lng: number
  radiusMeters: number
  onProgress?: (status: string) => void
}): Promise<MapSector> {
  const { name, lat, lng, radiusMeters, onProgress } = params
  const halfSide = Math.max(750, Math.min(3000, radiusMeters))

  const radLat = (lat * Math.PI) / 180
  const dLat = (halfSide * 180) / (Math.PI * EARTH_RADIUS_M)
  const dLng = (halfSide * 180) / (Math.PI * EARTH_RADIUS_M * Math.cos(radLat))
  const south = (lat - dLat).toFixed(6)
  const north = (lat + dLat).toFixed(6)
  const west = (lng - dLng).toFixed(6)
  const east = (lng + dLng).toFixed(6)
  const bbox = `${south},${west},${north},${east}`

  const query = `[out:json][timeout:18];(way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service)$"](${bbox});way["building"](${bbox});node["amenity"~"^(pharmacy|hospital|clinic|doctors|police|fire_station|fuel)$"](${bbox});node["shop"~"^(supermarket|convenience|grocery|bakery|hardware|doityourself|trade|car_repair)$"](${bbox}););out geom;`

  let elements: OsmElement[] | null = null
  const attemptErrors: string[] = []

  for (const ep of OVERPASS_ENDPOINTS) {
    onProgress?.(`Downloading via ${ep.name}...`)
    try {
      elements = await fetchFromOverpass(ep.url, query, 20000)
      break
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'failed'
      attemptErrors.push(`${ep.name}: ${msg}`)
    }
  }

  // Fallback directly to OpenStreetMap v0.6 Map JSON API if Overpass nodes are busy
  if (!elements) {
    onProgress?.('Overpass busy — trying OpenStreetMap primary API...')
    try {
      elements = await fetchFromOsmPrimaryApi(lat, lng, halfSide)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'failed'
      attemptErrors.push(`OSM API: ${msg}`)
    }
  }

  if (!elements) {
    throw new Error(`Map download failed (${attemptErrors[0] || 'network unreachable'}).`)
  }

  onProgress?.(`Parsing ${elements.length} OpenStreetMap features...`)

  const roads: MapRoad[] = []
  const buildings: MapBuilding[] = []
  const poiNodes: Array<{
    id: string
    x: number
    y: number
    lat: number
    lng: number
    name: string
    category: PoiCategory
  }> = []

  const MAX_BUILDINGS = 750
  const MAX_ROADS = 550

  for (const el of elements) {
    const tags = el.tags || {}

    if (el.type === 'way' && tags.highway && el.geometry && el.geometry.length >= 2) {
      if (roads.length < MAX_ROADS) {
        const points = el.geometry.map((pt) =>
          latLngToLocalMeters(pt.lat, pt.lon, lat, lng),
        )
        roads.push({
          id: `r-${el.id}`,
          name: tags.name,
          highway: tags.highway,
          points,
        })
      }
    } else if (el.type === 'way' && tags.building && el.geometry && el.geometry.length >= 3) {
      if (buildings.length < MAX_BUILDINGS) {
        const poly = el.geometry.map((pt) =>
          latLngToLocalMeters(pt.lat, pt.lon, lat, lng),
        )
        const area = polygonArea(poly)
        if (area < 18) continue
        const center = polygonCenter(poly)
        const classified = classifyOsmTags(tags)
        buildings.push({
          id: `b-${el.id}`,
          polygon: poly,
          center,
          area,
          name: tags.name || tags['addr:housename'] || undefined,
          category: classified.category,
        })
      }
    } else if (el.type === 'node' && el.lat !== undefined && el.lon !== undefined) {
      const classified = classifyOsmTags(tags)
      if (classified.isNotable) {
        const [x, y] = latLngToLocalMeters(el.lat, el.lon, lat, lng)
        poiNodes.push({
          id: `n-${el.id}`,
          x,
          y,
          lat: el.lat,
          lng: el.lon,
          name:
            tags.name ||
            `${POI_CATEGORY_META[classified.category].label} #${String(el.id).slice(-3)}`,
          category: classified.category,
        })
      }
    }
  }

  if (buildings.length === 0 && roads.length === 0) {
    throw new Error(
      'No buildings or roads found at those coordinates. Try a populated town or use Procedural County.',
    )
  }

  // Merge notable OSM node tags onto their nearest building footprint
  const pois: MapPoi[] = []
  const usedBuildings = new Set<string>()
  const minPoiGap = Math.max(180, Math.round(halfSide * 0.14))

  for (const node of poiNodes) {
    if (pois.length >= 22) break
    if (pois.some((p) => Math.hypot(p.x - node.x, p.y - node.y) < minPoiGap)) {
      continue
    }
    let nearest: MapBuilding | null = null
    let nearestDist = 45
    for (const b of buildings) {
      const d = Math.hypot(b.center[0] - node.x, b.center[1] - node.y)
      if (d < nearestDist) {
        nearestDist = d
        nearest = b
      }
    }
    const targetBuildingId = nearest ? nearest.id : `virt-${node.id}`
    if (nearest) {
      nearest.category = node.category
      nearest.name = node.name
      usedBuildings.add(nearest.id)
    } else {
      const s = 12
      buildings.push({
        id: targetBuildingId,
        polygon: [
          [node.x - s, node.y - s],
          [node.x + s, node.y - s],
          [node.x + s, node.y + s],
          [node.x - s, node.y + s],
        ],
        center: [node.x, node.y],
        area: s * s * 4,
        name: node.name,
        category: node.category,
      })
      usedBuildings.add(targetBuildingId)
    }
    const meta = POI_CATEGORY_META[node.category]
    pois.push({
      id: `poi-${node.id}`,
      buildingId: targetBuildingId,
      name: node.name,
      category: node.category,
      x: nearest ? nearest.center[0] : node.x,
      y: nearest ? nearest.center[1] : node.y,
      lat: node.lat,
      lng: node.lng,
      danger: meta.baseDanger,
      noiseRisk: meta.baseNoise,
      status: 'UNSEARCHED',
      lootRemaining: rollPoiLoot(node.category),
      timesRaided: 0,
    })
  }

  // Promote notable tagged buildings to tactical POIs with clean spatial separation
  const notableCats = new Set<PoiCategory>(['MEDICAL', 'FOOD', 'HARDWARE', 'ARMORY', 'FUEL'])
  for (const b of buildings) {
    if (usedBuildings.has(b.id) || pois.length >= 24) continue
    if (notableCats.has(b.category) || b.name) {
      if (pois.some((p) => Math.hypot(p.x - b.center[0], p.y - b.center[1]) < minPoiGap)) {
        continue
      }
      usedBuildings.add(b.id)
      const meta = POI_CATEGORY_META[b.category]
      const ll = localMetersToLatLng(b.center[0], b.center[1], lat, lng)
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
        lootRemaining: rollPoiLoot(b.category),
        hasTrappedSurvivor:
          (b.category === 'RESIDENTIAL' || b.category === 'COMMERCIAL') && Math.random() < 0.25,
        timesRaided: 0,
      })
    }
  }

  // Sample distributed residential/hardware POIs so every downloaded city is rich without clutter
  const remaining = buildings.filter((b) => !usedBuildings.has(b.id))
  const desiredTotalPois = Math.min(28, Math.max(16, pois.length + 10))
  if (pois.length < desiredTotalPois && remaining.length > 0) {
    const step = Math.max(1, Math.floor(remaining.length / (desiredTotalPois - pois.length + 4)))
    for (let i = 0; i < remaining.length && pois.length < desiredTotalPois; i += step) {
      const b = remaining[i]
      if (pois.some((p) => Math.hypot(p.x - b.center[0], p.y - b.center[1]) < minPoiGap * 1.15)) {
        continue
      }
      const cat: PoiCategory = b.area > 550 ? 'HARDWARE' : b.category
      b.category = cat
      const meta = POI_CATEGORY_META[cat]
      const ll = localMetersToLatLng(b.center[0], b.center[1], lat, lng)
      pois.push({
        id: `poi-${b.id}`,
        buildingId: b.id,
        name:
          b.name ||
          (cat === 'RESIDENTIAL'
            ? `Residence #${pois.length + 1}`
            : `${meta.label} #${pois.length + 1}`),
        category: cat,
        x: b.center[0],
        y: b.center[1],
        lat: ll.lat,
        lng: ll.lng,
        danger: meta.baseDanger,
        noiseRisk: meta.baseNoise,
        status: 'UNSEARCHED',
        lootRemaining: rollPoiLoot(cat),
        hasTrappedSurvivor:
          (cat === 'RESIDENTIAL' || cat === 'COMMERCIAL') && Math.random() < 0.28,
        timesRaided: 0,
      })
    }
  }

  const dangerZones = buildDangerZones(pois, buildings, halfSide)
  for (const poi of pois) {
    poi.danger = adjustDangerByHeat(poi.danger, poi.x, poi.y, dangerZones)
  }

  const safehouseCandidate =
    buildings
      .filter((b) => b.category === 'RESIDENTIAL')
      .sort(
        (a, b) =>
          Math.hypot(a.center[0], a.center[1]) - Math.hypot(b.center[0], b.center[1]),
      )[0] || buildings[0]

  return {
    id: `osm-${Date.now()}`,
    name,
    source: 'osm',
    centerLat: lat,
    centerLng: lng,
    radiusMeters: halfSide,
    downloadedAt: Date.now(),
    roads,
    buildings,
    pois,
    dangerZones,
    safehouseBuildingId: safehouseCandidate ? safehouseCandidate.id : null,
  }
}
