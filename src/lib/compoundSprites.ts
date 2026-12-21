import type { GroundType, Pawn, StructureType, ZombieEntity } from '../types/game'

const TILE_RES = 64

type SpriteMap = Partial<Record<string, HTMLCanvasElement>>
let cachedGroundSprites: SpriteMap | null = null
let cachedStructureSprites: SpriteMap | null = null

function makeCanvas(w = TILE_RES, h = TILE_RES): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  return [c, ctx]
}

function createGroundAtlas(): SpriteMap {
  const map: SpriteMap = {}

  // RimWorld-grade textured grass (4 subtle natural variations with wildflowers & soil)
  for (let v = 0; v < 4; v++) {
    const [c, ctx] = makeCanvas()
    const baseColors = ['#243320', '#21301e', '#263522', '#202d1d']
    ctx.fillStyle = baseColors[v]
    ctx.fillRect(0, 0, 64, 64)

    // Soft organic mottling
    for (let m = 0; m < 6; m++) {
      const mx = ((m * 23 + v * 13) % 52) + 6
      const my = ((m * 31 + v * 19) % 52) + 6
      ctx.fillStyle = m % 2 === 0 ? 'rgba(62, 92, 50, 0.28)' : 'rgba(18, 28, 16, 0.25)'
      ctx.beginPath()
      ctx.ellipse(mx, my, 10, 7, (m + v) * 0.4, 0, Math.PI * 2)
      ctx.fill()
    }

    // Grass blade clusters
    for (let i = 0; i < 20; i++) {
      const x = ((i * 29 + v * 17) % 56) + 4
      const y = ((i * 43 + v * 11) % 56) + 4
      ctx.fillStyle = i % 3 === 0 ? '#3a5432' : i % 3 === 1 ? '#2e4428' : '#192416'
      ctx.fillRect(x, y, 2, 5)
      ctx.fillRect(x + 2, y + 2, 1.5, 4)
      ctx.fillRect(x - 1.5, y + 1, 1.5, 3)
    }

    // Subtle clover / dry pebble fleck
    if (v === 1 || v === 3) {
      ctx.fillStyle = v === 1 ? '#8f9e6b' : '#635c4d'
      ctx.fillRect(14 + v * 7, 22 + v * 5, 2.5, 2.5)
      ctx.fillRect(46 - v * 4, 42 - v * 3, 2, 2)
    }
    map[`grass_${v}`] = c
  }

  // Packed dirt yard
  {
    const [c, ctx] = makeCanvas()
    ctx.fillStyle = '#33291e'
    ctx.fillRect(0, 0, 64, 64)
    for (let i = 0; i < 28; i++) {
      const x = (i * 37) % 58
      const y = (i * 23) % 58
      ctx.fillStyle = i % 3 === 0 ? '#45382a' : i % 3 === 1 ? '#261e16' : '#574938'
      ctx.fillRect(x, y, 3, 2)
    }
    map.dirt = c
  }

  // Beveled C&C concrete bunker yard slabs with expansion joints & rivets
  {
    const [c, ctx] = makeCanvas()
    const grad = ctx.createLinearGradient(0, 0, 64, 64)
    grad.addColorStop(0, '#363f48')
    grad.addColorStop(1, '#293038')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 64, 64)
    // Inner top-left bevel highlight & bottom-right shadow
    ctx.strokeStyle = 'rgba(200, 220, 240, 0.1)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(2, 62)
    ctx.lineTo(2, 2)
    ctx.lineTo(62, 2)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(8, 11, 14, 0.55)'
    ctx.beginPath()
    ctx.moveTo(62, 2)
    ctx.lineTo(62, 62)
    ctx.lineTo(2, 62)
    ctx.stroke()
    // Subtle aggregate grit & hairline crack
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.14)'
      ctx.fillRect((i * 19 + 5) % 56, (i * 29 + 7) % 56, 2, 2)
    }
    ctx.strokeStyle = 'rgba(12, 15, 19, 0.4)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(42, 7)
    ctx.lineTo(48, 21)
    ctx.lineTo(44, 31)
    ctx.stroke()
    map.concrete = c
  }

  // RimWorld warm oak hardwood floor planks with grain & brass nails
  {
    const [c, ctx] = makeCanvas()
    ctx.fillStyle = '#473626'
    ctx.fillRect(0, 0, 64, 64)
    for (let row = 0; row < 4; row++) {
      const y = row * 16
      const plankGrad = ctx.createLinearGradient(0, y, 0, y + 15)
      plankGrad.addColorStop(0, row % 2 === 0 ? '#54402d' : '#4a3827')
      plankGrad.addColorStop(1, row % 2 === 0 ? '#443323' : '#3d2d1f')
      ctx.fillStyle = plankGrad
      ctx.fillRect(0, y, 64, 15)
      // Wood grain streak
      ctx.fillStyle = 'rgba(255, 220, 175, 0.05)'
      ctx.fillRect(4, y + 4, 56, 2)
      // Plank seam
      ctx.fillStyle = '#241a11'
      ctx.fillRect(0, y + 15, 64, 1)
      const seam = (row * 22 + 18) % 52 + 4
      ctx.fillRect(seam, y, 1.5, 16)
      // Tiny nail heads
      ctx.fillStyle = '#2b2016'
      ctx.fillRect(seam + 3, y + 3, 1.5, 1.5)
      ctx.fillRect(seam + 3, y + 11, 1.5, 1.5)
    }
    map.wood_floor = c
  }

  // Weathered asphalt driveway
  {
    const [c, ctx] = makeCanvas()
    ctx.fillStyle = '#1f242a'
    ctx.fillRect(0, 0, 64, 64)
    for (let i = 0; i < 32; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#2b313a' : '#14171c'
      ctx.fillRect((i * 19) % 60, (i * 31) % 60, 2, 2)
    }
    ctx.fillStyle = 'rgba(212, 166, 68, 0.14)'
    ctx.fillRect(0, 30, 64, 3)
    map.asphalt = c
  }

  return map
}

function createStructureAtlas(): SpriteMap {
  const map: SpriteMap = {}

  // Command & Conquer Reinforced Bunker Wall (chamfered steel armor plating + corner bolts)
  {
    const [c, ctx] = makeCanvas()
    ctx.fillStyle = '#1d242b'
    ctx.fillRect(0, 0, 64, 64)
    const wallGrad = ctx.createLinearGradient(0, 0, 0, 64)
    wallGrad.addColorStop(0, '#6a7d91')
    wallGrad.addColorStop(0.42, '#4d5d6d')
    wallGrad.addColorStop(1, '#313c47')
    ctx.fillStyle = wallGrad
    ctx.fillRect(2, 2, 60, 60)
    // Armored top cap bevel (2.5D RimWorld/C&C look)
    ctx.fillStyle = '#7e93a8'
    ctx.fillRect(4, 4, 56, 10)
    ctx.fillStyle = '#3c4957'
    ctx.fillRect(6, 16, 52, 26)
    ctx.fillStyle = '#28323c'
    ctx.fillRect(4, 46, 56, 14)
    // Diagonal armor rib
    ctx.strokeStyle = 'rgba(180, 205, 228, 0.2)'
    ctx.lineWidth = 2
    ctx.strokeRect(7, 17, 50, 24)
    ctx.strokeStyle = '#161d24'
    ctx.lineWidth = 3
    ctx.strokeRect(2, 2, 60, 60)
    // Steel corner rivets
    for (const [bx, by] of [
      [10, 10],
      [54, 10],
      [10, 54],
      [54, 54],
    ]) {
      ctx.fillStyle = '#1b2229'
      ctx.beginPath()
      ctx.arc(bx + 1, by + 1, 2.8, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#b4c6d8'
      ctx.beginPath()
      ctx.arc(bx, by, 2.4, 0, Math.PI * 2)
      ctx.fill()
    }
    map.reinforced_wall = c
  }

  // Timber & Sandbag Barricade with Coiled Concertina Wire
  {
    const [c, ctx] = makeCanvas()
    // Sandbags base
    ctx.fillStyle = '#8b7b5f'
    for (const [sx, sy] of [
      [6, 14],
      [24, 12],
      [42, 14],
      [8, 38],
      [26, 40],
      [44, 38],
    ]) {
      ctx.beginPath()
      ctx.roundRect(sx, sy, 16, 12, 5)
      ctx.fill()
      ctx.strokeStyle = '#473d2c'
      ctx.lineWidth = 1.5
      ctx.stroke()
    }
    // Cross timber posts
    ctx.fillStyle = '#6e4b2b'
    ctx.fillRect(12, 6, 9, 52)
    ctx.fillRect(43, 6, 9, 52)
    ctx.strokeStyle = '#2a1b0e'
    ctx.lineWidth = 2
    ctx.strokeRect(12, 6, 9, 52)
    ctx.strokeRect(43, 6, 9, 52)
    // Barbed wire coil glint
    ctx.strokeStyle = '#c2cfd9'
    ctx.lineWidth = 1.8
    ctx.beginPath()
    ctx.moveTo(4, 31)
    ctx.bezierCurveTo(16, 18, 24, 44, 34, 31)
    ctx.bezierCurveTo(44, 18, 52, 44, 60, 31)
    ctx.stroke()
    map.wood_barricade = c
  }

  // C&C Armored Bulkhead Blast Door with Glowing Green Status LED
  {
    const [c, ctx] = makeCanvas()
    ctx.fillStyle = '#2a3540'
    ctx.fillRect(3, 8, 58, 48)
    const doorGrad = ctx.createLinearGradient(0, 12, 0, 52)
    doorGrad.addColorStop(0, '#5c7082')
    doorGrad.addColorStop(1, '#3b4a57')
    ctx.fillStyle = doorGrad
    ctx.fillRect(7, 13, 50, 38)
    // Hazard chevron stripe
    ctx.fillStyle = '#dca03c'
    ctx.fillRect(9, 27, 46, 10)
    ctx.fillStyle = '#181e24'
    for (let x = 11; x < 52; x += 10) {
      ctx.fillRect(x, 27, 5, 10)
    }
    ctx.strokeStyle = '#141a20'
    ctx.lineWidth = 2.5
    ctx.strokeRect(3, 8, 58, 48)
    // Active lock green LED
    ctx.fillStyle = '#8ef06e'
    ctx.beginPath()
    ctx.arc(52, 18, 2.6, 0, Math.PI * 2)
    ctx.fill()
    map.steel_door = c
  }

  // C&C Guard Watchtower (Timber deck, sandbag parapet, floodlight mount & rifle rack)
  {
    const [c, ctx] = makeCanvas()
    ctx.fillStyle = '#5c4631'
    ctx.fillRect(5, 5, 54, 54)
    ctx.fillStyle = '#3f2f21'
    ctx.fillRect(13, 13, 38, 38)
    // Deck planks
    ctx.strokeStyle = '#2b2016'
    ctx.lineWidth = 1.2
    for (let y = 18; y < 50; y += 8) {
      ctx.beginPath()
      ctx.moveTo(13, y)
      ctx.lineTo(51, y)
      ctx.stroke()
    }
    // Sandbag parapet
    ctx.fillStyle = '#a69473'
    ctx.strokeStyle = '#4f4432'
    ctx.lineWidth = 1.5
    for (const [rx, ry, rw, rh] of [
      [7, 6, 22, 9],
      [35, 6, 22, 9],
      [7, 49, 22, 9],
      [35, 49, 22, 9],
    ]) {
      ctx.beginPath()
      ctx.roundRect(rx, ry, rw, rh, 3)
      ctx.fill()
      ctx.stroke()
    }
    // Steel corner stanchions + amber beacon
    ctx.fillStyle = '#e5ae4a'
    for (const [px, py] of [
      [6, 6],
      [52, 6],
      [6, 52],
      [52, 52],
    ]) {
      ctx.fillRect(px, py, 6, 6)
    }
    // Searchlight lamp housing
    ctx.fillStyle = '#fff0b8'
    ctx.beginPath()
    ctx.arc(32, 11, 3.2, 0, Math.PI * 2)
    ctx.fill()
    map.watchtower = c
  }

  // RimWorld Single Military Cot
  {
    const [c, ctx] = makeCanvas()
    ctx.fillStyle = '#5e452c'
    ctx.beginPath()
    ctx.roundRect(5, 11, 54, 42, 4)
    ctx.fill()
    ctx.strokeStyle = '#291d11'
    ctx.lineWidth = 2
    ctx.stroke()
    // Olive blanket with fold crease
    ctx.fillStyle = '#4e6946'
    ctx.fillRect(9, 15, 46, 34)
    ctx.fillStyle = '#3d5437'
    ctx.fillRect(23, 15, 32, 34)
    ctx.fillStyle = '#608057'
    ctx.fillRect(21, 15, 4, 34)
    // Soft shaded pillow
    ctx.fillStyle = '#e6ecf2'
    ctx.beginPath()
    ctx.roundRect(10, 18, 10, 28, 3)
    ctx.fill()
    ctx.strokeStyle = '#9aa8b5'
    ctx.lineWidth = 1
    ctx.stroke()
    map.bed = c
  }

  // RimWorld Double Bed (Private Partner Quarters — rich quilted crimson/amber bedding & twin pillows)
  {
    const [c, ctx] = makeCanvas()
    ctx.fillStyle = '#6b452a'
    ctx.beginPath()
    ctx.roundRect(4, 5, 56, 54, 5)
    ctx.fill()
    ctx.strokeStyle = '#2b1b0e'
    ctx.lineWidth = 2
    ctx.stroke()
    // Quilted burgundy duvet
    ctx.fillStyle = '#873e39'
    ctx.fillRect(8, 9, 48, 46)
    ctx.fillStyle = '#9e4c46'
    ctx.fillRect(22, 9, 34, 46)
    // Folded gold-trimmed top sheet
    ctx.fillStyle = '#d9b589'
    ctx.fillRect(20, 9, 5, 46)
    ctx.strokeStyle = '#f0ba59'
    ctx.lineWidth = 1.4
    ctx.strokeRect(22, 9, 34, 46)
    // Twin pillows
    ctx.fillStyle = '#f2ece4'
    ctx.beginPath()
    ctx.roundRect(10, 12, 9, 17, 3)
    ctx.roundRect(10, 35, 9, 17, 3)
    ctx.fill()
    map.double_bed = c
  }

  // RimWorld / C&C Tactical Workbench (blueprints, ammo press, tool rack & amber task lamp)
  {
    const [c, ctx] = makeCanvas()
    ctx.fillStyle = '#785535'
    ctx.beginPath()
    ctx.roundRect(4, 11, 56, 42, 3)
    ctx.fill()
    ctx.strokeStyle = '#332213'
    ctx.lineWidth = 2
    ctx.stroke()
    // Tactical blueprint sheet
    ctx.fillStyle = '#2d638c'
    ctx.fillRect(9, 16, 20, 24)
    ctx.strokeStyle = '#b4e1ff'
    ctx.lineWidth = 1
    ctx.strokeRect(11, 18, 16, 20)
    ctx.beginPath()
    ctx.moveTo(13, 24)
    ctx.lineTo(25, 24)
    ctx.moveTo(13, 30)
    ctx.lineTo(22, 30)
    ctx.stroke()
    // Steel vise & olive ammo can
    ctx.fillStyle = '#9aaab8'
    ctx.fillRect(35, 15, 20, 10)
    ctx.fillStyle = '#4e6939'
    ctx.fillRect(34, 31, 21, 16)
    ctx.strokeStyle = '#24331a'
    ctx.strokeRect(34, 31, 21, 16)
    // Warm amber work lamp glow dot
    ctx.fillStyle = '#ffd670'
    ctx.beginPath()
    ctx.arc(52, 16, 3, 0, Math.PI * 2)
    ctx.fill()
    map.workbench = c
  }

  return map
}

export function getGroundSprite(ground: GroundType, x: number, y: number): HTMLCanvasElement | null {
  if (!cachedGroundSprites) cachedGroundSprites = createGroundAtlas()
  if (ground === 'grass') {
    return cachedGroundSprites[`grass_${(x * 3 + y * 5) & 3}`] || null
  }
  return cachedGroundSprites[ground] || null
}

export function getStructureSprite(structure: StructureType): HTMLCanvasElement | null {
  if (!cachedStructureSprites) cachedStructureSprites = createStructureAtlas()
  return cachedStructureSprites[structure] || null
}

/**
 * Draws a crisp RimWorld-inspired top-down survivor pawn:
 * soft ground shadow, distinct parka/tactical vest, hero ranger cloak for Asher,
 * expressive head/hair/hood, directional firearm/melee weapon, breathing/walk sway,
 * and floating dark pill nameplate with integrated micro HP bar.
 */
export function drawSurvivorSprite(
  ctx: CanvasRenderingContext2D,
  pawn: Pawn,
  px: number,
  py: number,
  ts: number,
  now: number,
): void {
  const scale = pawn.isDependent ? 0.74 : pawn.isHero ? 1.12 : 1.0
  const r = ts * 0.33 * scale
  const isMoving = Math.hypot(pawn.targetX - pawn.x, pawn.targetY - pawn.y) > 0.12
  const bob = isMoving
    ? Math.sin(now * 0.016 + pawn.x * 3) * (ts * 0.045)
    : Math.sin(now * 0.003 + pawn.y) * (ts * 0.015)
  const facing = isMoving
    ? Math.atan2(pawn.targetY - pawn.y, pawn.targetX - pawn.x)
    : pawn.status === 'guarding'
      ? Math.sin(now * 0.0018 + pawn.x) * 0.45
      : 0.35

  ctx.save()
  ctx.translate(px, py + bob)

  // RimWorld soft oval ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.48)'
  ctx.beginPath()
  ctx.ellipse(1.5, r * 0.72, r * 1.1, r * 0.52, 0, 0, Math.PI * 2)
  ctx.fill()

  // MC / Hero golden C&C selection ring
  if ((pawn.isPlayerMc || pawn.isHero) && pawn.hp > 0) {
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.005)
    ctx.strokeStyle = `rgba(232, 184, 78, ${(0.45 + pulse * 0.35).toFixed(2)})`
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.arc(0, 0, r * 1.52 + pulse * 1.8, 0, Math.PI * 2)
    ctx.stroke()
  }

  // Lover's Embrace subtle warm rose-amber aura
  const hasEmbrace = pawn.memories?.some((m) => m.tag === 'lovers_embrace')
  if (hasEmbrace && pawn.hp > 0) {
    ctx.strokeStyle = 'rgba(235, 150, 96, 0.5)'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.arc(0, 0, r * 1.34, 0, Math.PI * 2)
    ctx.stroke()
  }

  // RimWorld upright-top-down layered body (torso parka + shoulders + backpack)
  ctx.save()
  ctx.rotate(facing)

  // Tactical backpack
  if (!pawn.isDependent) {
    ctx.fillStyle = pawn.isHero ? '#3b4a33' : '#42493f'
    ctx.strokeStyle = '#11161b'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.roundRect(-r * 1.12, -r * 0.56, r * 0.56, r * 1.12, r * 0.16)
    ctx.fill()
    ctx.stroke()
  }

  // RimWorld rounded torso / tactical coat with dark ink outline
  ctx.fillStyle = pawn.hp <= 0 ? '#5c2626' : pawn.color
  ctx.strokeStyle = pawn.isHero ? '#ffe9a8' : '#0f1419'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.ellipse(-r * 0.08, 0, r * 0.74, r * 1.04, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Armored chest rig / collar detail
  if (!pawn.isDependent) {
    ctx.fillStyle = 'rgba(18, 24, 30, 0.42)'
    ctx.beginPath()
    ctx.ellipse(r * 0.08, 0, r * 0.42, r * 0.68, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  // Held Weapon (Detailed firearms & melee)
  if (!pawn.isDependent && pawn.hp > 0) {
    if (pawn.weapon === 'rifle') {
      // Wood/polymer stock + long receiver + optic
      ctx.fillStyle = '#6e4c2e'
      ctx.fillRect(r * 0.05, r * 0.16, r * 0.5, r * 0.3)
      ctx.fillStyle = '#252c33'
      ctx.fillRect(r * 0.35, r * 0.19, r * 1.48, r * 0.24)
      ctx.fillStyle = '#8aa2b8'
      ctx.fillRect(r * 0.55, r * 0.14, r * 0.36, r * 0.12)
    } else if (pawn.weapon === 'shotgun') {
      ctx.fillStyle = '#262d34'
      ctx.fillRect(r * 0.18, r * 0.2, r * 1.32, r * 0.28)
      ctx.fillStyle = '#7d4d27'
      ctx.fillRect(r * 0.46, r * 0.19, r * 0.38, r * 0.3)
    } else if (pawn.weapon === 'pistol') {
      ctx.fillStyle = '#29323b'
      ctx.fillRect(r * 0.38, r * 0.22, r * 0.8, r * 0.24)
      ctx.fillStyle = '#9aa8b5'
      ctx.fillRect(r * 0.46, r * 0.24, r * 0.42, r * 0.08)
    } else {
      // Crowbar / Fire Axe
      ctx.strokeStyle = '#aebbc7'
      ctx.lineWidth = Math.max(1.8, r * 0.24)
      ctx.beginPath()
      ctx.moveTo(r * 0.18, r * 0.42)
      ctx.lineTo(r * 1.1, r * 0.02)
      ctx.stroke()
      ctx.fillStyle = '#c23636'
      ctx.fillRect(r * 0.9, -r * 0.08, r * 0.26, r * 0.22)
    }
  }

  // RimWorld crisp rounded head with shading & hair/ranger hood
  ctx.fillStyle = '#e8c7a3'
  ctx.strokeStyle = '#14191e'
  ctx.lineWidth = 1.3
  ctx.beginPath()
  ctx.arc(r * 0.12, 0, r * 0.56, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Eyes facing forward
  ctx.fillStyle = '#182026'
  ctx.beginPath()
  ctx.arc(r * 0.44, -r * 0.18, Math.max(1, r * 0.09), 0, Math.PI * 2)
  ctx.arc(r * 0.44, r * 0.18, Math.max(1, r * 0.09), 0, Math.PI * 2)
  ctx.fill()

  // Hair / Hero Ranger Hood
  ctx.fillStyle = pawn.isHero ? '#2a3624' : pawn.isDependent ? '#3e5e78' : '#262428'
  ctx.beginPath()
  ctx.arc(r * 0.02, 0, r * 0.54, Math.PI * 0.42, Math.PI * 1.58)
  ctx.fill()

  ctx.restore()
  ctx.restore()

  // RimWorld-style dark rounded pill nameplate + micro HP bar
  if (ts >= 18) {
    const label = pawn.isPlayerMc || pawn.isHero ? `★ ${pawn.callsign}` : pawn.callsign
    ctx.font = pawn.isHero ? '800 9.5px ui-monospace, monospace' : '700 9px ui-monospace, monospace'
    const textW = ctx.measureText(label).width
    const pillW = textW + 10
    const pillH = 13
    const pillX = px - pillW / 2
    const pillY = py - r - 17

    ctx.fillStyle = pawn.isHero ? 'rgba(28, 22, 11, 0.88)' : 'rgba(12, 16, 21, 0.84)'
    ctx.strokeStyle = pawn.isHero ? 'rgba(240, 186, 89, 0.7)' : 'rgba(84, 102, 120, 0.5)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.roundRect(pillX, pillY, pillW, pillH, 4)
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = pawn.isHero ? '#f8d782' : '#eef3f7'
    ctx.textAlign = 'center'
    ctx.fillText(label, px, pillY + 9.5)
  }

  if (pawn.status === 'resting') {
    ctx.fillStyle = '#9ad0f5'
    ctx.font = '700 8.5px ui-monospace, monospace'
    ctx.textAlign = 'left'
    ctx.fillText('Zzz', px + r + 2, py - r - 2)
  }

  if (pawn.hp < pawn.maxHp) {
    const frac = Math.max(0, pawn.hp / pawn.maxHp)
    ctx.fillStyle = 'rgba(0,0,0,0.85)'
    ctx.fillRect(px - r, py + r + 4, r * 2, 3.5)
    ctx.fillStyle = frac > 0.5 ? '#8ab865' : '#e04848'
    ctx.fillRect(px - r, py + r + 4, r * 2 * frac, 3.5)
  }
}

/**
 * Draws a distinct RimWorld-style top-down infected sprite (Walker, Runner, Brute)
 * with outstretched shambling arms, tattered clothing, and glowing eyes.
 */
export function drawZombieSprite(
  ctx: CanvasRenderingContext2D,
  z: ZombieEntity,
  zx: number,
  zy: number,
  ts: number,
  now: number,
): void {
  const scale = z.kind === 'brute' ? 1.32 : z.kind === 'runner' ? 0.92 : 1.0
  const r = ts * 0.29 * scale
  const shamble = Math.sin(now * (z.kind === 'runner' ? 0.022 : 0.011) + z.x * 5) * (ts * 0.05)

  ctx.save()
  ctx.translate(zx, zy + shamble)

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)'
  ctx.beginPath()
  ctx.ellipse(1, r * 0.65, r * 1.05, r * 0.5, 0, 0, Math.PI * 2)
  ctx.fill()

  // Outstretched zombie arms
  const bodyColor =
    z.kind === 'brute' ? '#6b2828' : z.kind === 'runner' ? '#b8502e' : '#738257'
  ctx.strokeStyle = '#6c7c56'
  ctx.lineWidth = Math.max(2, r * 0.34)
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-r * 0.45, -r * 0.3)
  ctx.lineTo(-r * 0.6, r * 0.95)
  ctx.moveTo(r * 0.45, -r * 0.3)
  ctx.lineTo(r * 0.6, r * 0.95)
  ctx.stroke()

  // Hunched shoulders / ragged coat
  ctx.fillStyle = bodyColor
  ctx.strokeStyle = '#170f0f'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.ellipse(0, 0, r * 0.95, r * 0.74, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Infected head
  ctx.fillStyle = z.kind === 'brute' ? '#856565' : '#8d9e77'
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Glowing crimson/amber eyes
  ctx.fillStyle = z.kind === 'brute' ? '#ff4242' : '#ffcf56'
  ctx.beginPath()
  ctx.arc(-r * 0.18, r * 0.16, Math.max(1.2, r * 0.12), 0, Math.PI * 2)
  ctx.arc(r * 0.18, r * 0.16, Math.max(1.2, r * 0.12), 0, Math.PI * 2)
  ctx.fill()

  ctx.restore()

  // HP bar if damaged
  if (z.hp < z.maxHp) {
    const frac = Math.max(0, z.hp / z.maxHp)
    ctx.fillStyle = 'rgba(0,0,0,0.82)'
    ctx.fillRect(zx - r, zy - r - 7, r * 2, 3)
    ctx.fillStyle = '#e04242'
    ctx.fillRect(zx - r, zy - r - 7, r * 2 * frac, 3)
  }
}
