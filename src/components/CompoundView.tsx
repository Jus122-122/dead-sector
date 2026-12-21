import {
  Crosshair,
  Hammer,
  Minus,
  MousePointerClick,
  Plus,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BUILDABLE_STRUCTURES,
  COMPOUND_SIZE,
  RESOURCE_META,
  STRUCTURE_SPECS,
} from '../data/constants'
import {
  drawSurvivorSprite,
  drawZombieSprite,
  getGroundSprite,
  getStructureSprite,
} from '../lib/compoundSprites'
import { evaluatePrivateShelterRoom } from '../lib/relationships'
import { getDayPhase } from '../lib/simulation'
import { useGameStore } from '../store/useGameStore'
import type { ResourceKey, StructureType } from '../types/game'

type ToolMode = 'inspect' | 'demolish' | StructureType

const GROUND_COLORS: Record<string, string> = {
  grass: '#1e281d',
  dirt: '#25211a',
  concrete: '#282e34',
  wood_floor: '#322921',
  asphalt: '#1b1f24',
}

export function CompoundView() {
  const compoundGrid = useGameStore((s) => s.compoundGrid)
  const pawns = useGameStore((s) => s.pawns)
  const zombies = useGameStore((s) => s.zombies)
  const tracers = useGameStore((s) => s.tracers)
  const resources = useGameStore((s) => s.resources)
  const minuteOfDay = useGameStore((s) => s.minuteOfDay)
  const horde = useGameStore((s) => s.horde)
  const placeBlueprint = useGameStore((s) => s.placeBlueprint)
  const demolishTile = useGameStore((s) => s.demolishTile)
  const triggerHordeNow = useGameStore((s) => s.triggerHordeNow)

  const [tool, setTool] = useState<ToolMode>('inspect')
  const [selectedTile, setSelectedTile] = useState<{ x: number; y: number } | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [size, setSize] = useState({ w: 800, h: 520 })

  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const camRef = useRef({ x: COMPOUND_SIZE / 2, y: COMPOUND_SIZE / 2, tilePx: 26 })
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map())
  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    camStartX: COMPOUND_SIZE / 2,
    camStartY: COMPOUND_SIZE / 2,
    pinchDist: 0,
    pinchTilePx: 26,
  })

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(200, Math.floor(entry.contentRect.width))
        const h = Math.max(200, Math.floor(entry.contentRect.height))
        setSize({ w, h })
        // Auto-fit grid comfortably on first measure
        const fitTile = Math.max(16, Math.min(34, Math.floor(Math.min(w, h) / 22)))
        camRef.current.tilePx = fitTile
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2000)
  }, [])

  // Render loop for 24x24 RimWorld-lite Compound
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

      const cam = camRef.current
      const ts = cam.tilePx
      const originX = w / 2 - cam.x * ts
      const originY = h / 2 - cam.y * ts
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.005)

      ctx.save()
      ctx.scale(dpr, dpr)
      ctx.fillStyle = '#0b0e11'
      ctx.fillRect(0, 0, w, h)

      // 1. Tiles & Structures
      const totalStock =
        resources.food + resources.water + resources.scrap + resources.wood + resources.ammo
      let stockCrateIdx = 0

      for (const tile of compoundGrid) {
        const px = originX + tile.x * ts
        const py = originY + tile.y * ts
        if (px + ts < 0 || px > w || py + ts < 0 || py > h) continue

        // Ground sprite tile (textured turf, wood planks, concrete slabs, asphalt)
        const gSprite = getGroundSprite(tile.ground, tile.x, tile.y)
        if (gSprite) {
          ctx.drawImage(gSprite, px, py, ts, ts)
        } else {
          ctx.fillStyle = GROUND_COLORS[tile.ground] || '#1e281d'
          ctx.fillRect(px, py, ts, ts)
        }

        // Subtle grid border
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)'
        ctx.lineWidth = 0.5
        ctx.strokeRect(px, py, ts, ts)

        // Built structures with RimWorld southeast directional drop shadow
        if (tile.structure !== 'none') {
          if (
            tile.structure === 'reinforced_wall' ||
            tile.structure === 'watchtower' ||
            tile.structure === 'wood_barricade' ||
            tile.structure === 'steel_door' ||
            tile.structure === 'double_bed' ||
            tile.structure === 'workbench'
          ) {
            ctx.fillStyle = 'rgba(0, 0, 0, 0.36)'
            ctx.fillRect(px + ts * 0.14, py + ts * 0.16, ts, ts)
          }
          const pad = Math.max(1.5, ts * 0.08)
          const stSprite = getStructureSprite(tile.structure)
          if (stSprite) {
            ctx.drawImage(stSprite, px, py, ts, ts)
            if (tile.structure === 'watchtower') {
              ctx.strokeStyle = 'rgba(212, 154, 58, 0.16)'
              ctx.lineWidth = 1
              ctx.beginPath()
              ctx.arc(px + ts / 2, py + ts / 2, ts * 6, 0, Math.PI * 2)
              ctx.stroke()
            }
          } else {
            switch (tile.structure) {
              case 'planter': {
                ctx.fillStyle = '#5c4028'
                ctx.fillRect(px + pad, py + pad, ts - pad * 2, ts - pad * 2)
                ctx.fillStyle = '#2d2015'
                ctx.fillRect(px + pad * 1.8, py + pad * 1.8, ts - pad * 3.6, ts - pad * 3.6)
                const g = (tile.growth ?? 0) / 100
                ctx.fillStyle = g >= 0.85 ? '#96cc5c' : '#58823c'
                const r = Math.max(2, ts * (0.11 + g * 0.16))
                for (const [ox, oy] of [
                  [0.34, 0.36],
                  [0.66, 0.36],
                  [0.34, 0.66],
                  [0.66, 0.66],
                ]) {
                  ctx.beginPath()
                  ctx.arc(px + ts * ox, py + ts * oy, r, 0, Math.PI * 2)
                  ctx.fill()
                }
                break
              }
              case 'rain_collector': {
                ctx.fillStyle = 'rgba(0,0,0,0.35)'
                ctx.beginPath()
                ctx.arc(px + ts / 2 + 1, py + ts / 2 + 2, ts * 0.39, 0, Math.PI * 2)
                ctx.fill()
                ctx.fillStyle = '#384b5c'
                ctx.strokeStyle = '#1b2630'
                ctx.lineWidth = 1.5
                ctx.beginPath()
                ctx.arc(px + ts / 2, py + ts / 2, ts * 0.38, 0, Math.PI * 2)
                ctx.fill()
                ctx.stroke()
                const fillFrac = Math.max(0.22, (tile.growth ?? 20) / 100)
                ctx.fillStyle = '#4da4d4'
                ctx.beginPath()
                ctx.arc(px + ts / 2, py + ts / 2, ts * 0.29 * fillFrac, 0, Math.PI * 2)
                ctx.fill()
                ctx.fillStyle = 'rgba(255,255,255,0.28)'
                ctx.beginPath()
                ctx.arc(px + ts * 0.44, py + ts * 0.44, ts * 0.08, 0, Math.PI * 2)
                ctx.fill()
                break
              }
              case 'campfire': {
                // Stone hearth ring
                ctx.fillStyle = '#474c52'
                ctx.beginPath()
                ctx.arc(px + ts / 2, py + ts / 2, ts * 0.38, 0, Math.PI * 2)
                ctx.fill()
                ctx.fillStyle = '#241e1a'
                ctx.beginPath()
                ctx.arc(px + ts / 2, py + ts / 2, ts * 0.28, 0, Math.PI * 2)
                ctx.fill()
                ctx.fillStyle = pulse > 0.5 ? '#eb7f2d' : '#f5b841'
                ctx.beginPath()
                ctx.arc(px + ts / 2, py + ts / 2, ts * (0.17 + pulse * 0.06), 0, Math.PI * 2)
                ctx.fill()
                ctx.fillStyle = '#fff0a6'
                ctx.beginPath()
                ctx.arc(px + ts / 2, py + ts / 2, ts * 0.08, 0, Math.PI * 2)
                ctx.fill()
                break
              }
              case 'stockpile': {
                ctx.fillStyle = 'rgba(212, 154, 58, 0.12)'
                ctx.fillRect(px + 1, py + 1, ts - 2, ts - 2)
                ctx.strokeStyle = 'rgba(212, 154, 58, 0.48)'
                ctx.setLineDash([3, 3])
                ctx.strokeRect(px + 1.5, py + 1.5, ts - 3, ts - 3)
                ctx.setLineDash([])
                if (stockCrateIdx * 10 < totalStock) {
                  // Pallet & detailed supply crates
                  ctx.fillStyle = '#5c4428'
                  ctx.fillRect(px + ts * 0.14, py + ts * 0.16, ts * 0.72, ts * 0.68)
                  ctx.fillStyle = stockCrateIdx % 3 === 0 ? '#7d5b34' : stockCrateIdx % 3 === 1 ? '#4a6140' : '#3c617a'
                  ctx.fillRect(px + ts * 0.2, py + ts * 0.22, ts * 0.44, ts * 0.42)
                  ctx.strokeStyle = '#1e1915'
                  ctx.lineWidth = 1
                  ctx.strokeRect(px + ts * 0.2, py + ts * 0.22, ts * 0.44, ts * 0.42)
                  ctx.fillStyle = '#a3895e'
                  ctx.fillRect(px + ts * 0.56, py + ts * 0.48, ts * 0.24, ts * 0.26)
                }
                stockCrateIdx++
                break
              }
            }
          }

          // Damaged structure HP bar
          if (tile.maxHp > 0 && tile.hp < tile.maxHp) {
            const frac = Math.max(0, tile.hp / tile.maxHp)
            ctx.fillStyle = 'rgba(0,0,0,0.75)'
            ctx.fillRect(px + 2, py + ts - 5, ts - 4, 3)
            ctx.fillStyle = frac > 0.5 ? '#d49a3a' : '#d93838'
            ctx.fillRect(px + 2, py + ts - 5, (ts - 4) * frac, 3)
          }
        }

        // Blueprints under construction
        if (tile.blueprint) {
          ctx.fillStyle = 'rgba(212, 154, 58, 0.2)'
          ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4)
          ctx.strokeStyle = '#e8b34f'
          ctx.setLineDash([4, 3])
          ctx.lineWidth = 1.4
          ctx.strokeRect(px + 2, py + 2, ts - 4, ts - 4)
          ctx.setLineDash([])
          const pct = Math.min(1, (tile.buildProgress || 0) / 100)
          ctx.fillStyle = '#e8b34f'
          ctx.fillRect(px + 3, py + ts - 5, (ts - 6) * pct, 2.5)
        }

        // Command & Conquer corner selection brackets
        if (selectedTile && selectedTile.x === tile.x && selectedTile.y === tile.y) {
          const b = Math.max(5, ts * 0.24)
          ctx.strokeStyle = '#f5cb75'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(px + 1, py + b)
          ctx.lineTo(px + 1, py + 1)
          ctx.lineTo(px + b, py + 1)
          ctx.moveTo(px + ts - b, py + 1)
          ctx.lineTo(px + ts - 1, py + 1)
          ctx.lineTo(px + ts - 1, py + b)
          ctx.moveTo(px + 1, py + ts - b)
          ctx.lineTo(px + 1, py + ts - 1)
          ctx.lineTo(px + b, py + ts - 1)
          ctx.moveTo(px + ts - b, py + ts - 1)
          ctx.lineTo(px + ts - 1, py + ts - 1)
          ctx.lineTo(px + ts - 1, py + ts - b)
          ctx.stroke()
        }
      }

      // 2. Animated Top-Down Infected Sprites
      for (const z of zombies) {
        if (z.hp <= 0) continue
        const zx = originX + z.x * ts
        const zy = originY + z.y * ts
        drawZombieSprite(ctx, z, zx, zy, ts, now)
      }

      // 3. Animated Top-Down Survivor Pawns (RimWorld style)
      for (const p of pawns) {
        if (p.status === 'on_raid') continue
        const px = originX + p.x * ts
        const py = originY + p.y * ts
        drawSurvivorSprite(ctx, p, px, py, ts, now)
      }

      // 4. Combat Tracers + Muzzle Flash & Impact Spark
      for (const tr of tracers) {
        const x1 = originX + tr.x1 * ts
        const y1 = originY + tr.y1 * ts
        const x2 = originX + tr.x2 * ts
        const y2 = originY + tr.y2 * ts
        ctx.strokeStyle = tr.color
        ctx.lineWidth = 2.2
        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.lineTo(x2, y2)
        ctx.stroke()
        // Muzzle flash star
        ctx.fillStyle = '#fff5b8'
        ctx.beginPath()
        ctx.arc(x1, y1, Math.max(2.5, ts * 0.14), 0, Math.PI * 2)
        ctx.fill()
        // Impact spark
        ctx.fillStyle = '#ff8a4c'
        ctx.beginPath()
        ctx.arc(x2, y2, Math.max(2, ts * 0.1), 0, Math.PI * 2)
        ctx.fill()
      }

      // 5. Day/Night atmospheric lighting + RimWorld camp lanterns & C&C watchtower floodlights
      const phase = getDayPhase(minuteOfDay)
      if (phase === 'NIGHT' || phase === 'DUSK' || phase === 'DAWN') {
        const tint =
          phase === 'NIGHT'
            ? 'rgba(6, 11, 22, 0.46)'
            : phase === 'DUSK'
              ? 'rgba(30, 17, 11, 0.25)'
              : 'rgba(32, 22, 13, 0.16)'
        ctx.fillStyle = tint
        ctx.fillRect(0, 0, w, h)

        for (const tile of compoundGrid) {
          if (tile.structure === 'campfire') {
            const lx = originX + (tile.x + 0.5) * ts
            const ly = originY + (tile.y + 0.5) * ts
            const lr = ts * (4.4 + pulse * 0.4)
            const grad = ctx.createRadialGradient(lx, ly, 2, lx, ly, lr)
            grad.addColorStop(0, 'rgba(255, 178, 72, 0.34)')
            grad.addColorStop(0.55, 'rgba(235, 132, 42, 0.12)')
            grad.addColorStop(1, 'rgba(235, 132, 42, 0)')
            ctx.fillStyle = grad
            ctx.beginPath()
            ctx.arc(lx, ly, lr, 0, Math.PI * 2)
            ctx.fill()
          } else if (tile.structure === 'watchtower' && tile.hp > 0) {
            // Sweeping C&C watchtower searchlight cone
            const lx = originX + (tile.x + 0.5) * ts
            const ly = originY + (tile.y + 0.5) * ts
            const sweepAngle = now * 0.0007 + tile.x * 1.1 + tile.y * 0.7
            const beamLen = ts * 6.2
            const coneGrad = ctx.createRadialGradient(lx, ly, 4, lx, ly, beamLen)
            coneGrad.addColorStop(0, 'rgba(255, 244, 198, 0.28)')
            coneGrad.addColorStop(1, 'rgba(255, 244, 198, 0)')
            ctx.fillStyle = coneGrad
            ctx.beginPath()
            ctx.moveTo(lx, ly)
            ctx.arc(lx, ly, beamLen, sweepAngle - 0.28, sweepAngle + 0.28)
            ctx.closePath()
            ctx.fill()
          } else if (tile.structure === 'workbench' && tile.hp > 0) {
            const lx = originX + (tile.x + 0.5) * ts
            const ly = originY + (tile.y + 0.5) * ts
            const lr = ts * 2.5
            const grad = ctx.createRadialGradient(lx, ly, 1, lx, ly, lr)
            grad.addColorStop(0, 'rgba(255, 218, 128, 0.22)')
            grad.addColorStop(1, 'rgba(255, 218, 128, 0)')
            ctx.fillStyle = grad
            ctx.beginPath()
            ctx.arc(lx, ly, lr, 0, Math.PI * 2)
            ctx.fill()
          }
        }
      }

      ctx.restore()
      raf = requestAnimationFrame(render)
    }

    raf = requestAnimationFrame(render)
    return () => cancelAnimationFrame(raf)
  }, [compoundGrid, pawns, zombies, tracers, resources, minuteOfDay, selectedTile, size])

  const handleTileTap = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      const sx = clientX - rect.left
      const sy = clientY - rect.top
      const cam = camRef.current
      const tx = Math.floor((sx - rect.width / 2) / cam.tilePx + cam.x)
      const ty = Math.floor((sy - rect.height / 2) / cam.tilePx + cam.y)
      if (tx < 0 || ty < 0 || tx >= COMPOUND_SIZE || ty >= COMPOUND_SIZE) return

      setSelectedTile({ x: tx, y: ty })
      if (tool === 'inspect') return
      if (tool === 'demolish') {
        demolishTile(tx, ty)
        showToast('Cleared tile (partial mats refunded)')
        return
      }
      const res = placeBlueprint(tx, ty, tool)
      if (!res.ok) {
        showToast(res.error || 'Cannot build here')
      } else {
        showToast(`Placed ${STRUCTURE_SPECS[tool].label} blueprint`)
      }
    },
    [tool, demolishTile, placeBlueprint, showToast],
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
        camStartX: camRef.current.x,
        camStartY: camRef.current.y,
        pinchDist: 0,
        pinchTilePx: camRef.current.tilePx,
      }
    } else if (pts.length === 2) {
      dragRef.current.pinchDist = Math.max(
        10,
        Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
      )
      dragRef.current.pinchTilePx = camRef.current.tilePx
      dragRef.current.moved = true
    }
  }

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const pts = Array.from(pointersRef.current.values())
    if (pts.length === 2 && dragRef.current.pinchDist > 0) {
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
      camRef.current.tilePx = Math.max(
        12,
        Math.min(48, dragRef.current.pinchTilePx * (dist / dragRef.current.pinchDist)),
      )
      dragRef.current.moved = true
      return
    }
    if (pts.length === 1 && dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX
      const dy = e.clientY - dragRef.current.startY
      if (Math.hypot(dx, dy) > 8) dragRef.current.moved = true
      camRef.current.x = dragRef.current.camStartX - dx / camRef.current.tilePx
      camRef.current.y = dragRef.current.camStartY - dy / camRef.current.tilePx
    }
  }

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasTap =
      pointersRef.current.size === 1 && dragRef.current.active && !dragRef.current.moved
    pointersRef.current.delete(e.pointerId)
    if (pointersRef.current.size === 0) dragRef.current.active = false
    if (wasTap) handleTileTap(e.clientX, e.clientY)
  }

  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const factor = e.deltaY < 0 ? 1.12 : 0.88
    camRef.current.tilePx = Math.max(12, Math.min(48, camRef.current.tilePx * factor))
  }

  const inspectedTile = selectedTile
    ? compoundGrid[selectedTile.y * COMPOUND_SIZE + selectedTile.x]
    : null

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#0b0e11]">
      {/* Canvas viewport */}
      <div ref={containerRef} className="relative flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          className="tactical-canvas h-full w-full cursor-crosshair"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
        />

        {/* Top-left Compound Status & Horde Trigger */}
        <div className="pointer-events-none absolute top-2.5 left-2.5 right-14 z-10 flex flex-wrap items-center gap-2">
          <div className="pointer-events-auto surface-panel max-w-full rounded-lg px-3 py-1.5">
            <div className="font-tactical flex items-center gap-2 text-[11px] font-bold text-[#e6edf3]">
              <span>24×24 COMPOUND</span>
              <span className="text-[#6f8c4a]">
                {pawns.filter((p) => p.status !== 'on_raid' && p.hp > 0).length} ON SITE
              </span>
              {zombies.length > 0 && (
                <span className="text-[#ff6e6e]">{zombies.length} HOSTILES</span>
              )}
            </div>
            <div className="text-[10px] text-[#8c9aa6]">
              {tool === 'inspect'
                ? 'Tap tiles to inspect · Select a structure below to build'
                : tool === 'demolish'
                  ? 'Clear Mode: Tap any built tile or blueprint to dismantle'
                  : `Build Mode: Tap open tile to place ${STRUCTURE_SPECS[tool].label}`}
            </div>
          </div>

          {tool !== 'inspect' && (
            <button
              type="button"
              onClick={() => setTool('inspect')}
              className="pointer-events-auto flex min-h-9 items-center gap-1 rounded-lg border border-[#d49a3a]/70 bg-[#261f12]/95 px-2.5 py-1 text-[11px] font-bold text-[#f3c66c] hover:bg-[#332917]"
            >
              <X className="h-3.5 w-3.5" />
              Done
            </button>
          )}

          {!horde.active && !horde.incoming && (
            <button
              id="trigger-horde-btn"
              type="button"
              onClick={triggerHordeNow}
              className="pointer-events-auto flex min-h-9 items-center gap-1.5 rounded-lg border border-[#b83232]/60 bg-[#241111]/90 px-2.5 py-1 text-[11px] font-semibold text-[#f39c9c] hover:bg-[#331717]"
              title="Sound perimeter siren to draw an immediate horde wave"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Test Horde
            </button>
          )}
        </div>

        {/* Zoom Controls */}
        <div className="absolute top-2.5 right-2.5 z-10 flex flex-col gap-1.5">
          <button
            type="button"
            aria-label="Zoom in compound"
            onClick={() => (camRef.current.tilePx = Math.min(48, camRef.current.tilePx + 4))}
            className="surface-panel flex h-9 w-9 items-center justify-center rounded-lg text-[#dfe5ea]"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Zoom out compound"
            onClick={() => (camRef.current.tilePx = Math.max(12, camRef.current.tilePx - 4))}
            className="surface-panel flex h-9 w-9 items-center justify-center rounded-lg text-[#dfe5ea]"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Center compound"
            onClick={() => {
              camRef.current.x = COMPOUND_SIZE / 2
              camRef.current.y = COMPOUND_SIZE / 2
            }}
            className="surface-panel flex h-9 w-9 items-center justify-center rounded-lg text-[#d49a3a]"
          >
            <Crosshair className="h-4 w-4" />
          </button>
        </div>

        {/* Non-colliding Bottom Overlay Row (Tile Inspector + Toast) */}
        {(inspectedTile || toast) && (
          <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 z-10 flex flex-wrap items-end justify-between gap-2">
            {inspectedTile ? (
              <div className="pointer-events-auto surface-panel max-w-xs rounded-lg px-3 py-2 text-xs">
                <div className="font-tactical flex items-center justify-between gap-2 text-[11px] font-bold text-[#eef3f7]">
                  <span className="truncate">
                    ({inspectedTile.x},{inspectedTile.y}) ·{' '}
                    {inspectedTile.blueprint
                      ? `BLUEPRINT: ${STRUCTURE_SPECS[inspectedTile.blueprint].label}`
                      : inspectedTile.structure !== 'none'
                        ? STRUCTURE_SPECS[inspectedTile.structure].label
                        : inspectedTile.ground.replace('_', ' ').toUpperCase()}
                  </span>
                  <button
                    type="button"
                    aria-label="Close tile inspector"
                    onClick={() => setSelectedTile(null)}
                    className="rounded p-0.5 text-[#8c9aa6] hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                {inspectedTile.maxHp > 0 && (
                  <div className="font-tactical mt-0.5 text-[10px] text-[#9aa8b5]">
                    HP {Math.round(inspectedTile.hp)}/{inspectedTile.maxHp}
                    {inspectedTile.growth !== undefined
                      ? ` · Yield ${Math.round(inspectedTile.growth)}%`
                      : ''}
                  </div>
                )}
                {inspectedTile.structure === 'double_bed' && (() => {
                  const room = evaluatePrivateShelterRoom(
                    compoundGrid,
                    inspectedTile.x,
                    inspectedTile.y,
                  )
                  const priv = room.enclosed && room.otherBedsInRoom === 0
                  return (
                    <div
                      className={`font-tactical mt-1 text-[10px] font-semibold ${
                        priv ? 'text-[#9bd173]' : 'text-[#e6a44e]'
                      }`}
                    >
                      {priv
                        ? "Private Enclosed Suite · Full Lover's Embrace (+20)"
                        : 'Shared/Open Space · Enclose with walls for full buff'}
                    </div>
                  )
                })()}
              </div>
            ) : (
              <div />
            )}

            {toast && (
              <div className="font-tactical rounded-lg border border-[#d49a3a]/60 bg-[#1f1a10]/95 px-3 py-1.5 text-[11px] font-semibold text-[#f3c66c] shadow-lg">
                {toast}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Horizontal Build Menu */}
      <div className="relative z-20 shrink-0 border-t border-[#242e38] bg-[#12171d] px-2 py-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setTool('inspect')}
            className={`flex min-h-12 shrink-0 flex-col items-center justify-center rounded-lg border px-3 py-1 text-[10px] font-bold ${
              tool === 'inspect'
                ? 'border-[#d49a3a] bg-[#2a2114] text-[#f3c66c]'
                : 'border-[#25303b] bg-[#171d24] text-[#9aa8b5]'
            }`}
          >
            <MousePointerClick className="mb-0.5 h-3.5 w-3.5" />
            INSPECT
          </button>

          <button
            type="button"
            onClick={() => setTool('demolish')}
            className={`flex min-h-12 shrink-0 flex-col items-center justify-center rounded-lg border px-3 py-1 text-[10px] font-bold ${
              tool === 'demolish'
                ? 'border-[#d93838] bg-[#2c1313] text-[#ff9191]'
                : 'border-[#25303b] bg-[#171d24] text-[#9aa8b5]'
            }`}
          >
            <Trash2 className="mb-0.5 h-3.5 w-3.5" />
            CLEAR
          </button>

          <div className="mx-0.5 h-8 w-px shrink-0 bg-[#25303b]" />

          {BUILDABLE_STRUCTURES.map((st) => {
            const spec = STRUCTURE_SPECS[st]
            const costs = Object.entries(spec.cost) as Array<[ResourceKey, number]>
            const affordable = costs.every(([k, v]) => resources[k] >= v)
            const active = tool === st
            return (
              <button
                key={st}
                type="button"
                onClick={() => setTool(st)}
                className={`flex min-h-12 shrink-0 flex-col justify-center rounded-lg border px-2.5 py-1 text-left transition ${
                  active
                    ? 'border-[#d49a3a] bg-[#2b2213]'
                    : affordable
                      ? 'border-[#26313c] bg-[#161c23] hover:border-[#3c4b5b]'
                      : 'border-[#222931] bg-[#11151a] opacity-55'
                }`}
              >
                <div className="flex items-center gap-1 text-[11px] font-bold text-[#e6edf3]">
                  <Hammer className="h-3 w-3 text-[#d49a3a]" />
                  <span>{spec.short}</span>
                </div>
                <div className="font-tactical mt-0.5 text-[9px] text-[#8c9aa6]">
                  {costs.length === 0
                    ? 'FREE'
                    : costs
                        .map(([k, v]) => `${v}${RESOURCE_META[k].short.slice(0, 3)}`)
                        .join(' ')}
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
