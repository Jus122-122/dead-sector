import {
  Crosshair,
  Flame,
  Hammer,
  Package,
  RotateCw,
  Shield,
  Skull,
  Sparkles,
  Swords,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RESOURCE_META } from '../data/constants'
import { ITEM_CATALOG, rollSpecialPoiItem } from '../data/items'
import { useGameStore } from '../store/useGameStore'
import type { InventoryItem, PoiCategory, ResourceBundle, ResourceKey } from '../types/game'

type StandWeaponKey = 'melee' | 'pistol' | 'shotgun' | 'rifle'

interface StandWeaponSpec {
  key: StandWeaponKey
  label: string
  short: string
  damage: number
  headshotMult: number
  fireCooldown: number
  magSize: number
  reloadTime: number
  pellets: number
  spread: number
  knockback: number
  pierce: number
  rangePx: number
}

const STAND_WEAPONS: Record<StandWeaponKey, StandWeaponSpec> = {
  melee: {
    key: 'melee',
    label: 'Fire Axe Sweep',
    short: 'AXE',
    damage: 44,
    headshotMult: 1.5,
    fireCooldown: 0.45,
    magSize: 999,
    reloadTime: 0,
    pellets: 1,
    spread: 0,
    knockback: 46,
    pierce: 3,
    rangePx: 145,
  },
  pistol: {
    key: 'pistol',
    label: 'CR-75 9mm',
    short: '9MM',
    damage: 28,
    headshotMult: 2.1,
    fireCooldown: 0.24,
    magSize: 12,
    reloadTime: 1.15,
    pellets: 1,
    spread: 0.035,
    knockback: 14,
    pierce: 1,
    rangePx: 920,
  },
  shotgun: {
    key: 'shotgun',
    label: 'BK-133 12ga',
    short: '12GA',
    damage: 19,
    headshotMult: 1.6,
    fireCooldown: 0.68,
    magSize: 6,
    reloadTime: 1.65,
    pellets: 5,
    spread: 0.19,
    knockback: 34,
    pierce: 1,
    rangePx: 620,
  },
  rifle: {
    key: 'rifle',
    label: 'Patrol Rifle',
    short: 'RIFLE',
    damage: 42,
    headshotMult: 2.5,
    fireCooldown: 0.16,
    magSize: 20,
    reloadTime: 1.55,
    pellets: 1,
    spread: 0.02,
    knockback: 18,
    pierce: 2,
    rangePx: 980,
  },
}

interface WaveZombie {
  id: number
  kind: 'walker' | 'runner' | 'brute' | 'crawler' | 'loot_carrier'
  x: number
  y: number
  hp: number
  maxHp: number
  speed: number
  damage: number
  attackTimer: number
  hitFlash: number
  animPhase: number
}

interface WaveParticle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  color: string
  size: number
  gravity: number
}

interface WaveTracer {
  x1: number
  y1: number
  x2: number
  y2: number
  life: number
  color: string
  width: number
}

interface FloatingText {
  x: number
  y: number
  text: string
  color: string
  life: number
}

interface LootCacheOption {
  id: string
  title: string
  subtitle: string
  category: PoiCategory
  searched: boolean
  resultSummary?: string
  foundItemName?: string
}

const CANVAS_W = 860
const CANVAS_H = 400
const BARRICADE_X = 148
const ROAD_TOP = 212
const ROAD_BOTTOM = 368

function createLootCaches(): LootCacheOption[] {
  return [
    {
      id: 'cache-police',
      title: 'Abandoned Police Cruiser',
      subtitle: 'ARMORY · Firearms, Ammo, Suppressors, Optics',
      category: 'ARMORY',
      searched: false,
    },
    {
      id: 'cache-ambulance',
      title: 'Wrecked Clinic Ambulance',
      subtitle: 'MEDICAL · Blood Bag IV, Surgical Kit, Antibiotics',
      category: 'MEDICAL',
      searched: false,
    },
    {
      id: 'cache-truck',
      title: 'Contractor Hardware Truck',
      subtitle: 'HARDWARE · Sledgehammer, Fire Axe, Generator, Scrap',
      category: 'HARDWARE',
      searched: false,
    },
    {
      id: 'cache-houses',
      title: 'Highway 193 Porch & Garages',
      subtitle: 'RESIDENTIAL · Keepsakes, Katana, Spiffo, Food & Water',
      category: 'RESIDENTIAL',
      searched: false,
    },
  ]
}

export function LastStandWaveModal() {
  const waveModalOpen = useGameStore((s) => s.waveModalOpen)
  const waveMode = useGameStore((s) => s.waveMode)
  const day = useGameStore((s) => s.day)
  const pawns = useGameStore((s) => s.pawns)
  const compoundGrid = useGameStore((s) => s.compoundGrid)
  const horde = useGameStore((s) => s.horde)
  const setWaveModalOpen = useGameStore((s) => s.setWaveModalOpen)
  const claimWaveLoot = useGameStore((s) => s.claimWaveLoot)

  const wallCount = useMemo(
    () =>
      compoundGrid.filter(
        (t) =>
          (t.structure === 'reinforced_wall' ||
            t.structure === 'wood_barricade' ||
            t.structure === 'steel_door') &&
          t.hp > 0,
      ).length,
    [compoundGrid],
  )

  const initialMaxHp = Math.min(480, Math.max(180, 150 + wallCount * 8))
  const initialTotalWave =
    waveMode === 'horde'
      ? Math.min(34, Math.max(16, (horde.totalInWave || 16) + 4))
      : Math.min(26, 14 + Math.floor(day * 1.4))

  const [phase, setPhase] = useState<'combat' | 'looting' | 'defeated'>('combat')
  const [selectedWeapon, setSelectedWeapon] = useState<StandWeaponKey>('rifle')
  const [hudState, setHudState] = useState(() => ({
    barricadeHp: initialMaxHp,
    barricadeMaxHp: initialMaxHp,
    mag: 20,
    magSize: 20,
    reloading: false,
    kills: 0,
    remaining: initialTotalWave,
    totalWave: initialTotalWave,
    grenades: 2,
    repairCd: 0,
    bonusCrates: 0,
    ammoSpent: 0,
  }))
  const [caches, setCaches] = useState<LootCacheOption[]>(createLootCaches)
  const [searchesLeft, setSearchesLeft] = useState(3)
  const [bankedLoot, setBankedLoot] = useState<Partial<ResourceBundle>>({})
  const [bankedItems, setBankedItems] = useState<InventoryItem[]>([])

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const weaponRef = useRef<StandWeaponKey>('rifle')

  const defenders = useMemo(() => {
    const adults = pawns.filter((p) => !p.isDependent && p.hp > 0 && p.status !== 'on_raid')
    const mc = adults.find((p) => p.isPlayerMc || p.heroId === 'asher') || adults[0]
    const helpers = adults.filter((p) => p.id !== mc?.id).slice(0, 2)
    return { mc, helpers }
  }, [pawns])

  const stateRef = useRef({
    running: true,
    barricadeHp: initialMaxHp,
    barricadeMaxHp: initialMaxHp,
    mag: { melee: 999, pistol: 12, shotgun: 6, rifle: 20 } as Record<StandWeaponKey, number>,
    fireCd: 0,
    reloadTimer: 0,
    grenades: 2,
    pendingGrenade: false,
    pendingRepair: false,
    repairCd: 0,
    ammoSpent: 0,
    kills: 0,
    bonusCrates: 0,
    totalWave: initialTotalWave,
    toSpawn: initialTotalWave,
    spawnTimer: 0.35,
    nextZombieId: 1,
    aimX: 540,
    aimY: 280,
    firing: false,
    recoil: 0,
    shake: 0,
    allyFireTimer: 0.65,
    zombies: [] as WaveZombie[],
    particles: [] as WaveParticle[],
    tracers: [] as WaveTracer[],
    floats: [] as FloatingText[],
  })

  const selectWeapon = useCallback((w: StandWeaponKey) => {
    weaponRef.current = w
    setSelectedWeapon(w)
    stateRef.current.reloadTimer = 0
  }, [])

  const triggerReload = useCallback(() => {
    const st = stateRef.current
    const w = STAND_WEAPONS[weaponRef.current]
    if (w.key === 'melee' || st.reloadTimer > 0 || st.mag[w.key] >= w.magSize) return
    st.reloadTimer = w.reloadTime
  }, [])

  const throwGrenade = useCallback(() => {
    if (!stateRef.current.running || stateRef.current.grenades <= 0) return
    stateRef.current.pendingGrenade = true
  }, [])

  const repairBarricade = useCallback(() => {
    if (!stateRef.current.running || stateRef.current.repairCd > 0) return
    stateRef.current.pendingRepair = true
  }, [])

  // Keyboard shortcuts (1-4 weapons, R reload, Q frag, E patch)
  useEffect(() => {
    if (!waveModalOpen || phase !== 'combat') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '1') selectWeapon('melee')
      else if (e.key === '2') selectWeapon('pistol')
      else if (e.key === '3') selectWeapon('shotgun')
      else if (e.key === '4') selectWeapon('rifle')
      else if (e.key.toLowerCase() === 'r') triggerReload()
      else if (e.key.toLowerCase() === 'q') throwGrenade()
      else if (e.key.toLowerCase() === 'e') repairBarricade()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [waveModalOpen, phase, selectWeapon, triggerReload, throwGrenade, repairBarricade])

  // Main 60fps 2D Side-View Last Stand Simulation & Renderer
  useEffect(() => {
    if (!waveModalOpen || phase !== 'combat') return
    let raf = 0
    let last = performance.now()
    let hudSyncAccum = 0

    const firePlayerShot = () => {
      const st = stateRef.current
      const w = STAND_WEAPONS[weaponRef.current]
      if (st.fireCd > 0 || st.reloadTimer > 0) return

      if (w.key !== 'melee' && st.mag[w.key] <= 0) {
        st.reloadTimer = w.reloadTime
        return
      }

      st.fireCd = w.fireCooldown
      st.recoil = w.key === 'shotgun' ? 8 : w.key === 'rifle' ? 4 : 3
      if (w.key === 'shotgun') st.shake = Math.max(st.shake, 4.5)

      const originX = BARRICADE_X - 10
      const originY = 266

      if (w.key === 'melee') {
        // Wide Fire Axe arc knocking back zombies at the barricade
        st.tracers.push({
          x1: BARRICADE_X - 4,
          y1: 235,
          x2: BARRICADE_X + 76,
          y2: 320,
          life: 0.14,
          color: '#f5cb75',
          width: 4,
        })
        let hits = 0
        for (const z of st.zombies) {
          if (z.hp <= 0 || z.x > BARRICADE_X + w.rangePx) continue
          z.hp -= w.damage
          z.x += w.knockback
          z.hitFlash = 0.2
          hits++
          st.floats.push({ x: z.x, y: z.y - 38, text: `-${w.damage}`, color: '#f5cb75', life: 0.65 })
          if (z.hp <= 0) {
            st.kills += 1
            if (z.kind === 'loot_carrier') {
              st.bonusCrates += 1
              st.floats.push({ x: z.x, y: z.y - 54, text: '+LOOT CRATE!', color: '#f5cb75', life: 1.2 })
            }
          }
          if (hits >= w.pierce) break
        }
        st.zombies = st.zombies.filter((z) => z.hp > 0)
        return
      }

      st.mag[w.key] -= 1
      st.ammoSpent += 1

      // Eject brass shell casing particle
      st.particles.push({
        x: originX - 8,
        y: originY - 8,
        vx: -28 - Math.random() * 25,
        vy: -75 - Math.random() * 40,
        life: 0.55,
        maxLife: 0.55,
        color: '#f0c659',
        size: 2.5,
        gravity: 340,
      })

      const baseAngle = Math.atan2(st.aimY - originY, Math.max(30, st.aimX - originX))

      for (let p = 0; p < w.pellets; p++) {
        const ang = baseAngle + (Math.random() - 0.5) * w.spread
        const dx = Math.cos(ang)
        const dy = Math.sin(ang)

        // Sort zombies left-to-right for accurate raycast hit detection
        const sorted = [...st.zombies].sort((a, b) => a.x - b.x)
        let pierceLeft = w.pierce
        let endX = originX + dx * w.rangePx
        let endY = originY + dy * w.rangePx

        for (const z of sorted) {
          if (z.hp <= 0 || z.x < BARRICADE_X - 10) continue
          const t = (z.x - originX) / Math.max(0.05, dx)
          if (t < 0 || t > w.rangePx) continue
          const rayY = originY + dy * t
          const bodyTop = z.kind === 'crawler' ? z.y - 20 : z.y - 48
          const headBottom = z.kind === 'crawler' ? z.y - 11 : z.y - 33
          const bodyBottom = z.y + 4

          if (rayY >= bodyTop && rayY <= bodyBottom) {
            const isHeadshot = rayY <= headBottom
            const dmg = Math.round(w.damage * (isHeadshot ? w.headshotMult : 1))
            z.hp -= dmg
            z.x += w.knockback * (z.kind === 'brute' ? 0.35 : 1)
            z.hitFlash = 0.16
            endX = z.x
            endY = rayY

            // Blood splatter burst
            for (let b = 0; b < (isHeadshot ? 8 : 4); b++) {
              st.particles.push({
                x: z.x,
                y: rayY,
                vx: 45 + Math.random() * 110,
                vy: -50 + Math.random() * 90,
                life: 0.32 + Math.random() * 0.25,
                maxLife: 0.55,
                color: isHeadshot ? '#e83a3a' : '#9c2222',
                size: 2.2 + Math.random() * 2.5,
                gravity: 280,
              })
            }

            st.floats.push({
              x: z.x,
              y: bodyTop - 6,
              text: isHeadshot ? `HEADSHOT -${dmg}` : `-${dmg}`,
              color: isHeadshot ? '#ffd970' : '#ff8c8c',
              life: isHeadshot ? 0.85 : 0.55,
            })

            if (z.hp <= 0) {
              st.kills += 1
              if (z.kind === 'loot_carrier') {
                st.bonusCrates += 1
                st.floats.push({
                  x: z.x,
                  y: bodyTop - 22,
                  text: '+LOOT CRATE!',
                  color: '#f5cb75',
                  life: 1.25,
                })
              }
            }

            pierceLeft -= 1
            if (pierceLeft <= 0) break
          }
        }

        st.tracers.push({
          x1: originX + 16,
          y1: originY - 2,
          x2: endX,
          y2: endY,
          life: 0.08,
          color: w.key === 'shotgun' ? '#ffd97d' : '#fff3b8',
          width: w.key === 'rifle' ? 2.2 : 1.5,
        })
      }

      st.zombies = st.zombies.filter((z) => z.hp > 0)
      if (st.mag[w.key] === 0) {
        st.reloadTimer = w.reloadTime
      }
    }

    const stepAndRender = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const st = stateRef.current

      // Update cooldowns
      st.fireCd = Math.max(0, st.fireCd - dt)
      st.repairCd = Math.max(0, st.repairCd - dt)
      st.recoil = Math.max(0, st.recoil - dt * 34)
      st.shake = Math.max(0, st.shake - dt * 28)

      if (st.pendingRepair) {
        st.pendingRepair = false
        if (st.repairCd <= 0) {
          const heal = Math.round(st.barricadeMaxHp * 0.28)
          st.barricadeHp = Math.min(st.barricadeMaxHp, st.barricadeHp + heal)
          st.repairCd = 11
          st.floats.push({
            x: BARRICADE_X,
            y: 235,
            text: `+${heal} BARRICADE`,
            color: '#a7e072',
            life: 1.1,
          })
        }
      }

      if (st.pendingGrenade) {
        st.pendingGrenade = false
        if (st.grenades > 0) {
          st.grenades -= 1
          st.shake = 10
          const gx = Math.max(BARRICADE_X + 70, Math.min(CANVAS_W - 60, st.aimX))
          const gy = Math.max(ROAD_TOP + 15, Math.min(ROAD_BOTTOM - 10, st.aimY))
          for (let i = 0; i < 34; i++) {
            const a = Math.random() * Math.PI * 2
            const sp = 60 + Math.random() * 240
            st.particles.push({
              x: gx,
              y: gy,
              vx: Math.cos(a) * sp,
              vy: Math.sin(a) * sp - 70,
              life: 0.45 + Math.random() * 0.4,
              maxLife: 0.85,
              color: i % 3 === 0 ? '#fff2a6' : i % 2 === 0 ? '#f0822b' : '#c23636',
              size: 3 + Math.random() * 5,
              gravity: 340,
            })
          }
          st.floats.push({ x: gx, y: gy - 32, text: 'FRAG OUT!', color: '#ffd970', life: 1.0 })
          for (const z of st.zombies) {
            if (z.hp <= 0) continue
            const d = Math.hypot(z.x - gx, z.y - gy)
            if (d < 155) {
              const dmg = Math.round(135 * (1 - d / 190))
              z.hp -= dmg
              z.x += 26
              z.hitFlash = 0.25
              st.floats.push({ x: z.x, y: z.y - 38, text: `-${dmg}`, color: '#ff964f', life: 0.75 })
              if (z.hp <= 0) {
                st.kills += 1
                if (z.kind === 'loot_carrier') {
                  st.bonusCrates += 1
                  st.floats.push({ x: z.x, y: z.y - 52, text: '+LOOT CRATE!', color: '#f5cb75', life: 1.2 })
                }
              }
            }
          }
          st.zombies = st.zombies.filter((z) => z.hp > 0)
        }
      }

      if (st.reloadTimer > 0) {
        st.reloadTimer = Math.max(0, st.reloadTimer - dt)
        if (st.reloadTimer === 0) {
          const w = STAND_WEAPONS[weaponRef.current]
          st.mag[w.key] = w.magSize
        }
      }

      if (st.firing) {
        firePlayerShot()
      }

      // Spawn infected from the right side of Highway 193
      if (st.toSpawn > 0) {
        st.spawnTimer -= dt
        if (st.spawnTimer <= 0) {
          st.toSpawn -= 1
          const roll = Math.random()
          const isCarrier = st.toSpawn === 3 || (roll > 0.89 && st.bonusCrates < 3)
          const kind: WaveZombie['kind'] = isCarrier
            ? 'loot_carrier'
            : roll < 0.24
              ? 'runner'
              : roll < 0.36
                ? 'crawler'
                : roll > 0.82
                  ? 'brute'
                  : 'walker'

          const maxHp =
            kind === 'brute'
              ? 145
              : kind === 'loot_carrier'
                ? 95
                : kind === 'runner'
                  ? 48
                  : kind === 'crawler'
                    ? 42
                    : 72
          const speed =
            kind === 'runner'
              ? 78 + Math.random() * 16
              : kind === 'brute'
                ? 28 + Math.random() * 8
                : kind === 'crawler'
                  ? 40 + Math.random() * 10
                  : 42 + Math.random() * 14

          st.zombies.push({
            id: st.nextZombieId++,
            kind,
            x: CANVAS_W + 20 + Math.random() * 30,
            y: ROAD_TOP + 22 + Math.random() * (ROAD_BOTTOM - ROAD_TOP - 32),
            hp: maxHp,
            maxHp,
            speed,
            damage: kind === 'brute' ? 16 : kind === 'runner' ? 8 : 10,
            attackTimer: 0,
            hitFlash: 0,
            animPhase: Math.random() * Math.PI * 2,
          })
          st.spawnTimer = Math.max(0.45, 1.35 - Math.min(0.65, day * 0.06))
        }
      }

      // AI Colony Helpers behind barricade provide supporting fire
      if (defenders.helpers.length > 0 && st.zombies.length > 0) {
        st.allyFireTimer -= dt
        if (st.allyFireTimer <= 0) {
          st.allyFireTimer = Math.max(0.65, 1.5 - defenders.helpers.length * 0.3)
          const closest = [...st.zombies].sort((a, b) => a.x - b.x)[0]
          if (closest && closest.x < CANVAS_W - 20) {
            const allyDmg = 18 + Math.floor(Math.random() * 10)
            closest.hp -= allyDmg
            closest.hitFlash = 0.14
            st.tracers.push({
              x1: BARRICADE_X - 28,
              y1: 242 + Math.random() * 44,
              x2: closest.x,
              y2: closest.y - 24,
              life: 0.08,
              color: '#9ad0f5',
              width: 1.4,
            })
            if (closest.hp <= 0) {
              st.kills += 1
              if (closest.kind === 'loot_carrier') st.bonusCrates += 1
            }
            st.zombies = st.zombies.filter((z) => z.hp > 0)
          }
        }
      }

      // Advance zombies & barricade melee attacks
      for (const z of st.zombies) {
        z.hitFlash = Math.max(0, z.hitFlash - dt)
        z.animPhase += dt * (z.kind === 'runner' ? 10 : 6)
        if (z.x > BARRICADE_X + 20) {
          z.x -= z.speed * dt
        } else {
          z.attackTimer -= dt
          if (z.attackTimer <= 0) {
            z.attackTimer = 1.05
            st.barricadeHp = Math.max(0, st.barricadeHp - z.damage)
            st.shake = Math.max(st.shake, 3)
            for (let s = 0; s < 4; s++) {
              st.particles.push({
                x: BARRICADE_X + 10,
                y: z.y - 20,
                vx: -30 + Math.random() * 60,
                vy: -60 + Math.random() * 40,
                life: 0.35,
                maxLife: 0.35,
                color: '#a87d4b',
                size: 2.5,
                gravity: 260,
              })
            }
          }
        }
      }

      // Particles, tracers, floating damage text
      for (const p of st.particles) {
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.vy += p.gravity * dt
        p.life -= dt
      }
      st.particles = st.particles.filter((p) => p.life > 0)

      for (const tr of st.tracers) tr.life -= dt
      st.tracers = st.tracers.filter((tr) => tr.life > 0)

      for (const f of st.floats) {
        f.y -= 28 * dt
        f.life -= dt
      }
      st.floats = st.floats.filter((f) => f.life > 0)

      // Check victory / defeat
      if (st.barricadeHp <= 0) {
        st.running = false
        setPhase('defeated')
        return
      }
      if (st.toSpawn === 0 && st.zombies.length === 0) {
        st.running = false
        setSearchesLeft(3 + st.bonusCrates)
        setPhase('looting')
        return
      }

      // Sync React HUD at ~12Hz
      hudSyncAccum += dt
      if (hudSyncAccum >= 0.08) {
        hudSyncAccum = 0
        const w = STAND_WEAPONS[weaponRef.current]
        setHudState({
          barricadeHp: Math.ceil(st.barricadeHp),
          barricadeMaxHp: st.barricadeMaxHp,
          mag: st.mag[w.key],
          magSize: w.magSize,
          reloading: st.reloadTimer > 0,
          kills: st.kills,
          remaining: st.toSpawn + st.zombies.length,
          totalWave: st.totalWave,
          grenades: st.grenades,
          repairCd: Math.ceil(st.repairCd),
          bonusCrates: st.bonusCrates,
          ammoSpent: st.ammoSpent,
        })
      }

      // ── RENDER 2D SIDE-VIEW "LAST STAND" CANVAS ─────────────────────────
      const canvas = canvasRef.current
      if (!canvas) {
        raf = requestAnimationFrame(stepAndRender)
        return
      }
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      ctx.save()
      if (st.shake > 0.2) {
        ctx.translate((Math.random() - 0.5) * st.shake, (Math.random() - 0.5) * st.shake)
      }

      // 1. Atmospheric Last Stand Dusk/Crimson Sky
      const sky = ctx.createLinearGradient(0, 0, 0, ROAD_TOP)
      sky.addColorStop(0, '#090c14')
      sky.addColorStop(0.55, '#1d1620')
      sky.addColorStop(1, '#3b2019')
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, CANVAS_W, ROAD_TOP)

      // Distant suburban rooftops & Highway 193 silhouettes
      ctx.fillStyle = '#121319'
      const buildings = [
        [20, 128, 90, 84],
        [130, 145, 76, 67],
        [235, 118, 108, 94],
        [375, 142, 88, 70],
        [490, 110, 115, 102],
        [630, 134, 96, 78],
        [745, 122, 105, 90],
      ]
      for (const [bx, by, bw, bh] of buildings) {
        ctx.fillRect(bx, by, bw, bh)
        // Pitched roof silhouette
        ctx.beginPath()
        ctx.moveTo(bx - 6, by)
        ctx.lineTo(bx + bw / 2, by - 22)
        ctx.lineTo(bx + bw + 6, by)
        ctx.closePath()
        ctx.fill()
      }

      // Streetlamp posts & moody amber light cones
      for (const lx of [280, 560, 790]) {
        ctx.fillStyle = '#242b33'
        ctx.fillRect(lx, 128, 4, 88)
        ctx.fillRect(lx - 14, 128, 18, 4)
        const cone = ctx.createRadialGradient(lx - 10, 134, 4, lx - 10, 210, 115)
        cone.addColorStop(0, 'rgba(245, 186, 84, 0.24)')
        cone.addColorStop(1, 'rgba(245, 186, 84, 0)')
        ctx.fillStyle = cone
        ctx.beginPath()
        ctx.moveTo(lx - 12, 132)
        ctx.lineTo(lx - 86, ROAD_BOTTOM)
        ctx.lineTo(lx + 64, ROAD_BOTTOM)
        ctx.closePath()
        ctx.fill()
      }

      // 2. Cracked Asphalt Street & Sidewalk Curb
      ctx.fillStyle = '#242930'
      ctx.fillRect(0, ROAD_TOP - 10, CANVAS_W, 12)
      const roadGrad = ctx.createLinearGradient(0, ROAD_TOP, 0, CANVAS_H)
      roadGrad.addColorStop(0, '#181c21')
      roadGrad.addColorStop(0.55, '#1e2329')
      roadGrad.addColorStop(1, '#121519')
      ctx.fillStyle = roadGrad
      ctx.fillRect(0, ROAD_TOP, CANVAS_W, CANVAS_H - ROAD_TOP)

      // Dashed yellow highway stripes
      ctx.fillStyle = 'rgba(218, 168, 62, 0.34)'
      for (let x = 185; x < CANVAS_W; x += 68) {
        ctx.fillRect(x, 286, 36, 5)
      }

      // Compound Floodlight Cone sweeping from behind the barricade
      const flood = ctx.createRadialGradient(BARRICADE_X - 8, 224, 12, BARRICADE_X + 220, 286, 460)
      flood.addColorStop(0, 'rgba(255, 240, 185, 0.22)')
      flood.addColorStop(1, 'rgba(255, 240, 185, 0)')
      ctx.fillStyle = flood
      ctx.beginPath()
      ctx.moveTo(BARRICADE_X - 10, 218)
      ctx.lineTo(BARRICADE_X + 520, ROAD_TOP)
      ctx.lineTo(BARRICADE_X + 520, CANVAS_H)
      ctx.lineTo(BARRICADE_X - 10, ROAD_BOTTOM)
      ctx.closePath()
      ctx.fill()

      // 3. AI Colony Helpers behind the barricade
      defenders.helpers.forEach((helper, idx) => {
        const hx = 68 + idx * 24
        const hy = 252 + idx * 42
        ctx.fillStyle = 'rgba(0,0,0,0.45)'
        ctx.beginPath()
        ctx.ellipse(hx, hy + 26, 14, 5, 0, 0, Math.PI * 2)
        ctx.fill()
        // Torso
        ctx.fillStyle = helper.color
        ctx.fillRect(hx - 7, hy - 6, 14, 24)
        // Head
        ctx.fillStyle = '#e5c19c'
        ctx.beginPath()
        ctx.arc(hx, hy - 14, 8, 0, Math.PI * 2)
        ctx.fill()
        // Rifle
        ctx.fillStyle = '#2d3640'
        ctx.fillRect(hx + 2, hy - 2, 22, 4)
        ctx.fillStyle = '#cfd8e0'
        ctx.font = '700 9px ui-monospace, monospace'
        ctx.textAlign = 'center'
        ctx.fillText(helper.callsign, hx, hy - 27)
      })

      // 4. Asher (MC) behind the Barricade aiming toward pointer
      {
        const ax = BARRICADE_X - 30 - st.recoil * 0.5
        const ay = 278
        ctx.fillStyle = 'rgba(0,0,0,0.5)'
        ctx.beginPath()
        ctx.ellipse(ax, ay + 28, 16, 6, 0, 0, Math.PI * 2)
        ctx.fill()
        // Ranger parka + scarf
        ctx.fillStyle = '#d49a3a'
        ctx.fillRect(ax - 9, ay - 8, 18, 27)
        ctx.fillStyle = '#2b3626'
        ctx.fillRect(ax - 9, ay - 8, 18, 8)
        // Head & hood
        ctx.fillStyle = '#e8c49e'
        ctx.beginPath()
        ctx.arc(ax + 1, ay - 16, 9, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#253020'
        ctx.beginPath()
        ctx.arc(ax - 1, ay - 18, 9, Math.PI * 0.85, Math.PI * 2.05)
        ctx.fill()
        // Aimed weapon barrel
        const aimAngle = Math.atan2(st.aimY - (ay - 4), Math.max(30, st.aimX - ax))
        ctx.save()
        ctx.translate(ax + 4, ay - 4)
        ctx.rotate(aimAngle)
        ctx.fillStyle = weaponRef.current === 'melee' ? '#c23636' : '#2a333c'
        ctx.fillRect(0, -3, weaponRef.current === 'rifle' ? 32 : 24, 5.5)
        // Subtle red laser sight
        if (weaponRef.current !== 'melee') {
          ctx.strokeStyle = 'rgba(230, 66, 66, 0.25)'
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.moveTo(28, 0)
          ctx.lineTo(360, 0)
          ctx.stroke()
        }
        ctx.restore()

        ctx.fillStyle = '#f8d782'
        ctx.font = '800 10px ui-monospace, monospace'
        ctx.textAlign = 'center'
        ctx.fillText(`★ ${defenders.mc?.callsign || 'ASHER'} (MC)`, ax, ay - 30)

        // Reload bar over Asher
        if (st.reloadTimer > 0) {
          const wSpec = STAND_WEAPONS[weaponRef.current]
          const frac = 1 - st.reloadTimer / Math.max(0.1, wSpec.reloadTime)
          ctx.fillStyle = 'rgba(0,0,0,0.8)'
          ctx.fillRect(ax - 22, ay - 44, 44, 5)
          ctx.fillStyle = '#f5cb75'
          ctx.fillRect(ax - 22, ay - 44, 44 * frac, 5)
        }
      }

      // 5. Fortified Sandbag & Timber Barricade (visually reflects damage!)
      {
        const hpFrac = st.barricadeHp / st.barricadeMaxHp
        ctx.fillStyle = 'rgba(0,0,0,0.5)'
        ctx.fillRect(BARRICADE_X + 6, ROAD_TOP - 2, 16, ROAD_BOTTOM - ROAD_TOP + 10)
        // Vertical timber posts
        ctx.fillStyle = '#5c3e23'
        ctx.fillRect(BARRICADE_X - 8, ROAD_TOP - 8, 12, ROAD_BOTTOM - ROAD_TOP + 12)
        // Stacked sandbags
        for (let sy = ROAD_TOP; sy < ROAD_BOTTOM; sy += 18) {
          ctx.fillStyle = hpFrac < 0.35 ? '#6e5245' : '#8f7d60'
          ctx.strokeStyle = '#3b3224'
          ctx.lineWidth = 1.4
          ctx.beginPath()
          ctx.roundRect(BARRICADE_X - 4, sy, 22, 15, 5)
          ctx.fill()
          ctx.stroke()
        }
        // Barbed wire crest
        ctx.strokeStyle = '#c8d6e2'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        for (let sy = ROAD_TOP; sy < ROAD_BOTTOM; sy += 16) {
          ctx.moveTo(BARRICADE_X + 16, sy)
          ctx.lineTo(BARRICADE_X + 22, sy + 8)
          ctx.lineTo(BARRICADE_X + 15, sy + 15)
        }
        ctx.stroke()
      }

      // 6. Side-View Zombies sorted by Y depth (classic Last Stand perspective!)
      const zSorted = [...st.zombies].sort((a, b) => a.y - b.y)
      for (const z of zSorted) {
        const stride = Math.sin(z.animPhase) * 6
        const isCrawler = z.kind === 'crawler'
        const isBrute = z.kind === 'brute'
        const isCarrier = z.kind === 'loot_carrier'
        const scale = isBrute ? 1.28 : isCrawler ? 0.85 : 1.0

        ctx.save()
        ctx.translate(z.x, z.y)

        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.45)'
        ctx.beginPath()
        ctx.ellipse(0, 3, 14 * scale, 5, 0, 0, Math.PI * 2)
        ctx.fill()

        if (isCrawler) {
          ctx.fillStyle = z.hitFlash > 0 ? '#ffffff' : '#65754e'
          ctx.fillRect(-14, -14, 28, 12)
          ctx.fillStyle = '#8fa377'
          ctx.beginPath()
          ctx.arc(-14, -12, 7, 0, Math.PI * 2)
          ctx.fill()
        } else {
          // Animated legs
          ctx.strokeStyle = '#1f262d'
          ctx.lineWidth = 4 * scale
          ctx.beginPath()
          ctx.moveTo(-2, -16 * scale)
          ctx.lineTo(-4 + stride, 2)
          ctx.moveTo(3, -16 * scale)
          ctx.lineTo(4 - stride, 2)
          ctx.stroke()

          // Golden Loot Backpack for Loot Carriers!
          if (isCarrier) {
            ctx.fillStyle = '#e5ae45'
            ctx.strokeStyle = '#33240a'
            ctx.lineWidth = 1.5
            ctx.fillRect(5, -36, 11, 18)
            ctx.strokeRect(5, -36, 11, 18)
          }

          // Torso
          ctx.fillStyle =
            z.hitFlash > 0
              ? '#ffffff'
              : isBrute
                ? '#692525'
                : z.kind === 'runner'
                  ? '#b8492a'
                  : isCarrier
                    ? '#4d6138'
                    : '#4b5944'
          ctx.fillRect(-8 * scale, -37 * scale, 16 * scale, 23 * scale)

          // Outstretched zombie arm reaching left toward barricade
          ctx.strokeStyle = '#83946c'
          ctx.lineWidth = 3.5 * scale
          ctx.beginPath()
          ctx.moveTo(-4 * scale, -31 * scale)
          ctx.lineTo(-18 * scale, -27 * scale + Math.sin(z.animPhase) * 3)
          ctx.stroke()

          // Head (Headshot hitbox zone!)
          ctx.fillStyle = z.hitFlash > 0 ? '#ffffff' : isBrute ? '#8a6868' : '#8da177'
          ctx.beginPath()
          ctx.arc(-1, -43 * scale, 8 * scale, 0, Math.PI * 2)
          ctx.fill()

          // Glowing eye
          ctx.fillStyle = isBrute ? '#ff4242' : '#ffcf56'
          ctx.fillRect(-6 * scale, -45 * scale, 2.5, 2.5)
        }

        // HP bar if damaged or Brute/Carrier
        if (z.hp < z.maxHp || isBrute || isCarrier) {
          const bw = 28 * scale
          const by = isCrawler ? -24 : -58 * scale
          ctx.fillStyle = 'rgba(0,0,0,0.8)'
          ctx.fillRect(-bw / 2, by, bw, 4)
          ctx.fillStyle = isCarrier ? '#f5cb75' : '#e04242'
          ctx.fillRect(-bw / 2, by, bw * Math.max(0, z.hp / z.maxHp), 4)
        }

        ctx.restore()
      }

      // 7. Gunfire Tracers, Particles & Floating Combat Text
      for (const tr of st.tracers) {
        ctx.strokeStyle = tr.color
        ctx.lineWidth = tr.width
        ctx.beginPath()
        ctx.moveTo(tr.x1, tr.y1)
        ctx.lineTo(tr.x2, tr.y2)
        ctx.stroke()
      }

      for (const p of st.particles) {
        ctx.globalAlpha = Math.max(0, p.life / p.maxLife)
        ctx.fillStyle = p.color
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size)
      }
      ctx.globalAlpha = 1

      for (const f of st.floats) {
        ctx.globalAlpha = Math.min(1, f.life * 1.4)
        ctx.fillStyle = f.color
        ctx.font = '800 11px ui-monospace, monospace'
        ctx.textAlign = 'center'
        ctx.fillText(f.text, f.x, f.y)
      }
      ctx.globalAlpha = 1

      // 8. Tactical Crosshair at pointer
      ctx.strokeStyle = '#f5cb75'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.arc(st.aimX, st.aimY, 12, 0, Math.PI * 2)
      ctx.moveTo(st.aimX - 18, st.aimY)
      ctx.lineTo(st.aimX - 7, st.aimY)
      ctx.moveTo(st.aimX + 7, st.aimY)
      ctx.lineTo(st.aimX + 18, st.aimY)
      ctx.moveTo(st.aimX, st.aimY - 18)
      ctx.lineTo(st.aimX, st.aimY - 7)
      ctx.moveTo(st.aimX, st.aimY + 7)
      ctx.lineTo(st.aimX, st.aimY + 18)
      ctx.stroke()

      ctx.restore()
      raf = requestAnimationFrame(stepAndRender)
    }

    raf = requestAnimationFrame(stepAndRender)
    return () => cancelAnimationFrame(raf)
  }, [waveModalOpen, phase, day, defenders])

  const updateAimFromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    stateRef.current.aimX = ((e.clientX - rect.left) / rect.width) * CANVAS_W
    stateRef.current.aimY = ((e.clientY - rect.top) / rect.height) * CANVAS_H
  }

  const handleSearchCache = (cacheId: string) => {
    if (searchesLeft <= 0) return
    const target = caches.find((c) => c.id === cacheId)
    if (!target || target.searched) return

    const gain: Partial<ResourceBundle> =
      target.category === 'ARMORY'
        ? { ammo: 10 + Math.floor(Math.random() * 8), scrap: 4 }
        : target.category === 'MEDICAL'
          ? { meds: 2 + Math.floor(Math.random() * 2), bandages: 4 + Math.floor(Math.random() * 3) }
          : target.category === 'HARDWARE'
            ? { scrap: 6 + Math.floor(Math.random() * 5), nails: 6, wood: 5 }
            : { food: 5 + Math.floor(Math.random() * 4), water: 4 + Math.floor(Math.random() * 3), wood: 3 }

    const rolledItem = rollSpecialPoiItem(target.category, day, `Last Stand — ${target.title}`, 0.92)
    const spec = rolledItem ? ITEM_CATALOG[rolledItem.specId] : undefined

    setBankedLoot((prev) => {
      const next = { ...prev }
      for (const [k, v] of Object.entries(gain) as Array<[ResourceKey, number]>) {
        next[k] = (next[k] || 0) + v
      }
      return next
    })
    if (rolledItem) {
      setBankedItems((prev) => [rolledItem, ...prev])
    }

    const resStr = (Object.entries(gain) as Array<[ResourceKey, number]>)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `+${v} ${RESOURCE_META[k].short}`)
      .join(', ')

    setCaches((prev) =>
      prev.map((c) =>
        c.id === cacheId
          ? { ...c, searched: true, resultSummary: resStr, foundItemName: spec?.name }
          : c,
      ),
    )
    setSearchesLeft((n) => Math.max(0, n - 1))
  }

  const handleStashAndExit = () => {
    const st = stateRef.current
    const dmgPct = Math.round(((st.barricadeMaxHp - st.barricadeHp) / st.barricadeMaxHp) * 100)
    claimWaveLoot({
      loot: bankedLoot,
      items: bankedItems,
      kills: st.kills,
      repelledHorde: phase === 'looting' && (waveMode === 'horde' || horde.active || horde.incoming),
      barricadeDamagePct: dmgPct,
      ammoSpent: st.ammoSpent,
      waveLabel: waveMode === 'horde' ? `Horde Wave ${Math.max(1, horde.waveNumber)}` : `Highway 193 Loot Wave`,
    })
  }

  if (!waveModalOpen) return null

  return (
    <div
      id="last-stand-wave-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-2 backdrop-blur-xs sm:p-4"
    >
      <div className="surface-panel flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border-[#d49a3a]/40">
        {/* C&C / Last Stand Top Bar */}
        <div className="cnc-header flex items-center justify-between gap-2 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <Swords className="h-4 w-4 text-[#e04242]" />
            <div>
              <h2 className="font-tactical text-xs font-extrabold tracking-wider text-[#f5cb75] sm:text-sm">
                THE LAST STAND // 2D BARRICADE {waveMode === 'horde' ? 'HORDE DEFENSE' : 'LOOT WAVE'}
              </h2>
              <p className="text-[10px] text-[#8ea0b0]">
                {phase === 'combat'
                  ? 'Tap / drag on the street to aim & fire · Aim high for HEADSHOTS · Drop golden-pack carriers for bonus loot crates!'
                  : phase === 'looting'
                    ? 'Wave cleared! Scavenge street caches below before returning to the Compound.'
                    : 'Barricade breached! Fall back to the Compound.'}
              </p>
            </div>
          </div>
          <button
            id="close-last-stand-btn"
            type="button"
            onClick={() => setWaveModalOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1c242c] text-[#98a6b3] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* PHASE 1: LIVE 2D SIDE-VIEW BARRICADE COMBAT */}
        {phase === 'combat' && (
          <div className="flex flex-1 flex-col overflow-y-auto p-2.5 sm:p-3">
            {/* Telemetry Strip */}
            <div className="mb-2 grid grid-cols-4 gap-1.5 text-center">
              <div className="surface-inset rounded-lg px-2 py-1">
                <div className="font-tactical flex items-center justify-center gap-1 text-[9px] text-[#8ea0b0]">
                  <Shield className="h-3 w-3 text-[#779c4c]" /> BARRICADE
                </div>
                <div className="font-tactical text-xs font-bold text-[#c2ee8e]">
                  {hudState.barricadeHp}/{hudState.barricadeMaxHp}
                </div>
              </div>
              <div className="surface-inset rounded-lg px-2 py-1">
                <div className="font-tactical flex items-center justify-center gap-1 text-[9px] text-[#8ea0b0]">
                  <Skull className="h-3 w-3 text-[#e04242]" /> HOSTILES LEFT
                </div>
                <div className="font-tactical text-xs font-bold text-[#ff9999]">
                  {hudState.remaining}/{hudState.totalWave}
                </div>
              </div>
              <div className="surface-inset rounded-lg px-2 py-1">
                <div className="font-tactical flex items-center justify-center gap-1 text-[9px] text-[#8ea0b0]">
                  <Crosshair className="h-3 w-3 text-[#f0ba59]" /> MAG
                </div>
                <div className="font-tactical text-xs font-bold text-[#f5cb75]">
                  {selectedWeapon === 'melee'
                    ? '∞'
                    : hudState.reloading
                      ? 'RELOAD...'
                      : `${hudState.mag}/${hudState.magSize}`}
                </div>
              </div>
              <div className="surface-inset rounded-lg px-2 py-1">
                <div className="font-tactical flex items-center justify-center gap-1 text-[9px] text-[#8ea0b0]">
                  <Package className="h-3 w-3 text-[#f0ba59]" /> KILLS / CRATES
                </div>
                <div className="font-tactical text-xs font-bold text-[#eef3f7]">
                  {hudState.kills} · +{hudState.bonusCrates}
                </div>
              </div>
            </div>

            {/* 2D Side-View Action Canvas */}
            <div className="relative overflow-hidden rounded-lg border border-[#32404e] bg-[#080b0e]">
              <canvas
                id="last-stand-canvas"
                ref={canvasRef}
                width={CANVAS_W}
                height={CANVAS_H}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  updateAimFromPointer(e)
                  stateRef.current.firing = true
                }}
                onPointerMove={(e) => updateAimFromPointer(e)}
                onPointerUp={() => {
                  stateRef.current.firing = false
                }}
                onPointerCancel={() => {
                  stateRef.current.firing = false
                }}
                className="tactical-canvas aspect-[86/40] w-full cursor-crosshair"
              />
            </div>

            {/* Weapon Hotbar + Tactical Abilities */}
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(['melee', 'pistol', 'shotgun', 'rifle'] as StandWeaponKey[]).map((wk, idx) => {
                  const spec = STAND_WEAPONS[wk]
                  const active = selectedWeapon === wk
                  return (
                    <button
                      key={wk}
                      type="button"
                      onClick={() => selectWeapon(wk)}
                      className={`font-tactical min-h-9 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition active:scale-95 ${
                        active
                          ? 'border-[#f5cb75] bg-[#d49a3a] text-[#0e1318]'
                          : 'border-[#2f3c49] bg-[#161e26] text-[#c7d3de] hover:bg-[#202b36]'
                      }`}
                    >
                      [{idx + 1}] {spec.short}
                    </button>
                  )
                })}
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={triggerReload}
                  className="font-tactical flex min-h-9 items-center gap-1 rounded-lg border border-[#3a4a5a] bg-[#161f28] px-2.5 text-[11px] font-bold text-[#d7e2ec] hover:bg-[#22303d]"
                >
                  <RotateCw className="h-3.5 w-3.5" /> Reload (R)
                </button>
                <button
                  id="last-stand-frag-btn"
                  type="button"
                  disabled={hudState.grenades <= 0}
                  onClick={throwGrenade}
                  className="font-tactical flex min-h-9 items-center gap-1 rounded-lg border border-[#cc3636]/70 bg-[#2e1313] px-2.5 text-[11px] font-bold text-[#ffaaaa] hover:bg-[#401a1a] disabled:opacity-40"
                >
                  <Flame className="h-3.5 w-3.5" /> Frag ({hudState.grenades})
                </button>
                <button
                  type="button"
                  disabled={hudState.repairCd > 0}
                  onClick={repairBarricade}
                  className="font-tactical flex min-h-9 items-center gap-1 rounded-lg border border-[#6f8c4a]/70 bg-[#1a2916] px-2.5 text-[11px] font-bold text-[#b9e887] hover:bg-[#23381d] disabled:opacity-40"
                >
                  <Hammer className="h-3.5 w-3.5" />{' '}
                  {hudState.repairCd > 0 ? `Patch (${hudState.repairCd}s)` : 'Patch Wall'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* PHASE 2: CLASSIC "THE LAST STAND" POST-WAVE STREET LOOTING PHASE */}
        {phase === 'looting' && (
          <div id="last-stand-loot-phase" className="flex-1 overflow-y-auto p-4">
            <div className="rounded-xl border border-[#6f8c4a]/60 bg-[#142013] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#c2ee8e]">
                    <Sparkles className="h-4 w-4 text-[#f5cb75]" />
                    WAVE CLEARED! ({hudState.kills} INFECTED ELIMINATED)
                  </h3>
                  <p className="mt-0.5 text-xs text-[#a9c2a0]">
                    Before the next pack drifts down Highway 193, search up to{' '}
                    <strong className="text-[#f5cb75]">{searchesLeft}</strong> street cache(s) for supplies and DayZ/PZ gear.
                  </p>
                </div>
                <span className="font-tactical rounded-lg border border-[#d49a3a]/60 bg-[#261e10] px-3 py-1.5 text-xs font-bold text-[#f5cb75]">
                  SEARCHES LEFT: {searchesLeft}
                </span>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {caches.map((cache) => (
                <button
                  key={cache.id}
                  id={cache.id}
                  type="button"
                  disabled={cache.searched || searchesLeft <= 0}
                  onClick={() => handleSearchCache(cache.id)}
                  className={`rounded-xl border p-3 text-left transition ${
                    cache.searched
                      ? 'border-[#6f8c4a]/50 bg-[#131d13]'
                      : searchesLeft > 0
                        ? 'border-[#334252] bg-[#141c24] hover:border-[#d49a3a] hover:bg-[#1e221b] active:scale-[0.99]'
                        : 'border-[#232d37] bg-[#10151b] opacity-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#eef3f7]">{cache.title}</span>
                    <span className="font-tactical rounded bg-[#1d2731] px-1.5 py-0.5 text-[9px] font-bold text-[#f0ba59]">
                      {cache.searched ? 'LOOTED' : cache.category}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#8ea0b0]">{cache.subtitle}</p>
                  {cache.searched && (
                    <div className="font-tactical mt-2 rounded bg-[#0c120d] px-2 py-1 text-[10px] text-[#b4e882]">
                      {cache.resultSummary}
                      {cache.foundItemName ? ` · ★ ${cache.foundItemName}` : ''}
                    </div>
                  )}
                </button>
              ))}
            </div>

            {/* Banked Haul Summary */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2d3a47] bg-[#10151b] p-3">
              <div className="text-xs text-[#b8c6d4]">
                <strong className="text-[#eef3f7]">Recovered Special Gear:</strong>{' '}
                {bankedItems.length > 0
                  ? bankedItems
                      .map((it) => ITEM_CATALOG[it.specId]?.name)
                      .filter(Boolean)
                      .join(', ')
                  : 'Search caches above to pull firearms, tools & keepsakes!'}
              </div>
              <button
                id="last-stand-stash-btn"
                type="button"
                onClick={handleStashAndExit}
                className="font-tactical min-h-10 rounded-lg bg-[#6f8c4a] px-4 text-xs font-extrabold text-[#0c1109] hover:bg-[#82a358] active:scale-95"
              >
                Stash Loot & Return to Compound
              </button>
            </div>
          </div>
        )}

        {/* DEFEAT FALLBACK */}
        {phase === 'defeated' && (
          <div className="p-6 text-center">
            <h3 className="text-base font-extrabold text-[#ff8a8a]">
              BARRICADE BREACHED — TACTICAL RETREAT
            </h3>
            <p className="mt-1.5 text-xs text-[#9aa8b5]">
              Asher and the squad dropped {hudState.kills} infected before falling back behind the inner shelter doors. Repair your perimeter walls and stock up on ammo!
            </p>
            <button
              type="button"
              onClick={handleStashAndExit}
              className="mt-4 rounded-lg bg-[#d49a3a] px-5 py-2.5 text-xs font-bold text-[#101419]"
            >
              Fall Back to Compound
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
