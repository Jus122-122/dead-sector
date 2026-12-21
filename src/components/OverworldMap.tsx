import {
  Crosshair,
  Download,
  Home,
  Minus,
  Plus,
  Radar,
  Radio,
  ShieldAlert,
  Swords,
  Trees,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { POI_CATEGORY_META, RESOURCE_META } from '../data/constants'
import {
  drawPoiGlyph,
  drawTerrainPatch,
  getMapBackdropPattern,
} from '../lib/mapAssets'
import { ensureSectorTerrain, evaluateAoeTarget } from '../lib/sectorTerrain'
import { useGameStore } from '../store/useGameStore'
import type { MapBuilding, MapPoi, ResourceKey } from '../types/game'

interface Camera {
  /** Center offset in world meters */
  x: number
  y: number
  /** Pixels per meter */
  zoom: number
}

const AOE_RADIUS_M = 230

export function OverworldMap() {
  const sectors = useGameStore((s) => s.sectors)
  const activeSectorId = useGameStore((s) => s.activeSectorId)
  const selectedPoiId = useGameStore((s) => s.selectedPoiId)
  const selectedBuildingId = useGameStore((s) => s.selectedBuildingId)
  const activeRaid = useGameStore((s) => s.activeRaid)
  const horde = useGameStore((s) => s.horde)
  const selectPoi = useGameStore((s) => s.selectPoi)
  const sweepAoeArea = useGameStore((s) => s.sweepAoeArea)
  const setImporterOpen = useGameStore((s) => s.setImporterOpen)
  const setRaidModalOpen = useGameStore((s) => s.setRaidModalOpen)
  const setActiveTab = useGameStore((s) => s.setActiveTab)

  const sector = useMemo(
    () => sectors.find((s) => s.id === activeSectorId) || sectors[0],
    [sectors, activeSectorId],
  )
  const terrainPatches = useMemo(() => ensureSectorTerrain(sector), [sector])

  const [aoeMode, setAoeMode] = useState(false)
  const [aoeSelection, setAoeSelection] = useState<{
    sectorId: string
    x: number
    y: number
  } | null>(null)
  const aoePoint = useMemo(
    () =>
      aoeSelection && aoeSelection.sectorId === sector.id
        ? { x: aoeSelection.x, y: aoeSelection.y }
        : null,
    [aoeSelection, sector.id],
  )
  const [sweepToast, setSweepToast] = useState<string | null>(null)

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const cameraRef = useRef<Camera>({ x: 0, y: 0, zoom: 0.26 })
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map())
  const dragRef = useRef<{
    active: boolean
    moved: boolean
    startX: number
    startY: number
    camStartX: number
    camStartY: number
    pinchStartDist: number
    pinchStartZoom: number
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    camStartX: 0,
    camStartY: 0,
    pinchStartDist: 0,
    pinchStartZoom: 0.26,
  })
  const [size, setSize] = useState({ w: 800, h: 600 })

  const showSweepToast = useCallback((msg: string) => {
    setSweepToast(msg)
    window.setTimeout(() => setSweepToast((cur) => (cur === msg ? null : cur)), 3800)
  }, [])

  // Recenter camera when sector changes
  useEffect(() => {
    const safeB = sector.buildings.find((b) => b.id === sector.safehouseBuildingId)
    cameraRef.current = {
      x: safeB ? safeB.center[0] : 0,
      y: safeB ? safeB.center[1] : 0,
      zoom: Math.max(0.16, Math.min(0.45, 340 / Math.max(900, sector.radiusMeters))),
    }
  }, [sector.id, sector.radiusMeters, sector.safehouseBuildingId, sector.buildings])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setSize({
          w: Math.max(200, Math.floor(entry.contentRect.width)),
          h: Math.max(200, Math.floor(entry.contentRect.height)),
        })
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const worldToScreen = useCallback(
    (wx: number, wy: number, w: number, h: number): [number, number] => {
      const cam = cameraRef.current
      return [w / 2 + (wx - cam.x) * cam.zoom, h / 2 - (wy - cam.y) * cam.zoom]
    },
    [],
  )

  const screenToWorld = useCallback(
    (sx: number, sy: number, w: number, h: number): [number, number] => {
      const cam = cameraRef.current
      return [cam.x + (sx - w / 2) / cam.zoom, cam.y - (sy - h / 2) / cam.zoom]
    },
    [],
  )

  // Animation render loop
  useEffect(() => {
    let raf = 0
    const render = (now: number) => {
      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = size.w
      const h = size.h
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr)
        canvas.height = Math.floor(h * dpr)
      }

      ctx.save()
      ctx.scale(dpr, dpr)

      // 0. Textured topographic dark slate map base
      const topoPattern = getMapBackdropPattern(ctx)
      ctx.fillStyle = topoPattern || '#0e1317'
      ctx.fillRect(0, 0, w, h)

      const cam = cameraRef.current
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.0035)

      // Subtle tactical meter grid
      const gridStep = cam.zoom < 0.25 ? 500 : cam.zoom < 0.65 ? 200 : 100
      const [minWx, maxWy] = screenToWorld(0, 0, w, h)
      const [maxWx, minWy] = screenToWorld(w, h, w, h)
      const startX = Math.floor(minWx / gridStep) * gridStep
      const startY = Math.floor(minWy / gridStep) * gridStep

      ctx.strokeStyle = 'rgba(130, 160, 175, 0.055)'
      ctx.lineWidth = 1
      ctx.beginPath()
      for (let gx = startX; gx <= maxWx; gx += gridStep) {
        const [sx] = worldToScreen(gx, 0, w, h)
        ctx.moveTo(sx, 0)
        ctx.lineTo(sx, h)
      }
      for (let gy = startY; gy <= maxWy; gy += gridStep) {
        const [, sy] = worldToScreen(0, gy, w, h)
        ctx.moveTo(0, sy)
        ctx.lineTo(w, sy)
      }
      ctx.stroke()

      // 1. Organic Terrain Assets (Woodland groves, open fields, greenbelt parks)
      for (const patch of terrainPatches) {
        const [sx, sy] = worldToScreen(patch.x, patch.y, w, h)
        const maxR = Math.max(patch.radiusX, patch.radiusY) * cam.zoom
        if (sx + maxR < 0 || sx - maxR > w || sy + maxR < 0 || sy - maxR > h) continue
        drawTerrainPatch(ctx, patch, sx, sy, cam.zoom)
      }

      // Sector boundary perimeter box
      const r = sector.radiusMeters
      const [bx1, by1] = worldToScreen(-r, r, w, h)
      const [bx2, by2] = worldToScreen(r, -r, w, h)
      ctx.strokeStyle = 'rgba(212, 154, 58, 0.26)'
      ctx.setLineDash([8, 6])
      ctx.lineWidth = 1.5
      ctx.strokeRect(bx1, by1, bx2 - bx1, by2 - by1)
      ctx.setLineDash([])

      // 2. Dual-stroke Roads + Highway Centerlines + Arterial Labels
      const drawnLabels = new Set<string>()
      for (const road of sector.roads) {
        if (road.points.length < 2) continue
        const hw = road.highway
        const isMajor = hw === 'motorway' || hw === 'trunk' || hw === 'primary'
        const isMed = hw === 'secondary' || hw === 'tertiary'

        ctx.beginPath()
        road.points.forEach(([px, py], idx) => {
          const [sx, sy] = worldToScreen(px, py, w, h)
          if (idx === 0) ctx.moveTo(sx, sy)
          else ctx.lineTo(sx, sy)
        })

        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        if (isMajor) {
          // Outer dark casing
          ctx.strokeStyle = '#090c0f'
          ctx.lineWidth = Math.max(4.5, 13 * cam.zoom)
          ctx.stroke()
          // Asphalt bed
          ctx.strokeStyle = '#38434e'
          ctx.lineWidth = Math.max(2.8, 9.5 * cam.zoom)
          ctx.stroke()
          // Dashed tactical amber highway stripe
          ctx.strokeStyle = 'rgba(222, 166, 68, 0.42)'
          ctx.lineWidth = Math.max(1, 1.4 * cam.zoom)
          ctx.setLineDash([6, 6])
          ctx.stroke()
          ctx.setLineDash([])

          // Major road name label
          if (road.name && cam.zoom >= 0.15 && !drawnLabels.has(road.name)) {
            drawnLabels.add(road.name)
            const mid = road.points[Math.floor(road.points.length / 2)]
            const [lx, ly] = worldToScreen(mid[0], mid[1], w, h)
            if (lx > 40 && lx < w - 40 && ly > 40 && ly < h - 40) {
              ctx.fillStyle = 'rgba(13, 17, 22, 0.78)'
              ctx.font = '700 9px ui-monospace, monospace'
              const tw = ctx.measureText(road.name).width + 8
              ctx.fillRect(lx - tw / 2, ly - 7, tw, 13)
              ctx.fillStyle = '#c8a665'
              ctx.textAlign = 'center'
              ctx.fillText(road.name, lx, ly + 3)
            }
          }
        } else if (isMed) {
          ctx.strokeStyle = '#12171c'
          ctx.lineWidth = Math.max(2.8, 8 * cam.zoom)
          ctx.stroke()
          ctx.strokeStyle = '#2d3741'
          ctx.lineWidth = Math.max(1.8, 5.8 * cam.zoom)
          ctx.stroke()
        } else {
          ctx.strokeStyle = '#212932'
          ctx.lineWidth = Math.max(1.1, 3.6 * cam.zoom)
          ctx.stroke()
        }
      }

      // 3. Architectural Building Footprints (with subtle roof tint & drop shadow)
      const poiBuildingSet = new Set(sector.pois.map((p) => p.buildingId))
      for (const b of sector.buildings) {
        if (b.polygon.length < 3) continue
        const [cx, cy] = worldToScreen(b.center[0], b.center[1], w, h)
        if (cx < -60 || cx > w + 60 || cy < -60 || cy > h + 60) continue

        const isSafehouse = b.id === sector.safehouseBuildingId
        const isSelected = b.id === selectedBuildingId
        const isPoi = poiBuildingSet.has(b.id)
        const inAoePreview =
          aoePoint !== null &&
          !isPoi &&
          !isSafehouse &&
          Math.hypot(b.center[0] - aoePoint.x, b.center[1] - aoePoint.y) <= AOE_RADIUS_M

        // Subtle architectural shadow
        if (cam.zoom >= 0.26) {
          ctx.beginPath()
          b.polygon.forEach(([px, py], idx) => {
            const [sx, sy] = worldToScreen(px, py, w, h)
            if (idx === 0) ctx.moveTo(sx + 2, sy + 2.5)
            else ctx.lineTo(sx + 2, sy + 2.5)
          })
          ctx.closePath()
          ctx.fillStyle = 'rgba(0, 0, 0, 0.38)'
          ctx.fill()
        }

        ctx.beginPath()
        b.polygon.forEach(([px, py], idx) => {
          const [sx, sy] = worldToScreen(px, py, w, h)
          if (idx === 0) ctx.moveTo(sx, sy)
          else ctx.lineTo(sx, sy)
        })
        ctx.closePath()

        if (isSafehouse) {
          ctx.fillStyle = 'rgba(111, 140, 74, 0.65)'
          ctx.strokeStyle = '#a8d972'
          ctx.lineWidth = 2
        } else if (isSelected) {
          ctx.fillStyle = 'rgba(212, 154, 58, 0.42)'
          ctx.strokeStyle = '#f0ba59'
          ctx.lineWidth = 2
        } else if (inAoePreview) {
          ctx.fillStyle = 'rgba(212, 154, 58, 0.34)'
          ctx.strokeStyle = '#f0ba59'
          ctx.lineWidth = 1.4
        } else if (isPoi) {
          ctx.fillStyle = '#2d3945'
          ctx.strokeStyle = '#5c7082'
          ctx.lineWidth = 1.3
        } else if (b.category === 'HARDWARE' || b.category === 'COMMERCIAL') {
          ctx.fillStyle = '#222b34'
          ctx.strokeStyle = '#364554'
          ctx.lineWidth = 0.9
        } else {
          // Subtle warm slate-terracotta residential roofs so small houses read clearly
          ctx.fillStyle = '#272629'
          ctx.strokeStyle = '#3f3d42'
          ctx.lineWidth = 0.85
        }
        ctx.fill()
        ctx.stroke()
      }

      // 4. Swept AOE Combed Zones (olive tactical rings showing cleared neighborhoods/fields/woods)
      for (const sw of sector.sweptZones || []) {
        const [sx, sy] = worldToScreen(sw.x, sw.y, w, h)
        const sr = sw.radius * cam.zoom
        if (sx + sr < 0 || sx - sr > w || sy + sr < 0 || sy - sr > h) continue
        ctx.fillStyle = 'rgba(111, 140, 74, 0.14)'
        ctx.strokeStyle = 'rgba(143, 189, 96, 0.5)'
        ctx.lineWidth = 1.4
        ctx.setLineDash([6, 4])
        ctx.beginPath()
        ctx.arc(sx, sy, sr, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
        ctx.setLineDash([])
        if (sr >= 22) {
          ctx.fillStyle = 'rgba(176, 222, 128, 0.78)'
          ctx.font = '700 9px ui-monospace, monospace'
          ctx.textAlign = 'center'
          ctx.fillText(`SWEPT D${sw.sweptDay}`, sx, sy + 3)
        }
      }

      // Live AOE Targeting Ring when player taps a zone in AOE Sweep mode
      if (aoePoint) {
        const [ax, ay] = worldToScreen(aoePoint.x, aoePoint.y, w, h)
        const ar = AOE_RADIUS_M * cam.zoom
        ctx.fillStyle = 'rgba(212, 154, 58, 0.16)'
        ctx.strokeStyle = '#f3c66c'
        ctx.lineWidth = 2
        ctx.setLineDash([8, 5])
        ctx.beginPath()
        ctx.arc(ax, ay, ar, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
        ctx.setLineDash([])

        // Crosshair center
        ctx.strokeStyle = '#f3c66c'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.moveTo(ax - 8, ay)
        ctx.lineTo(ax + 8, ay)
        ctx.moveTo(ax, ay - 8)
        ctx.lineTo(ax, ay + 8)
        ctx.stroke()
      }

      // 5. Crimson zombie density danger heat overlays
      for (const dz of sector.dangerZones) {
        const [sx, sy] = worldToScreen(dz.x, dz.y, w, h)
        const sr = dz.radius * cam.zoom * (0.97 + pulse * 0.04)
        if (sx + sr < 0 || sx - sr > w || sy + sr < 0 || sy - sr > h) continue

        const grad = ctx.createRadialGradient(sx, sy, sr * 0.08, sx, sy, sr)
        const alphaCore = Math.min(0.4, 0.13 + dz.intensity * 0.24)
        grad.addColorStop(0, `rgba(194, 42, 42, ${alphaCore.toFixed(3)})`)
        grad.addColorStop(0.55, `rgba(165, 34, 34, ${(alphaCore * 0.45).toFixed(3)})`)
        grad.addColorStop(1, 'rgba(140, 24, 24, 0)')

        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(sx, sy, sr, 0, Math.PI * 2)
        ctx.fill()

        ctx.strokeStyle = `rgba(214, 62, 62, ${(0.18 + dz.intensity * 0.24).toFixed(2)})`
        ctx.lineWidth = 1
        ctx.setLineDash([4, 5])
        ctx.beginPath()
        ctx.arc(sx, sy, sr * 0.72, 0, Math.PI * 2)
        ctx.stroke()
        ctx.setLineDash([])
      }

      // 6. Fortified Safehouse Bunker Beacon + Command & Conquer Tactical Radar Sweep
      const safehouse = sector.buildings.find((b) => b.id === sector.safehouseBuildingId)
      if (safehouse) {
        const [sx, sy] = worldToScreen(safehouse.center[0], safehouse.center[1], w, h)
        const radarR = Math.min(240, Math.max(85, 620 * cam.zoom))
        const sweep = (now * 0.00055) % (Math.PI * 2)

        // Rotating C&C tactical EVA radar sweep wedge
        const radGrad = ctx.createRadialGradient(sx, sy, 8, sx, sy, radarR)
        radGrad.addColorStop(0, 'rgba(138, 198, 92, 0.18)')
        radGrad.addColorStop(0.7, 'rgba(138, 198, 92, 0.06)')
        radGrad.addColorStop(1, 'rgba(138, 198, 92, 0)')
        ctx.fillStyle = radGrad
        ctx.beginPath()
        ctx.moveTo(sx, sy)
        ctx.arc(sx, sy, radarR, sweep - 0.45, sweep)
        ctx.closePath()
        ctx.fill()

        ctx.strokeStyle = 'rgba(154, 214, 102, 0.25)'
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.moveTo(sx, sy)
        ctx.lineTo(sx + Math.cos(sweep) * radarR, sy + Math.sin(sweep) * radarR)
        ctx.stroke()

        // Range ring
        ctx.strokeStyle = 'rgba(138, 184, 101, 0.14)'
        ctx.setLineDash([4, 6])
        ctx.beginPath()
        ctx.arc(sx, sy, radarR, 0, Math.PI * 2)
        ctx.stroke()
        ctx.setLineDash([])

        const ringR = 19 + pulse * 8
        ctx.strokeStyle = 'rgba(138, 184, 101, 0.62)'
        ctx.lineWidth = 1.6
        ctx.beginPath()
        ctx.arc(sx, sy, ringR, 0, Math.PI * 2)
        ctx.stroke()

        // C&C corner lock brackets around Safehouse
        const br = 17
        ctx.strokeStyle = '#b4e882'
        ctx.lineWidth = 1.6
        ctx.beginPath()
        ctx.moveTo(sx - br, sy - br + 5)
        ctx.lineTo(sx - br, sy - br)
        ctx.lineTo(sx - br + 5, sy - br)
        ctx.moveTo(sx + br - 5, sy - br)
        ctx.lineTo(sx + br, sy - br)
        ctx.lineTo(sx + br, sy - br + 5)
        ctx.moveTo(sx - br, sy + br - 5)
        ctx.lineTo(sx - br, sy + br)
        ctx.lineTo(sx - br + 5, sy + br)
        ctx.moveTo(sx + br - 5, sy + br)
        ctx.lineTo(sx + br, sy + br)
        ctx.lineTo(sx + br, sy + br - 5)
        ctx.stroke()

        // Shield emblem
        ctx.fillStyle = '#5c7a3b'
        ctx.strokeStyle = '#d7f0b8'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(sx, sy - 12)
        ctx.lineTo(sx + 11, sy - 4)
        ctx.lineTo(sx + 8, sy + 10)
        ctx.lineTo(sx, sy + 13)
        ctx.lineTo(sx - 8, sy + 10)
        ctx.lineTo(sx - 11, sy - 4)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()

        // House roof inside shield
        ctx.strokeStyle = '#eef8df'
        ctx.lineWidth = 1.8
        ctx.beginPath()
        ctx.moveTo(sx - 5, sy + 1)
        ctx.lineTo(sx, sy - 4)
        ctx.lineTo(sx + 5, sy + 1)
        ctx.stroke()

        ctx.fillStyle = '#d7f0b8'
        ctx.font = '700 10px ui-monospace, monospace'
        ctx.textAlign = 'center'
        ctx.fillText('SAFEHOUSE', sx, sy - 21)
      }

      // 7. Migrating Horde vector
      if ((horde.incoming || horde.active) && safehouse) {
        const [ox, oy] = worldToScreen(horde.originX, horde.originY, w, h)
        const [tx, ty] = worldToScreen(safehouse.center[0], safehouse.center[1], w, h)
        ctx.strokeStyle = 'rgba(220, 56, 56, 0.85)'
        ctx.lineWidth = 2.5
        ctx.setLineDash([8, 5])
        ctx.beginPath()
        ctx.moveTo(ox, oy)
        ctx.lineTo(tx, ty)
        ctx.stroke()
        ctx.setLineDash([])

        const frac = horde.active ? 0.96 : Math.max(0.08, 1 - horde.etaMinutes / 55)
        const hx = ox + (tx - ox) * frac
        const hy = oy + (ty - oy) * frac
        ctx.fillStyle = '#e03e3e'
        ctx.beginPath()
        ctx.arc(hx, hy, 7 + pulse * 3, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#fff'
        ctx.font = '700 9px ui-monospace, monospace'
        ctx.textAlign = 'center'
        ctx.fillText('HORDE', hx, hy - 12)
      }

      // 8. Active Raid squad vector + moving marker
      if (activeRaid) {
        const [x1, y1] = worldToScreen(activeRaid.startX, activeRaid.startY, w, h)
        const [x2, y2] = worldToScreen(activeRaid.targetX, activeRaid.targetY, w, h)
        ctx.strokeStyle = 'rgba(212, 154, 58, 0.85)'
        ctx.lineWidth = 2
        ctx.setLineDash([5, 4])
        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.lineTo(x2, y2)
        ctx.stroke()
        ctx.setLineDash([])

        const frac =
          activeRaid.phase === 'outbound'
            ? activeRaid.progress
            : activeRaid.phase === 'encounter'
              ? 1
              : 1 - activeRaid.progress
        const sx = x1 + (x2 - x1) * frac
        const sy = y1 + (y2 - y1) * frac

        ctx.fillStyle = '#f0b443'
        ctx.strokeStyle = '#0d1013'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(sx, sy, 7.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()

        ctx.fillStyle = '#f8d283'
        ctx.font = '700 9px ui-monospace, monospace'
        ctx.textAlign = 'center'
        ctx.fillText(activeRaid.phase === 'encounter' ? 'ENGAGED' : 'SQUAD', sx, sy - 11)
      }

      // 9. Iconographic Tactical POI Markers
      for (const poi of sector.pois) {
        if (poi.buildingId === sector.safehouseBuildingId) continue
        const [sx, sy] = worldToScreen(poi.x, poi.y, w, h)
        if (sx < -30 || sx > w + 30 || sy < -30 || sy > h + 30) continue

        const meta = POI_CATEGORY_META[poi.category]
        const isSelected = poi.id === selectedPoiId
        const isCleared = poi.status === 'CLEARED'
        const basePinR = cam.zoom < 0.2 ? 6.5 : cam.zoom < 0.45 ? 8.5 : 10
        const pinR = isSelected ? basePinR + 2.5 : basePinR

        if (isSelected) {
          ctx.strokeStyle = '#f0ba59'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.arc(sx, sy, pinR + 5 + pulse * 3, 0, Math.PI * 2)
          ctx.stroke()
        }

        // Pin drop shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.48)'
        ctx.beginPath()
        ctx.arc(sx + 1, sy + 2, pinR, 0, Math.PI * 2)
        ctx.fill()

        ctx.fillStyle = isCleared ? '#2d3740' : meta.color
        ctx.strokeStyle = isSelected ? '#ffffff' : '#0b0e12'
        ctx.lineWidth = isSelected ? 2 : 1.5
        ctx.beginPath()
        ctx.arc(sx, sy, pinR, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()

        // Crisp vector glyph inside marker
        if (!isCleared) {
          drawPoiGlyph(ctx, poi.category, sx, sy, pinR)
        }

        // Short category tag at medium+ zoom or when selected
        if (cam.zoom >= 0.28 || isSelected) {
          ctx.fillStyle = isCleared ? '#697785' : '#e5ebf0'
          ctx.font = '700 9px ui-monospace, monospace'
          ctx.textAlign = 'center'
          ctx.fillText(meta.short, sx, sy + pinR + 10)
        }

        if (poi.hasTrappedSurvivor && !isCleared) {
          ctx.fillStyle = '#7ad4ff'
          ctx.beginPath()
          ctx.arc(sx + pinR - 1, sy - pinR + 1, 3.2, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      // Scale bar bottom-right
      const scaleMeters =
        cam.zoom < 0.16 ? 1000 : cam.zoom < 0.35 ? 500 : cam.zoom < 0.8 ? 200 : 100
      const scalePx = scaleMeters * cam.zoom
      const sbx = w - 16 - scalePx
      const sby = h - 18
      ctx.strokeStyle = 'rgba(200, 212, 224, 0.55)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(sbx, sby - 4)
      ctx.lineTo(sbx, sby)
      ctx.lineTo(sbx + scalePx, sby)
      ctx.lineTo(sbx + scalePx, sby - 4)
      ctx.stroke()
      ctx.fillStyle = 'rgba(200, 212, 224, 0.65)'
      ctx.font = '600 9px ui-monospace, monospace'
      ctx.textAlign = 'right'
      ctx.fillText(
        scaleMeters >= 1000 ? `${scaleMeters / 1000}km` : `${scaleMeters}m`,
        w - 16,
        sby - 6,
      )

      ctx.restore()
      raf = requestAnimationFrame(render)
    }

    raf = requestAnimationFrame(render)
    return () => cancelAnimationFrame(raf)
  }, [
    sector,
    terrainPatches,
    size,
    selectedPoiId,
    selectedBuildingId,
    activeRaid,
    horde,
    aoePoint,
    worldToScreen,
    screenToWorld,
  ])

  const handleTap = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      const sx = clientX - rect.left
      const sy = clientY - rect.top
      const [wx, wy] = screenToWorld(sx, sy, rect.width, rect.height)

      // In AOE Sweep Mode, any tap drops the 230m Area Sweep reticle over non-POI houses/fields/woods!
      if (aoeMode) {
        selectPoi(null, null)
        setAoeSelection({ sectorId: sector.id, x: wx, y: wy })
        return
      }

      const hitRadiusMeters = 24 / cameraRef.current.zoom

      // 1. Check POIs first
      let bestPoi: MapPoi | null = null
      let bestDist = hitRadiusMeters
      for (const poi of sector.pois) {
        const d = Math.hypot(poi.x - wx, poi.y - wy)
        if (d < bestDist) {
          bestDist = d
          bestPoi = poi
        }
      }
      if (bestPoi) {
        setAoeSelection(null)
        selectPoi(bestPoi.id, bestPoi.buildingId)
        return
      }

      // 2. Check any building footprint
      let bestBuilding: MapBuilding | null = null
      let bestBDist = hitRadiusMeters * 1.1
      for (const b of sector.buildings) {
        const d = Math.hypot(b.center[0] - wx, b.center[1] - wy)
        if (d < bestBDist) {
          bestBDist = d
          bestBuilding = b
        }
      }
      if (bestBuilding) {
        setAoeSelection(null)
        selectPoi(null, bestBuilding.id)
      } else {
        selectPoi(null, null)
        setAoeSelection(null)
      }
    },
    [aoeMode, sector, screenToWorld, selectPoi],
  )

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const pts = Array.from(pointersRef.current.values())
    if (pts.length === 1) {
      dragRef.current = {
        active: true,
        moved: false,
        startX: e.clientX,
        startY: e.clientY,
        camStartX: cameraRef.current.x,
        camStartY: cameraRef.current.y,
        pinchStartDist: 0,
        pinchStartZoom: cameraRef.current.zoom,
      }
    } else if (pts.length === 2) {
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
      dragRef.current.pinchStartDist = Math.max(10, dist)
      dragRef.current.pinchStartZoom = cameraRef.current.zoom
      dragRef.current.moved = true
    }
  }

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const pts = Array.from(pointersRef.current.values())

    if (pts.length === 2 && dragRef.current.pinchStartDist > 0) {
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
      const factor = dist / dragRef.current.pinchStartDist
      cameraRef.current.zoom = Math.max(
        0.09,
        Math.min(2.8, dragRef.current.pinchStartZoom * factor),
      )
      dragRef.current.moved = true
      return
    }

    if (pts.length === 1 && dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX
      const dy = e.clientY - dragRef.current.startY
      if (Math.hypot(dx, dy) > 7) {
        dragRef.current.moved = true
      }
      cameraRef.current.x = dragRef.current.camStartX - dx / cameraRef.current.zoom
      cameraRef.current.y = dragRef.current.camStartY + dy / cameraRef.current.zoom
    }
  }

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasTap =
      pointersRef.current.size === 1 &&
      dragRef.current.active &&
      !dragRef.current.moved
    pointersRef.current.delete(e.pointerId)
    if (pointersRef.current.size === 0) {
      dragRef.current.active = false
    }
    if (wasTap) {
      handleTap(e.clientX, e.clientY)
    }
  }

  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const factor = e.deltaY < 0 ? 1.15 : 0.87
    cameraRef.current.zoom = Math.max(0.09, Math.min(2.8, cameraRef.current.zoom * factor))
  }

  const recenterSafehouse = () => {
    const safeB = sector.buildings.find((b) => b.id === sector.safehouseBuildingId)
    cameraRef.current.x = safeB ? safeB.center[0] : 0
    cameraRef.current.y = safeB ? safeB.center[1] : 0
    cameraRef.current.zoom = 0.28
  }

  const zoomBy = (mult: number) => {
    cameraRef.current.zoom = Math.max(0.09, Math.min(2.8, cameraRef.current.zoom * mult))
  }

  const aoePreview = useMemo(
    () => (aoePoint ? evaluateAoeTarget(sector, aoePoint.x, aoePoint.y, AOE_RADIUS_M) : null),
    [sector, aoePoint],
  )

  const handleConfirmAoeSweep = () => {
    if (!aoePoint) return
    const res = sweepAoeArea({ x: aoePoint.x, y: aoePoint.y, radius: AOE_RADIUS_M })
    if (!res.ok) {
      showSweepToast(res.error || 'Cannot sweep this zone.')
    } else {
      const haul = (Object.entries(res.loot || {}) as Array<[ResourceKey, number]>)
        .filter(([, v]) => v > 0)
        .map(([k, v]) => `+${v} ${RESOURCE_META[k].short}`)
        .join(' ')
      showSweepToast(`Swept ${res.label}: ${haul}`)
      setAoeSelection(null)
    }
  }

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden bg-[#0e1317]">
      <canvas
        ref={canvasRef}
        className={`tactical-canvas h-full w-full ${
          aoeMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
        }`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      />

      {/* Top-Left Sector Control Bar */}
      <div className="pointer-events-none absolute top-3 left-3 right-16 z-10 flex flex-wrap items-center gap-2">
        <button
          id="open-sector-importer-btn"
          type="button"
          onClick={() => setImporterOpen(true)}
          className="pointer-events-auto surface-panel flex min-h-10 max-w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left transition hover:border-[#d49a3a]/60 active:scale-[0.98]"
        >
          <Download className="h-4 w-4 shrink-0 text-[#d49a3a]" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-semibold tracking-wide text-[#e6edf3]">
                {sector.name}
              </span>
              <span
                className={`font-tactical shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                  sector.source === 'osm'
                    ? 'bg-[#6f8c4a]/25 text-[#a7d176]'
                    : 'bg-[#5a829c]/25 text-[#9bc6e3]'
                }`}
              >
                {sector.source === 'osm' ? 'OSM CACHED' : 'PROCEDURAL'}
              </span>
            </div>
            <div className="font-tactical truncate text-[10px] text-[#8c9aa6]">
              {sector.pois.length} POIs · {sector.buildings.length} structs · Tap to Import City
            </div>
          </div>
        </button>

        {/* AOE Non-POI Houses / Fields / Woodland Sweep Mode Toggle */}
        <button
          id="toggle-aoe-sweep-btn"
          type="button"
          onClick={() => {
            setAoeMode((v) => {
              const next = !v
              if (!next) setAoeSelection(null)
              else selectPoi(null, null)
              return next
            })
          }}
          className={`pointer-events-auto flex min-h-10 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition active:scale-95 ${
            aoeMode
              ? 'border-[#f0ba59] bg-[#2e2311]/95 text-[#f7d27a] shadow-lg'
              : 'surface-panel text-[#cfd8e0] hover:border-[#6f8c4a]/70'
          }`}
          title="Sweep non-POI small houses, fields, or woodland groves in a 230m AOE circle"
        >
          <Radar className={`h-4 w-4 shrink-0 ${aoeMode ? 'animate-spin' : 'text-[#8ab865]'}`} />
          <span>{aoeMode ? 'AOE Sweep: ON' : 'AOE Sweep'}</span>
        </button>

        {activeRaid && (
          <button
            id="active-raid-banner-btn"
            type="button"
            onClick={() => setRaidModalOpen(true)}
            className="pointer-events-auto flex min-h-10 items-center gap-2 rounded-lg border border-[#d49a3a]/60 bg-[#261d11]/95 px-3 py-1.5 text-xs font-semibold text-[#f3c66c] shadow-lg transition hover:bg-[#332616]"
          >
            <Swords className="h-4 w-4 shrink-0 animate-pulse" />
            <span className="font-tactical">
              {activeRaid.phase === 'outbound'
                ? `EN ROUTE ${Math.round(activeRaid.progress * 100)}%`
                : activeRaid.phase === 'encounter'
                  ? 'RAID CONTACT — OPEN'
                  : `EXTRACTING ${Math.round(activeRaid.progress * 100)}%`}
            </span>
          </button>
        )}

        {(horde.incoming || horde.active) && (
          <button
            type="button"
            onClick={() => setActiveTab('compound')}
            className="pointer-events-auto flex min-h-10 items-center gap-2 rounded-lg border border-[#d93838]/70 bg-[#2b1010]/95 px-3 py-1.5 text-xs font-semibold text-[#ff9191] shadow-lg"
          >
            <ShieldAlert className="h-4 w-4 shrink-0 animate-pulse" />
            <span className="font-tactical">
              {horde.active
                ? `HORDE AT WALLS (${horde.waveNumber}) — DEFEND`
                : `HORDE ETA ${Math.ceil(horde.etaMinutes)}m`}
            </span>
          </button>
        )}
      </div>

      {/* Right-Side Map Zoom & Safehouse Controls */}
      <div className="absolute top-3 right-3 z-10 flex flex-col gap-1.5">
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => zoomBy(1.3)}
          className="surface-panel flex h-10 w-10 items-center justify-center rounded-lg text-[#dfe5ea] active:scale-95"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => zoomBy(0.76)}
          className="surface-panel flex h-10 w-10 items-center justify-center rounded-lg text-[#dfe5ea] active:scale-95"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label="Center on Safehouse"
          onClick={recenterSafehouse}
          className="surface-panel flex h-10 w-10 items-center justify-center rounded-lg text-[#9ac767] active:scale-95"
        >
          <Crosshair className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label="Enter Compound"
          onClick={() => setActiveTab('compound')}
          className="surface-panel flex h-10 w-10 items-center justify-center rounded-lg text-[#d49a3a] active:scale-95"
          title="Enter 2D Compound"
        >
          <Home className="h-4 w-4" />
        </button>
      </div>

      {/* AOE Sweep Confirmation Card */}
      {aoePreview && aoePoint && (
        <div className="pointer-events-none absolute inset-x-3 bottom-14 z-20 flex justify-center">
          <div className="pointer-events-auto surface-panel w-full max-w-md rounded-xl border-[#d49a3a]/60 p-3 text-[#dfe5ea]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-tactical flex items-center gap-1.5 text-[10px] font-bold uppercase text-[#f0ba59]">
                  <Trees className="h-3.5 w-3.5 text-[#8ab865]" />
                  <span>AOE 230m Area Sweep · Danger {aoePreview.dangerLabel}</span>
                </div>
                <div className="mt-0.5 text-sm font-bold text-[#eef3f7]">
                  {aoePreview.label}
                </div>
                <p className="mt-0.5 text-[11px] text-[#9aa8b5]">
                  Expected: {aoePreview.expectedSummary}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close AOE target"
                onClick={() => setAoeSelection(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1c242c] text-[#9aa8b5] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2.5 flex gap-2">
              <button
                id="confirm-aoe-sweep-btn"
                type="button"
                disabled={aoePreview.alreadySwept}
                onClick={handleConfirmAoeSweep}
                className="flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#6f8c4a] px-3 text-xs font-bold uppercase tracking-wider text-[#0c1109] transition hover:bg-[#7fa156] disabled:bg-[#2a3326] disabled:text-[#7c8c75]"
              >
                <Radar className="h-4 w-4" />
                {aoePreview.alreadySwept ? 'Area Already Swept' : 'Sweep Area Now'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sweep Result Toast */}
      {sweepToast && (
        <div className="font-tactical absolute right-3 bottom-14 z-20 max-w-xs rounded-lg border border-[#6f8c4a]/70 bg-[#142013]/95 px-3 py-2 text-[11px] font-semibold text-[#c1eb94] shadow-lg">
          {sweepToast}
        </div>
      )}

      {/* Bottom-Left Compact Legend & Required OpenStreetMap Attribution */}
      <div className="pointer-events-none absolute bottom-2 left-2.5 z-10 flex flex-col gap-1">
        {aoeMode && !aoePoint && (
          <div className="font-tactical rounded border border-[#d49a3a]/60 bg-[#241c10]/90 px-2 py-1 text-[10px] font-bold text-[#f3c66c]">
            Tap any cluster of small houses, open field, or woodland grove to run a 230m AOE sweep
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1.5 rounded bg-[#0d1013]/85 px-2 py-1 text-[10px] text-[#98a6b3] backdrop-blur-xs">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#d9534f]" /> MED
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#7da852]" /> FOOD
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#d49a3a]" /> MATS
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#e06d38]" /> ARMS
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-[#355939]" /> WOODS/FIELDS
          </span>
        </div>
        <div className="font-tactical flex items-center gap-1.5 rounded bg-[#0d1013]/85 px-2 py-0.5 text-[10px] text-[#778592]">
          <Radio className="h-3 w-3 text-[#6f8c4a]" />
          <span>© OpenStreetMap contributors · 100% Offline Cached</span>
        </div>
      </div>
    </div>
  )
}
