import {
  CHILD_GROWTH_RATES,
  COMPOUND_SIZE,
  STRUCTURE_SPECS,
  WEAPON_SPECS,
} from '../data/constants'
import { ITEM_CATALOG, rollSpecialPoiItem } from '../data/items'
import type {
  ActiveRaid,
  CombatTracer,
  CompoundTile,
  GameSettings,
  HordeState,
  InventoryItem,
  LogEntry,
  MapSector,
  Pawn,
  ResourceBundle,
  StorytellerState,
  ZombieEntity,
} from '../types/game'
import { createRaidEncounter, pickAutoResolveChoice, resolveRaidChoice } from './raidEngine'
import {
  addPawnMemory,
  adjustRelationshipPair,
  decayPawnMemories,
  evaluatePrivateShelterRoom,
  findPartnerOf,
} from './relationships'
import { evaluateStorytellerEvent } from './storyteller'

export function formatGameTime(minuteOfDay: number): string {
  const m = Math.floor(minuteOfDay) % 1440
  const hh = Math.floor(m / 60)
  const mm = m % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export function getDayPhase(minuteOfDay: number): 'DAWN' | 'DAY' | 'DUSK' | 'NIGHT' {
  const h = (minuteOfDay % 1440) / 60
  if (h >= 5 && h < 7.5) return 'DAWN'
  if (h >= 7.5 && h < 18.5) return 'DAY'
  if (h >= 18.5 && h < 21) return 'DUSK'
  return 'NIGHT'
}

export interface SimulationTickInput {
  dtSeconds: number
  day: number
  minuteOfDay: number
  sector: MapSector
  resources: ResourceBundle
  pawns: Pawn[]
  grid: CompoundTile[]
  zombies: ZombieEntity[]
  tracers: CombatTracer[]
  activeRaid: ActiveRaid | null
  horde: HordeState
  storyteller: StorytellerState
  settings: GameSettings
}

export interface SimulationTickOutput {
  day: number
  minuteOfDay: number
  sector: MapSector
  resources: ResourceBundle
  pawns: Pawn[]
  grid: CompoundTile[]
  zombies: ZombieEntity[]
  tracers: CombatTracer[]
  activeRaid: ActiveRaid | null
  horde: HordeState
  storyteller: StorytellerState
  newLogs: LogEntry[]
  zombiesKilledDelta: number
  structuresBuiltDelta: number
  raidCompleted: boolean
  rescuedCountDelta: number
  collectedItemsDelta: InventoryItem[]
}

function makeLog(
  day: number,
  minuteOfDay: number,
  category: LogEntry['category'],
  text: string,
): LogEntry {
  return {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    day,
    timeStr: formatGameTime(minuteOfDay),
    category,
    text,
  }
}

function tileAt(grid: CompoundTile[], x: number, y: number): CompoundTile | undefined {
  const tx = Math.floor(x)
  const ty = Math.floor(y)
  if (tx < 0 || ty < 0 || tx >= COMPOUND_SIZE || ty >= COMPOUND_SIZE) return undefined
  return grid[ty * COMPOUND_SIZE + tx]
}

function moveTowards(
  x: number,
  y: number,
  tx: number,
  ty: number,
  step: number,
): { x: number; y: number; arrived: boolean } {
  const dx = tx - x
  const dy = ty - y
  const dist = Math.hypot(dx, dy)
  if (dist <= step || dist < 0.05) {
    return { x: tx, y: ty, arrived: true }
  }
  return {
    x: x + (dx / dist) * step,
    y: y + (dy / dist) * step,
    arrived: false,
  }
}

function spawnHordeZombie(wave: number): ZombieEntity {
  const edge = Math.floor(Math.random() * 4)
  let x = 0.5
  let y = 0.5
  if (edge === 0) {
    x = 1 + Math.random() * (COMPOUND_SIZE - 2)
    y = 0.4
  } else if (edge === 1) {
    x = COMPOUND_SIZE - 0.4
    y = 1 + Math.random() * (COMPOUND_SIZE - 2)
  } else if (edge === 2) {
    x = 1 + Math.random() * (COMPOUND_SIZE - 2)
    y = COMPOUND_SIZE - 0.4
  } else {
    x = 0.4
    y = 1 + Math.random() * (COMPOUND_SIZE - 2)
  }

  const roll = Math.random()
  const isBrute = wave >= 2 && roll > 0.85
  const isRunner = roll < 0.25
  const kind = isBrute ? 'brute' : isRunner ? 'runner' : 'walker'
  const maxHp = isBrute ? 150 + wave * 15 : isRunner ? 55 + wave * 5 : 80 + wave * 8

  return {
    id: `z-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    x,
    y,
    hp: maxHp,
    maxHp,
    speed: isRunner ? 2.15 : isBrute ? 0.95 : 1.3,
    damage: isBrute ? 20 : isRunner ? 9 : 12,
    kind,
    attackCooldown: 0,
  }
}

export function stepSimulation(input: SimulationTickInput): SimulationTickOutput {
  const dt = input.dtSeconds
  // 1 real second at 1x speed = 8 in-game minutes
  const gameMinutesDelta = dt * 8
  const gameHoursDelta = gameMinutesDelta / 60
  let minuteOfDay = input.minuteOfDay + gameMinutesDelta
  let day = input.day
  const newLogs: LogEntry[] = []

  const sector: MapSector = {
    ...input.sector,
    dangerZones: input.sector.dangerZones.map((z) => ({ ...z })),
    pois: input.sector.pois.map((p) => ({ ...p })),
  }
  const resources: ResourceBundle = { ...input.resources }
  const pawns: Pawn[] = input.pawns.map((p) => ({
    ...p,
    relationships: { ...p.relationships },
    memories: [...p.memories],
  }))
  const grid: CompoundTile[] = input.grid.map((t) => ({ ...t }))
  let zombies: ZombieEntity[] = input.zombies.map((z) => ({ ...z }))
  let tracers: CombatTracer[] = input.tracers
    .map((tr) => ({ ...tr, ttl: tr.ttl - dt }))
    .filter((tr) => tr.ttl > 0)
  let activeRaid: ActiveRaid | null = input.activeRaid ? { ...input.activeRaid } : null
  const horde: HordeState = { ...input.horde }
  const storyteller: StorytellerState = {
    ...input.storyteller,
    eventCooldowns: { ...input.storyteller.eventCooldowns },
  }

  let zombiesKilledDelta = 0
  let structuresBuiltDelta = 0
  let raidCompleted = false
  let rescuedCountDelta = 0
  const collectedItemsDelta: InventoryItem[] = []

  // Day Rollover: Horde threat creep, dependent growth, & natural family progress
  if (minuteOfDay >= 1440) {
    minuteOfDay -= 1440
    day += 1
    newLogs.push(
      makeLog(day, minuteOfDay, 'system', `Dawn of Day ${day}. Colony perimeter report updated.`),
    )
    horde.threat = Math.min(100, horde.threat + 18)

    const rateSpec = CHILD_GROWTH_RATES[input.settings.childGrowthRate]

    // Dependent child maturation progression
    for (const p of pawns) {
      if (p.isDependent && p.hp > 0) {
        p.growthProgress = (p.growthProgress ?? 0) + rateSpec.progressPerDay
        if (p.growthProgress >= 100) {
          p.isDependent = false
          p.age = Math.max(16, p.age + 10)
          p.maxHp = 95
          p.hp = 95
          p.skills = {
            scavenge: 4,
            combat: 3,
            build: 4,
            medical: 3,
            farm: 5,
          }
          p.jobs = {
            scavenge: true,
            farm: true,
            cook: true,
            build: true,
            guard: false,
            craft: true,
            heal: false,
          }
          p.currentTaskLabel = 'Ready for junior duties'
          addPawnMemory(p, {
            day,
            label: 'Came of age as a junior scout & worker',
            moodDelta: 12,
            remainingHours: 72,
            maxHours: 72,
            tag: 'hope',
          })
          newLogs.push(
            makeLog(
              day,
              minuteOfDay,
              'narrative',
              `${p.name} has come of age and transitioned into a full junior worker & scout!`,
            ),
          )
        }
      }
    }

    // Track consecutive stable days for couples with familyGrowthAllowed enabled
    const hasPrivateDoubleBed = grid.some((t) => {
      if (t.structure !== 'double_bed' || t.hp <= 0) return false
      const room = evaluatePrivateShelterRoom(grid, t.x, t.y)
      return room.enclosed && room.otherBedsInRoom === 0
    })
    const stableSupplies = resources.food >= 10 && resources.water >= 10
    const seenCouples = new Set<string>()
    for (const p of pawns) {
      if (p.isDependent || p.hp <= 0 || seenCouples.has(p.id)) continue
      const partner = findPartnerOf(p, pawns)
      if (!partner || partner.isDependent || partner.hp <= 0) continue
      seenCouples.add(p.id)
      seenCouples.add(partner.id)

      if (
        p.familyGrowthAllowed &&
        partner.familyGrowthAllowed &&
        hasPrivateDoubleBed &&
        stableSupplies &&
        p.morale > 70 &&
        partner.morale > 70
      ) {
        p.familyProgressDays = (p.familyProgressDays ?? 0) + 1
        partner.familyProgressDays = p.familyProgressDays
      } else if (!p.familyGrowthAllowed || !partner.familyGrowthAllowed) {
        p.familyProgressDays = 0
        partner.familyProgressDays = 0
      }
    }
  }

  // Slow ambient danger zone cooling
  for (const dz of sector.dangerZones) {
    if (dz.intensity > dz.baseIntensity) {
      dz.intensity = Math.max(dz.baseIntensity, dz.intensity - dt * 0.0025)
    }
  }

  // Passive growth for planters & rain collectors
  for (const tile of grid) {
    if (tile.structure === 'planter' && tile.hp > 0) {
      tile.growth = Math.min(100, (tile.growth ?? 0) + dt * 1.1)
    } else if (tile.structure === 'rain_collector' && tile.hp > 0) {
      tile.growth = Math.min(100, (tile.growth ?? 0) + dt * 1.6)
    }
  }

  // Horde threat accumulation & wave lifecycle
  const isNight = getDayPhase(minuteOfDay) === 'NIGHT'
  if (!horde.active && !horde.incoming) {
    horde.threat = Math.min(100, horde.threat + dt * (isNight ? 0.34 : 0.14))

    if (horde.threat >= 100) {
      const hottest =
        [...sector.dangerZones].sort((a, b) => b.intensity - a.intensity)[0] || {
          x: 350,
          y: 350,
          label: 'Outer Sector',
        }
      horde.incoming = true
      horde.etaMinutes = 55
      horde.originX = hottest.x
      horde.originY = hottest.y
      horde.originLabel = hottest.label || 'Crimson Zone'
      horde.waveNumber += 1
      horde.totalInWave = Math.min(24, 5 + horde.waveNumber * 3 + Math.floor(day * 0.7))
      horde.remainingToSpawn = horde.totalInWave
      newLogs.push(
        makeLog(
          day,
          minuteOfDay,
          'horde',
          `HORDE ALERT: ${horde.totalInWave} infected migrating from ${horde.originLabel}! ETA ~55m. Man the walls!`,
        ),
      )
    }
  } else if (horde.incoming) {
    horde.etaMinutes = Math.max(0, horde.etaMinutes - gameMinutesDelta)
    if (horde.etaMinutes <= 0) {
      horde.incoming = false
      horde.active = true
      horde.lastHordeDay = day
      newLogs.push(
        makeLog(
          day,
          minuteOfDay,
          'horde',
          `PERIMETER BREACH: Wave ${horde.waveNumber} (${horde.totalInWave} infected) hitting the compound now!`,
        ),
      )
    }
  } else if (horde.active) {
    if (horde.remainingToSpawn > 0 && Math.random() < dt * 0.85) {
      zombies.push(spawnHordeZombie(horde.waveNumber))
      horde.remainingToSpawn -= 1
    }
    if (horde.remainingToSpawn === 0 && zombies.length === 0) {
      horde.active = false
      horde.threat = 12
      newLogs.push(
        makeLog(
          day,
          minuteOfDay,
          'horde',
          `Wave ${horde.waveNumber} repelled! Defenders bonded over holding the perimeter.`,
        ),
      )
      // Defenders who stood together gain mutual trust & affinity
      const defenders = pawns.filter(
        (p) => !p.isDependent && p.hp > 0 && p.status !== 'on_raid',
      )
      for (let i = 0; i < defenders.length; i++) {
        defenders[i].morale = Math.min(100, defenders[i].morale + 8)
        for (let j = i + 1; j < defenders.length; j++) {
          adjustRelationshipPair(defenders[i], defenders[j], 5, 8)
        }
      }
    }
  }

  // Active Overworld Raid transit & optional auto-resolve
  if (activeRaid) {
    if (activeRaid.phase === 'outbound') {
      activeRaid.progress = Math.min(
        1,
        activeRaid.progress + gameMinutesDelta / Math.max(15, activeRaid.travelDuration),
      )
      if (activeRaid.progress >= 1) {
        const poi = sector.pois.find((p) => p.id === activeRaid!.poiId)
        const squad = pawns.filter((p) => activeRaid!.pawnIds.includes(p.id))
        if (poi) {
          activeRaid.phase = 'encounter'
          activeRaid.encounter = createRaidEncounter(poi, squad, activeRaid)
          newLogs.push(
            makeLog(
              day,
              minuteOfDay,
              'raid',
              `Squad arrived at ${poi.name}. Tactical encounter ready!`,
            ),
          )
        } else {
          activeRaid.phase = 'returning'
          activeRaid.progress = 0
        }
      }
    } else if (
      activeRaid.phase === 'encounter' &&
      activeRaid.autoResolve &&
      activeRaid.encounter &&
      !activeRaid.encounter.finished
    ) {
      const poiIdx = sector.pois.findIndex((p) => p.id === activeRaid!.poiId)
      if (poiIdx >= 0 && Math.random() < dt * 0.9) {
        const poi = sector.pois[poiIdx]
        const squad = pawns.filter((p) => activeRaid!.pawnIds.includes(p.id))
        const choiceId = pickAutoResolveChoice(activeRaid.encounter)
        const outcome = resolveRaidChoice(choiceId, activeRaid, poi, squad, day)
        activeRaid.encounter = outcome.encounter
        activeRaid.ammoAllocated = Math.max(0, activeRaid.ammoAllocated - outcome.ammoUsed)
        activeRaid.medkits = Math.max(0, activeRaid.medkits - outcome.medkitsUsed)
        activeRaid.noiseGenerated += outcome.noiseAdded
        zombiesKilledDelta += outcome.zombiesKilled
        if (outcome.rescuedSurvivor) rescuedCountDelta += 1
        for (const [k, v] of Object.entries(outcome.lootGained)) {
          const rk = k as keyof ResourceBundle
          activeRaid.collectedLoot[rk] = (activeRaid.collectedLoot[rk] || 0) + (v || 0)
        }
        for (const up of outcome.updatedPawns) {
          const idx = pawns.findIndex((p) => p.id === up.id)
          if (idx >= 0) pawns[idx] = up
        }
        const totalLeft = Object.values(outcome.remainingPoiLoot).reduce(
          (a, b) => a + (b || 0),
          0,
        )
        sector.pois[poiIdx] = {
          ...poi,
          lootRemaining: outcome.remainingPoiLoot,
          status: totalLeft <= 1 ? 'CLEARED' : 'PARTIAL',
          hasTrappedSurvivor: outcome.rescuedSurvivor ? false : poi.hasTrappedSurvivor,
        }
        if (outcome.encounter.finished) {
          if (!activeRaid.collectedItems || activeRaid.collectedItems.length === 0) {
            const rolled = rollSpecialPoiItem(poi.category, day, poi.name, 0.72)
            if (rolled) {
              activeRaid.collectedItems = [...(activeRaid.collectedItems || []), rolled]
            }
          }
          activeRaid.phase = 'returning'
          activeRaid.progress = 0
        }
      }
    } else if (activeRaid.phase === 'returning') {
      activeRaid.progress = Math.min(
        1,
        activeRaid.progress + gameMinutesDelta / Math.max(15, activeRaid.travelDuration),
      )
      if (activeRaid.progress >= 1) {
        for (const [k, v] of Object.entries(activeRaid.collectedLoot)) {
          const rk = k as keyof ResourceBundle
          resources[rk] = (resources[rk] || 0) + (v || 0)
        }
        resources.ammo += activeRaid.ammoAllocated
        resources.meds += activeRaid.medkits

        const hauledItems = [...(activeRaid.collectedItems || [])]
        if (hauledItems.length === 0 && Object.values(activeRaid.collectedLoot).some((v) => (v || 0) > 0)) {
          const bonusItem = rollSpecialPoiItem(activeRaid.category, day, activeRaid.poiName, 0.55)
          if (bonusItem) hauledItems.push(bonusItem)
        }
        if (hauledItems.length > 0) {
          collectedItemsDelta.push(...hauledItems)
        }

        const noiseImpact = Math.min(34, Math.round(activeRaid.noiseGenerated * 0.35))
        horde.threat = Math.min(100, horde.threat + noiseImpact)
        for (const dz of sector.dangerZones) {
          const d = Math.hypot(dz.x - activeRaid.targetX, dz.y - activeRaid.targetY)
          if (d < dz.radius * 1.45) {
            dz.intensity = Math.min(1, dz.intensity + activeRaid.noiseGenerated * 0.0035)
          }
        }

        for (const p of pawns) {
          if (activeRaid.pawnIds.includes(p.id)) {
            p.status = p.hp <= 0 ? 'downed' : 'idle'
            p.currentTaskLabel = 'Returned from raid'
            p.x = 11.5 + (Math.random() - 0.5) * 1.4
            p.y = 16.5 + (Math.random() - 0.5) * 1.0
            p.targetX = p.x
            p.targetY = p.y
          }
        }

        const poiIdx = sector.pois.findIndex((p) => p.id === activeRaid!.poiId)
        if (poiIdx >= 0) {
          sector.pois[poiIdx].timesRaided += 1
        }

        const specialNames = hauledItems
          .map((it) => ITEM_CATALOG[it.specId]?.name)
          .filter(Boolean)
          .join(', ')

        newLogs.push(
          makeLog(
            day,
            minuteOfDay,
            'raid',
            `Squad returned from ${activeRaid.poiName}! Supplies unloaded${specialNames ? ` + Gear/Keepsake: ${specialNames}` : ''} (+${noiseImpact}% horde threat from raid noise).`,
          ),
        )
        activeRaid = null
        raidCompleted = true
      }
    }
  }

  // Compound infrastructure lists
  const singleBeds = grid.filter((t) => t.structure === 'bed' && t.hp > 0)
  const doubleBeds = grid.filter((t) => t.structure === 'double_bed' && t.hp > 0)
  const allBeds = [...singleBeds, ...doubleBeds]
  const blueprints = grid.filter((t) => t.blueprint !== undefined)
  const damagedTiles = grid.filter(
    (t) => t.structure !== 'none' && t.hp < t.maxHp && t.hp > 0,
  )
  const readyFarms = grid.filter(
    (t) =>
      (t.structure === 'planter' || t.structure === 'rain_collector') &&
      (t.growth ?? 0) >= 85 &&
      t.hp > 0,
  )
  const workbenches = grid.filter((t) => t.structure === 'workbench' && t.hp > 0)
  const stoves = grid.filter((t) => t.structure === 'campfire' && t.hp > 0)
  const towers = grid.filter((t) => t.structure === 'watchtower' && t.hp > 0)
  const stockpiles = grid.filter((t) => t.structure === 'stockpile')

  // Colony-wide Hope & Protector aura checks
  const hasDependentChild = pawns.some((p) => p.isDependent && p.hp > 0)
  const hasProtectorOnSite = pawns.some(
    (p) => p.traits.includes('protector') && p.hp > 0 && p.status !== 'on_raid',
  )

  // Compound Pawn needs, memories, Lover's Embrace, AI jobs, & base defense
  for (let i = 0; i < pawns.length; i++) {
    const p = pawns[i]
    const memMoodOffset = decayPawnMemories(p, gameHoursDelta)

    if (p.status === 'on_raid') continue

    // Needs tick (dependents eat lighter rations)
    const hungerRate = p.isDependent ? 0.15 : 0.42
    p.hunger = Math.min(100, p.hunger + dt * hungerRate)
    if (p.status !== 'resting') {
      p.fatigue = Math.min(100, p.fatigue + dt * (p.isDependent ? 0.25 : 0.35))
    }
    p.attackCooldown = Math.max(0, p.attackCooldown - dt)

    // Gentle morale equilibrium influenced by memories, dependents' Hope, & Asher's Protector aura
    const baseTargetMorale =
      68 +
      memMoodOffset +
      (hasDependentChild ? 5 : 0) +
      (hasProtectorOnSite && !p.traits.includes('protector') ? 5 : 0) -
      (p.traits.includes('haunted') ? 6 : 0) -
      (p.hunger > 70 ? 14 : 0)
    const clampedTarget = Math.max(10, Math.min(100, baseTargetMorale))
    const driftRate = p.traits.includes('paranoid') ? 0.18 : 0.35
    p.morale += Math.sign(clampedTarget - p.morale) * Math.min(Math.abs(clampedTarget - p.morale), dt * driftRate)

    // Auto-eat/drink when hungry
    if (p.hunger >= 68) {
      if (resources.food > 0) {
        resources.food -= p.isDependent ? 0.5 : 1
        p.hunger = Math.max(0, p.hunger - 48)
        p.morale = Math.min(100, p.morale + 3)
      }
      if (resources.water > 0) {
        resources.water -= p.isDependent ? 0.5 : 1
        p.hunger = Math.max(0, p.hunger - 12)
      }
    }
    if (p.hunger >= 95) {
      p.hp = Math.max(1, p.hp - dt * 1.2)
      p.morale = Math.max(5, p.morale - dt * 1.2)
    }

    if (p.hp <= 0) {
      p.status = 'downed'
      p.currentTaskLabel = 'Downed — needs medical aid'
      continue
    }

    const speed = 2.6 * (p.traits.includes('fleetfoot') ? 1.2 : 1)
    const handyMult = p.traits.includes('handy') ? 1.35 : 1

    // Dependent child behavior: stay safe inside shelter, never fight
    if (p.isDependent) {
      p.status = p.fatigue > 65 ? 'resting' : 'idle'
      const mv = moveTowards(p.x, p.y, p.targetX, p.targetY, speed * 0.55 * dt)
      p.x = mv.x
      p.y = mv.y
      if (p.fatigue > 65) {
        p.fatigue = Math.max(0, p.fatigue - dt * 4.5)
        p.currentTaskLabel = 'Napping inside shelter'
      } else {
        p.currentTaskLabel = `Playing safely (${Math.round(p.growthProgress ?? 0)}% grown)`
        if (mv.arrived && Math.random() < dt * 0.35) {
          p.targetX = 10.5 + Math.random() * 4.2
          p.targetY = 10.5 + Math.random() * 3.2
        }
      }
      continue
    }

    // 1. COMBAT DEFENSE whenever zombies are present on the compound grid
    if (zombies.length > 0 && (p.jobs.guard || p.weapon !== 'crowbar' || horde.active)) {
      const weapon = WEAPON_SPECS[p.weapon]
      const onTower = tileAt(grid, p.x, p.y)?.structure === 'watchtower'
      const effectiveRange =
        weapon.range +
        (onTower ? 3 : 0) +
        (p.traits.includes('paranoid') ? 2 : 0) +
        (p.traits.includes('sharp_eyed') ? 2 : 0)

      let nearest: ZombieEntity | null = null
      let nearestDist = Infinity
      for (const z of zombies) {
        if (z.hp <= 0) continue
        const d = Math.hypot(z.x - p.x, z.y - p.y)
        if (d < nearestDist) {
          nearestDist = d
          nearest = z
        }
      }

      if (nearest) {
        p.status = 'guarding'
        p.currentTaskLabel = `Engaging ${nearest.kind}`

        if (weapon.usesAmmo && !onTower && towers.length > 0 && nearestDist > effectiveRange) {
          const tower = towers[i % towers.length]
          const mv = moveTowards(p.x, p.y, tower.x + 0.5, tower.y + 0.5, speed * dt)
          p.x = mv.x
          p.y = mv.y
        } else if (nearestDist > effectiveRange * 0.9) {
          const mv = moveTowards(p.x, p.y, nearest.x, nearest.y, speed * dt)
          p.x = mv.x
          p.y = mv.y
        }

        if (nearestDist <= effectiveRange && p.attackCooldown <= 0) {
          const canShoot = !weapon.usesAmmo || resources.ammo > 0
          const actualDmgBase = canShoot ? weapon.damage : WEAPON_SPECS.crowbar.damage
          const skillBonus = 1 + p.skills.combat * 0.07
          const traitBonus =
            weapon.usesAmmo && p.traits.includes('marksman') ? 1.25 : 1
          const protectorBonus = hasProtectorOnSite ? 1.12 : 1
          const towerBonus = onTower ? 1.25 : 1
          const dmg = Math.round(
            actualDmgBase * skillBonus * traitBonus * towerBonus * protectorBonus,
          )

          if (weapon.usesAmmo && canShoot) {
            resources.ammo = Math.max(0, resources.ammo - 1)
          }

          nearest.hp -= dmg
          p.attackCooldown = weapon.cooldown
          tracers.push({
            id: `tr-${Date.now()}-${Math.random()}`,
            x1: p.x,
            y1: p.y,
            x2: nearest.x,
            y2: nearest.y,
            ttl: 0.22,
            color: canShoot && weapon.usesAmmo ? '#f3b749' : '#9fb4c7',
          })

          if (nearest.hp <= 0) {
            zombiesKilledDelta += 1
          }
        }
        continue
      }
    }

    // 2. REST (Partners prefer Double Beds; enables Lover's Embrace at night/rest)
    const partner = findPartnerOf(p, pawns)
    const wantsRest =
      p.fatigue >= 72 ||
      (isNight && p.fatigue >= 36 && (!p.jobs.guard || (partner !== null && doubleBeds.length > 0)))

    if (wantsRest && allBeds.length > 0) {
      const assignedBed =
        partner && doubleBeds.length > 0
          ? doubleBeds[0]
          : singleBeds.length > 0
            ? singleBeds[i % singleBeds.length]
            : allBeds[i % allBeds.length]
      p.status = 'resting'
      const mv = moveTowards(p.x, p.y, assignedBed.x + 0.5, assignedBed.y + 0.5, speed * dt)
      p.x = mv.x
      p.y = mv.y
      if (mv.arrived) {
        // Slight -5% rest efficiency trade-off on the night Lover's Embrace triggers
        const embraceEfficiency = p.lastEmbraceDay === day ? 0.95 : 1.0
        p.currentTaskLabel =
          assignedBed.structure === 'double_bed' ? 'Resting in shared quarters' : 'Resting in bunk'
        p.fatigue = Math.max(0, p.fatigue - dt * 5.2 * embraceEfficiency)
        p.hp = Math.min(p.maxHp, p.hp + dt * 1.4)
        p.morale = Math.min(100, p.morale + dt * 0.6)
      } else {
        p.currentTaskLabel = 'Heading to quarters'
      }
      continue
    }

    // 3. HEAL wounded / downed allies (+relationship bond!)
    const woundedAlly = pawns.find(
      (ally) =>
        ally.id !== p.id &&
        ally.status !== 'on_raid' &&
        ally.hp < ally.maxHp * 0.85,
    )
    if (p.jobs.heal && woundedAlly && (resources.bandages > 0 || resources.meds > 0)) {
      p.status = 'working'
      const mv = moveTowards(p.x, p.y, woundedAlly.x, woundedAlly.y, speed * dt)
      p.x = mv.x
      p.y = mv.y
      p.currentTaskLabel = `Treating ${woundedAlly.callsign}`
      if (mv.arrived) {
        p.workProgress += dt * (25 + p.skills.medical * 5)
        if (p.workProgress >= 100) {
          p.workProgress = 0
          const medBonus = p.traits.includes('medic') ? 1.4 : 1
          if (woundedAlly.hp <= 0 && resources.meds > 0) {
            resources.meds -= 1
            woundedAlly.hp = Math.round(45 * medBonus)
            woundedAlly.status = 'idle'
          } else if (resources.bandages > 0) {
            resources.bandages -= 1
            woundedAlly.hp = Math.min(woundedAlly.maxHp, woundedAlly.hp + Math.round(28 * medBonus))
          } else if (resources.meds > 0) {
            resources.meds -= 1
            woundedAlly.hp = Math.min(woundedAlly.maxHp, woundedAlly.hp + Math.round(42 * medBonus))
          }
          adjustRelationshipPair(p, woundedAlly, 10, 14)
          addPawnMemory(woundedAlly, {
            day,
            label: `${p.callsign} patched my wounds`,
            moodDelta: 6,
            remainingHours: 24,
            maxHours: 24,
            tag: 'bond',
          })
          newLogs.push(
            makeLog(
              day,
              minuteOfDay,
              'compound',
              `${p.name} treated ${woundedAlly.name} (+Trust & Affinity).`,
            ),
          )
        }
      }
      continue
    }

    // 4. BUILD blueprints or REPAIR damaged structures
    if (p.jobs.build && (blueprints.length > 0 || damagedTiles.length > 0)) {
      const targetTile = blueprints[0] || damagedTiles[0]
      p.status = 'working'
      const mv = moveTowards(p.x, p.y, targetTile.x + 0.5, targetTile.y + 0.5, speed * dt)
      p.x = mv.x
      p.y = mv.y

      if (targetTile.blueprint) {
        p.currentTaskLabel = `Building ${STRUCTURE_SPECS[targetTile.blueprint].short}`
        if (mv.arrived) {
          const rate = (18 + p.skills.build * 4.5) * handyMult
          targetTile.buildProgress = (targetTile.buildProgress || 0) + dt * rate
          if (targetTile.buildProgress >= 100) {
            const builtType = targetTile.blueprint
            const spec = STRUCTURE_SPECS[builtType]
            targetTile.structure = builtType
            targetTile.hp = spec.maxHp
            targetTile.maxHp = spec.maxHp
            targetTile.blueprint = undefined
            targetTile.buildProgress = undefined
            targetTile.growth =
              builtType === 'planter' || builtType === 'rain_collector' ? 10 : undefined
            structuresBuiltDelta += 1
            newLogs.push(
              makeLog(day, minuteOfDay, 'compound', `${p.name} finished building ${spec.label}.`),
            )
          }
        }
      } else {
        p.currentTaskLabel = `Repairing ${STRUCTURE_SPECS[targetTile.structure].short}`
        if (mv.arrived) {
          const repairRate = (16 + p.skills.build * 4) * handyMult
          targetTile.hp = Math.min(targetTile.maxHp, targetTile.hp + dt * repairRate)
        }
      }
      continue
    }

    // 5. FARM & HARVEST WATER
    if (p.jobs.farm && readyFarms.length > 0) {
      const farmTile = readyFarms[i % readyFarms.length]
      p.status = 'working'
      const mv = moveTowards(p.x, p.y, farmTile.x + 0.5, farmTile.y + 0.5, speed * dt)
      p.x = mv.x
      p.y = mv.y
      p.currentTaskLabel =
        farmTile.structure === 'planter' ? 'Harvesting crops' : 'Collecting rainwater'
      if (mv.arrived) {
        p.workProgress += dt * (28 + p.skills.farm * 4)
        if (p.workProgress >= 100) {
          p.workProgress = 0
          farmTile.growth = 0
          if (farmTile.structure === 'planter') {
            const yieldAmt = 2 + Math.floor(p.skills.farm / 3)
            resources.food += yieldAmt
          } else {
            resources.water += 3
          }
        }
      }
      continue
    }

    // 6. COOK warm rations at stove
    if (p.jobs.cook && stoves.length > 0 && resources.wood >= 1 && resources.water >= 1) {
      const lowMorale = pawns.some((pl) => pl.morale < 82)
      if (lowMorale) {
        const stove = stoves[0]
        p.status = 'working'
        const mv = moveTowards(p.x, p.y, stove.x + 0.5, stove.y + 0.5, speed * dt)
        p.x = mv.x
        p.y = mv.y
        p.currentTaskLabel = 'Cooking hot meal'
        if (mv.arrived) {
          p.workProgress += dt * 22
          if (p.workProgress >= 100) {
            p.workProgress = 0
            resources.wood = Math.max(0, resources.wood - 1)
            for (const ally of pawns) {
              if (ally.status !== 'on_raid' && ally.hp > 0) {
                ally.morale = Math.min(100, ally.morale + 5)
                ally.hunger = Math.max(0, ally.hunger - 12)
              }
            }
          }
        }
        continue
      }
    }

    // 7. CRAFT ammo / bandages at workbench
    if (
      p.jobs.craft &&
      workbenches.length > 0 &&
      ((resources.ammo < 35 && resources.scrap >= 3) ||
        (resources.bandages < 6 && resources.water >= 1 && resources.wood >= 1))
    ) {
      const bench = workbenches[0]
      p.status = 'working'
      const mv = moveTowards(p.x, p.y, bench.x + 0.5, bench.y + 0.5, speed * dt)
      p.x = mv.x
      p.y = mv.y
      const craftAmmo = resources.ammo < 35 && resources.scrap >= 3
      p.currentTaskLabel = craftAmmo ? 'Hand-loading ammo' : 'Crafting bandages'
      if (mv.arrived) {
        p.workProgress += dt * (15 + p.skills.build * 3) * handyMult
        if (p.workProgress >= 100) {
          p.workProgress = 0
          if (craftAmmo) {
            resources.scrap -= 3
            resources.ammo += 5
          } else {
            resources.wood -= 1
            resources.water -= 1
            resources.bandages += 2
          }
        }
      }
      continue
    }

    // 8. GUARD watchtower / perimeter patrol
    if (p.jobs.guard) {
      p.status = 'guarding'
      if (towers.length > 0 && i % 2 === 1) {
        const tower = towers[i % towers.length]
        const mv = moveTowards(p.x, p.y, tower.x + 0.5, tower.y + 0.5, speed * dt)
        p.x = mv.x
        p.y = mv.y
        p.currentTaskLabel = mv.arrived ? 'Manning watchtower' : 'Climbing watchtower'
      } else {
        const mv = moveTowards(p.x, p.y, p.targetX, p.targetY, speed * 0.65 * dt)
        p.x = mv.x
        p.y = mv.y
        p.currentTaskLabel = 'Patrolling perimeter'
        if (mv.arrived) {
          const patrols: Array<[number, number]> = [
            [5.5, 5.5],
            [18.5, 5.5],
            [18.5, 18.5],
            [5.5, 18.5],
            [11.5, 16.5],
          ]
          const nextPt = patrols[Math.floor(Math.random() * patrols.length)]
          p.targetX = nextPt[0]
          p.targetY = nextPt[1]
        }
      }
      continue
    }

    // 9. HAUL / IDLE tidy stockpile
    p.status = 'idle'
    if (stockpiles.length > 0 && Math.hypot(p.targetX - p.x, p.targetY - p.y) < 0.2) {
      if (Math.random() < dt * 0.25) {
        const sp = stockpiles[Math.floor(Math.random() * stockpiles.length)]
        p.targetX = sp.x + 0.5
        p.targetY = sp.y + 0.5
      }
    }
    const mv = moveTowards(p.x, p.y, p.targetX, p.targetY, speed * 0.6 * dt)
    p.x = mv.x
    p.y = mv.y
    p.currentTaskLabel = p.jobs.scavenge ? 'Organizing stockpile' : 'Standing by'
  }

  // Shared quiet-watch bonding & Lover's Embrace ("Got some lovin'") check
  if (zombies.length === 0) {
    // Shared night guard duty slowly builds trust
    if (isNight && Math.random() < dt * 0.08) {
      const guards = pawns.filter((p) => p.status === 'guarding' && !p.isDependent)
      if (guards.length >= 2) {
        adjustRelationshipPair(guards[0], guards[1], 1, 2)
      }
    }

    // Check partner couples resting together on a Double Bed
    const checkedPairs = new Set<string>()
    for (const p of pawns) {
      if (p.isDependent || p.status !== 'resting' || checkedPairs.has(p.id)) continue
      const partner = findPartnerOf(p, pawns)
      if (!partner || partner.isDependent || partner.status !== 'resting') continue
      checkedPairs.add(p.id)
      checkedPairs.add(partner.id)

      // Must be healthy, fed, and not already triggered today
      if (
        p.lastEmbraceDay === day ||
        partner.lastEmbraceDay === day ||
        p.hp <= p.maxHp * 0.45 ||
        partner.hp <= partner.maxHp * 0.45 ||
        p.hunger >= 75 ||
        partner.hunger >= 75
      ) {
        continue
      }

      const bedA = tileAt(grid, p.x, p.y)
      const bedB = tileAt(grid, partner.x, partner.y)
      if (
        bedA &&
        bedB &&
        bedA.structure === 'double_bed' &&
        bedA.x === bedB.x &&
        bedA.y === bedB.y
      ) {
        const roomInfo = evaluatePrivateShelterRoom(grid, bedA.x, bedA.y)
        const isPrivate = roomInfo.enclosed && roomInfo.otherBedsInRoom === 0
        const moodBoost = isPrivate ? 20 : 12

        p.lastEmbraceDay = day
        partner.lastEmbraceDay = day
        p.morale = Math.min(100, p.morale + moodBoost)
        partner.morale = Math.min(100, partner.morale + moodBoost)

        // Accelerate recovery from fatigue/stress & trim existing Trauma/Grief memories
        for (const mate of [p, partner]) {
          mate.fatigue = Math.max(0, mate.fatigue - 6)
          mate.memories = mate.memories.map((m) =>
            (m.tag === 'grief' || m.tag === 'trauma') && m.remainingHours
              ? { ...m, remainingHours: Math.max(1, m.remainingHours - 18) }
              : m,
          )
          addPawnMemory(
            mate,
            {
              day,
              label: isPrivate
                ? "Lover's Embrace — Shared a quiet night together"
                : "Lover's Embrace (Shared room)",
              moodDelta: moodBoost,
              remainingHours: 48,
              maxHours: 48,
              tag: 'lovers_embrace',
            },
            'lovers_embrace',
          )
        }

        adjustRelationshipPair(p, partner, 6, 5)

        // If Double Bed is NOT in a private enclosed room, nearby non-partner resting pawns get Disturbed Sleep
        if (!isPrivate) {
          for (const other of pawns) {
            if (other.id === p.id || other.id === partner.id || other.status !== 'resting') continue
            const dist = Math.hypot(other.x - bedA.x - 0.5, other.y - bedA.y - 0.5)
            if (dist < 4.5) {
              addPawnMemory(
                other,
                {
                  day,
                  label: 'Disturbed Sleep (noisy shared quarters)',
                  moodDelta: -6,
                  remainingHours: 12,
                  maxHours: 12,
                  tag: 'disturbed_sleep',
                },
                'disturbed_sleep',
              )
            }
          }
        }

        newLogs.push(
          makeLog(
            day,
            minuteOfDay,
            'narrative',
            `${p.callsign} & ${partner.callsign} shared a quiet night together (${isPrivate ? "Private Quarters: +20 Lover's Embrace" : "Shared Room: +12 Morale"}).`,
          ),
        )
      }
    }
  }

  // Zombie AI: path toward nearest adult pawn or compound center, bashing obstacles
  const aliveAdults = pawns.filter(
    (p) => !p.isDependent && p.hp > 0 && p.status !== 'on_raid',
  )
  zombies = zombies.filter((z) => z.hp > 0)

  for (const z of zombies) {
    z.attackCooldown = Math.max(0, z.attackCooldown - dt)

    let goalX = 11.5
    let goalY = 11.5
    let targetPawn: Pawn | null = null
    let bestDist = Infinity

    for (const p of aliveAdults) {
      const d = Math.hypot(p.x - z.x, p.y - z.y)
      if (d < bestDist) {
        bestDist = d
        targetPawn = p
        goalX = p.x
        goalY = p.y
      }
    }

    if (targetPawn && bestDist < 1.05) {
      if (z.attackCooldown <= 0) {
        const dmgMult =
          targetPawn.traits.includes('tough') || targetPawn.traits.includes('hardened')
            ? 0.76
            : 1
        const dmg = Math.round(z.damage * dmgMult)
        targetPawn.hp = Math.max(0, targetPawn.hp - dmg)
        z.attackCooldown = 1.25
        if (targetPawn.hp <= 0) {
          newLogs.push(
            makeLog(
              day,
              minuteOfDay,
              'horde',
              `${targetPawn.name} was downed during the perimeter breach!`,
            ),
          )
          // Close allies suffer Grief debuff (halved for Hardened)
          for (const ally of pawns) {
            if (ally.id === targetPawn.id || ally.hp <= 0) continue
            const rel = ally.relationships?.[targetPawn.id]
            if (rel && (rel.status === 'partner' || rel.status === 'friend' || rel.status === 'family')) {
              const griefMag = ally.traits.includes('hardened') ? -8 : -16
              addPawnMemory(
                ally,
                {
                  day,
                  label: `Grief — ${targetPawn.callsign} went down`,
                  moodDelta: griefMag,
                  remainingHours: 60,
                  maxHours: 60,
                  tag: 'grief',
                },
                'grief',
              )
            }
          }
        }
      }
      continue
    }

    const dx = goalX - z.x
    const dy = goalY - z.y
    const dist = Math.hypot(dx, dy)
    if (dist < 0.05) continue

    const step = z.speed * dt
    const nextX = z.x + (dx / dist) * step
    const nextY = z.y + (dy / dist) * step
    const nextTile = tileAt(grid, nextX, nextY)

    if (
      nextTile &&
      nextTile.structure !== 'none' &&
      !STRUCTURE_SPECS[nextTile.structure].passableForZombie &&
      nextTile.hp > 0
    ) {
      if (z.attackCooldown <= 0) {
        nextTile.hp = Math.max(0, nextTile.hp - z.damage)
        z.attackCooldown = 1.1
        if (nextTile.hp <= 0) {
          const broken = STRUCTURE_SPECS[nextTile.structure].label
          nextTile.structure = 'none'
          nextTile.maxHp = 0
          newLogs.push(
            makeLog(
              day,
              minuteOfDay,
              'horde',
              `Infected breached a ${broken} at (${nextTile.x}, ${nextTile.y})!`,
            ),
          )
        }
      }
    } else {
      z.x = Math.max(0.2, Math.min(COMPOUND_SIZE - 0.2, nextX))
      z.y = Math.max(0.2, Math.min(COMPOUND_SIZE - 0.2, nextY))
    }
  }

  // Storyteller Narrative Event evaluation (paused during active raid encounter or horde breach)
  if (!storyteller.activeEvent && !horde.active && activeRaid?.phase !== 'encounter') {
    if (Math.random() < dt * 0.055) {
      const candidate = evaluateStorytellerEvent({
        day,
        minuteOfDay,
        pawns,
        grid,
        resources,
        hordeThreat: horde.threat,
        storyteller,
        settings: input.settings,
      })
      if (candidate) {
        storyteller.activeEvent = candidate
        storyteller.lastEventDay = day
        storyteller.lastEventMinute = minuteOfDay
        storyteller.eventCooldowns[candidate.definitionId] = day
      }
    }
  }

  return {
    day,
    minuteOfDay,
    sector,
    resources,
    pawns,
    grid,
    zombies,
    tracers,
    activeRaid,
    horde,
    storyteller,
    newLogs,
    zombiesKilledDelta,
    structuresBuiltDelta,
    raidCompleted,
    rescuedCountDelta,
    collectedItemsDelta,
  }
}
