import type { PoiCategory, TerrainPatch } from '../types/game'

let cachedTopoPattern: CanvasPattern | null = null

/**
 * Generates a subtle 128x128 tactile topographic / dark tactical slate texture
 * so the Overworld background has atmospheric depth instead of a flat sterile fill.
 */
export function getMapBackdropPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (cachedTopoPattern) return cachedTopoPattern
  const tile = document.createElement('canvas')
  tile.width = 128
  tile.height = 128
  const tctx = tile.getContext('2d')
  if (!tctx) return null

  tctx.fillStyle = '#0e1317'
  tctx.fillRect(0, 0, 128, 128)

  // Subtle contour arcs
  tctx.strokeStyle = 'rgba(138, 166, 152, 0.045)'
  tctx.lineWidth = 1
  tctx.beginPath()
  tctx.arc(36, 40, 48, 0, Math.PI * 2)
  tctx.stroke()
  tctx.beginPath()
  tctx.arc(104, 102, 58, 0, Math.PI * 2)
  tctx.stroke()

  // Fine tactical terrain speckles
  for (let i = 0; i < 65; i++) {
    const x = (i * 53) % 128
    const y = (i * 89) % 128
    tctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.12)'
    tctx.fillRect(x, y, 2, 2)
  }

  cachedTopoPattern = ctx.createPattern(tile, 'repeat')
  return cachedTopoPattern
}

/**
 * Renders woodland groves (with clustered conifer tree canopies), open fields (with subtle furrow lines),
 * and neighborhood parks onto the Overworld canvas.
 */
export function drawTerrainPatch(
  ctx: CanvasRenderingContext2D,
  patch: TerrainPatch,
  sx: number,
  sy: number,
  zoom: number,
): void {
  const rx = patch.radiusX * zoom
  const ry = patch.radiusY * zoom
  if (rx < 6 && ry < 6) return

  ctx.save()
  ctx.translate(sx, sy)
  ctx.rotate(patch.rotation)

  if (patch.kind === 'woodland') {
    // Forest floor patch
    ctx.fillStyle = 'rgba(34, 58, 38, 0.42)'
    ctx.strokeStyle = 'rgba(74, 114, 72, 0.28)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    // Clustered top-down pine canopy rosettes
    const treeCount = Math.min(18, Math.max(5, Math.floor((rx + ry) / 14)))
    for (let i = 0; i < treeCount; i++) {
      const a = i * 2.39996 // golden angle spiral
      const radFrac = Math.sqrt((i + 0.5) / treeCount) * 0.82
      const tx = Math.cos(a) * rx * radFrac
      const ty = Math.sin(a) * ry * radFrac
      const tr = Math.max(2.6, Math.min(9.5, 16 * zoom * (0.75 + (i % 3) * 0.18)))

      // Tree shadow
      ctx.fillStyle = 'rgba(7, 14, 10, 0.45)'
      ctx.beginPath()
      ctx.arc(tx + 1.5, ty + 1.8, tr, 0, Math.PI * 2)
      ctx.fill()

      // Pine canopy
      ctx.fillStyle = i % 2 === 0 ? '#2b4a2f' : '#355939'
      ctx.beginPath()
      ctx.arc(tx, ty, tr, 0, Math.PI * 2)
      ctx.fill()

      // Canopy highlight dot
      ctx.fillStyle = 'rgba(130, 178, 116, 0.38)'
      ctx.beginPath()
      ctx.arc(tx - tr * 0.25, ty - tr * 0.25, tr * 0.42, 0, Math.PI * 2)
      ctx.fill()
    }
  } else if (patch.kind === 'field') {
    // Open meadow / farmland patch with subtle crop furrow stripes
    ctx.fillStyle = 'rgba(66, 68, 40, 0.34)'
    ctx.strokeStyle = 'rgba(128, 130, 78, 0.22)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    if (rx > 18) {
      ctx.save()
      ctx.clip()
      ctx.strokeStyle = 'rgba(148, 148, 86, 0.14)'
      ctx.lineWidth = 1
      const gap = Math.max(4, 14 * zoom)
      ctx.beginPath()
      for (let y = -ry; y <= ry; y += gap) {
        ctx.moveTo(-rx, y)
        ctx.lineTo(rx, y)
      }
      ctx.stroke()
      ctx.restore()
    }
  } else {
    // Greenbelt park with scattered trees
    ctx.fillStyle = 'rgba(42, 68, 48, 0.32)'
    ctx.strokeStyle = 'rgba(92, 136, 94, 0.22)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()

    for (let i = 0; i < 5; i++) {
      const a = i * 1.9
      const tx = Math.cos(a) * rx * 0.48
      const ty = Math.sin(a) * ry * 0.48
      const tr = Math.max(2.5, Math.min(7, 13 * zoom))
      ctx.fillStyle = '#365c3b'
      ctx.beginPath()
      ctx.arc(tx, ty, tr, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  ctx.restore()
}

/**
 * Draws a crisp vector icon inside each POI marker badge so the map reads like a
 * polished tactical Map of the Dead cartography sheet rather than plain colored dots.
 */
export function drawPoiGlyph(
  ctx: CanvasRenderingContext2D,
  category: PoiCategory,
  sx: number,
  sy: number,
  r: number,
): void {
  if (r < 5.5) return
  ctx.save()
  ctx.strokeStyle = '#0c1014'
  ctx.fillStyle = '#0c1014'
  ctx.lineWidth = Math.max(1.2, r * 0.22)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  const s = r * 0.48
  switch (category) {
    case 'MEDICAL': {
      ctx.beginPath()
      ctx.moveTo(sx - s, sy)
      ctx.lineTo(sx + s, sy)
      ctx.moveTo(sx, sy - s)
      ctx.lineTo(sx, sy + s)
      ctx.stroke()
      break
    }
    case 'FOOD': {
      // Crate / ration diamond
      ctx.beginPath()
      ctx.rect(sx - s * 0.75, sy - s * 0.75, s * 1.5, s * 1.5)
      ctx.stroke()
      break
    }
    case 'HARDWARE': {
      // Diagonal wrench / hammer bar
      ctx.beginPath()
      ctx.moveTo(sx - s * 0.75, sy + s * 0.75)
      ctx.lineTo(sx + s * 0.75, sy - s * 0.75)
      ctx.moveTo(sx + s * 0.1, sy - s * 0.85)
      ctx.lineTo(sx + s * 0.85, sy - s * 0.1)
      ctx.stroke()
      break
    }
    case 'ARMORY': {
      // Tactical crosshair star
      ctx.beginPath()
      ctx.arc(sx, sy, s * 0.65, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(sx, sy, s * 0.22, 0, Math.PI * 2)
      ctx.fill()
      break
    }
    case 'FUEL': {
      // Drop / flame
      ctx.beginPath()
      ctx.moveTo(sx, sy - s * 0.95)
      ctx.quadraticCurveTo(sx + s * 0.85, sy + s * 0.2, sx, sy + s * 0.85)
      ctx.quadraticCurveTo(sx - s * 0.85, sy + s * 0.2, sx, sy - s * 0.95)
      ctx.fill()
      break
    }
    case 'RESIDENTIAL': {
      // House roof chevron
      ctx.beginPath()
      ctx.moveTo(sx - s * 0.85, sy + s * 0.2)
      ctx.lineTo(sx, sy - s * 0.75)
      ctx.lineTo(sx + s * 0.85, sy + s * 0.2)
      ctx.stroke()
      break
    }
    default: {
      ctx.beginPath()
      ctx.arc(sx, sy, s * 0.38, 0, Math.PI * 2)
      ctx.fill()
      break
    }
  }
  ctx.restore()
}
