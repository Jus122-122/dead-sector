import {
  CHILD_FIRST_NAMES,
  COMPOUND_SIZE,
  PAWN_COLORS,
  STRUCTURE_SPECS,
  SURVIVOR_CALLSIGNS,
  SURVIVOR_FIRST_NAMES,
} from '../data/constants'
import { createAsherPawn } from '../data/presets/heroes'
import type {
  CompoundTile,
  GroundType,
  Pawn,
  StructureType,
  TraitId,
  WeaponId,
} from '../types/game'
import { adjustRelationshipPair, ensureRelationship } from './relationships'

export function createInitialCompoundGrid(): CompoundTile[] {
  const tiles: CompoundTile[] = []

  for (let y = 0; y < COMPOUND_SIZE; y++) {
    for (let x = 0; x < COMPOUND_SIZE; x++) {
      // Main safehouse interior: x 7..16, y 7..15
      const inInterior = x >= 8 && x <= 15 && y >= 8 && y <= 14
      const onHouseWall =
        (x === 7 || x === 16) && y >= 7 && y <= 15
          ? true
          : (y === 7 || y === 15) && x >= 7 && x <= 16
      // Private enclosed corner suite inside safehouse (x=8..10, y=8..10) with inner partition walls at x=10 and y=10
      const onSuitePartition =
        (x === 10 && y >= 8 && y <= 10) || (y === 10 && x >= 8 && x <= 10)
      // Courtyard concrete pad around house: x 5..18, y 5..18
      const inYard = x >= 5 && x <= 18 && y >= 5 && y <= 18
      // Access driveway along south
      const isDriveway = x >= 11 && x <= 12 && y >= 16

      let ground: GroundType = 'grass'
      if (inInterior) {
        ground = 'wood_floor'
      } else if (isDriveway) {
        ground = 'asphalt'
      } else if (inYard) {
        ground = 'concrete'
      } else if ((x + y) % 5 === 0) {
        ground = 'dirt'
      }

      let structure: StructureType = 'none'

      // Interior walls + two steel doors (North & South)
      if (onHouseWall) {
        if ((x === 11 || x === 12) && (y === 7 || y === 15)) {
          structure = 'steel_door'
        } else {
          structure = 'reinforced_wall'
        }
      }

      // Inner private quarters partition with steel door at (10, 9)
      if (onSuitePartition) {
        structure = x === 10 && y === 9 ? 'steel_door' : 'reinforced_wall'
      }

      // Outer wood barricade corners to frame starting perimeter
      const onOuterPerimeter =
        ((x === 4 || x === 19) && y >= 4 && y <= 19) ||
        ((y === 4 || y === 19) && x >= 4 && x <= 19)
      if (onOuterPerimeter) {
        const isGate =
          (x >= 10 && x <= 13 && (y === 4 || y === 19)) ||
          (y >= 10 && y <= 13 && (x === 4 || x === 19))
        if (!isGate && (x + y) % 2 === 0) {
          structure = 'wood_barricade'
        }
      }

      // Private partner suite has a Double Bed at (8,8); general bunks along west-south interior
      if (x === 8 && y === 8) structure = 'double_bed'
      if (x === 8 && (y === 12 || y === 14)) structure = 'bed'
      if (x === 10 && y === 14) structure = 'bed'
      if (x === 14 && y === 8) structure = 'workbench'
      if (x === 12 && y === 11) structure = 'campfire'
      if (x >= 13 && x <= 15 && y >= 12 && y <= 14) structure = 'stockpile'

      // Starting yard survival structures
      if (x === 6 && y === 8) structure = 'planter'
      if (x === 6 && y === 10) structure = 'planter'
      if (x === 17 && y === 8) structure = 'rain_collector'
      if (x === 6 && y === 17) structure = 'watchtower'

      const spec = STRUCTURE_SPECS[structure]
      tiles.push({
        x,
        y,
        ground,
        structure,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        growth: structure === 'planter' || structure === 'rain_collector' ? 35 : undefined,
      })
    }
  }

  return tiles
}

export function createStartingPawns(options?: { includeAsher?: boolean }): Pawn[] {
  const includeAsher = options?.includeAsher ?? true

  const elena: Pawn = {
    id: 'pawn-1',
    name: 'Elena Morales',
    callsign: 'Kestrel',
    hp: 100,
    maxHp: 100,
    hunger: 15,
    fatigue: 12,
    morale: 82,
    skills: { scavenge: 7, combat: 6, build: 4, medical: 5, farm: 4 },
    traits: ['resourceful', 'steadfast'],
    weapon: 'pistol',
    jobs: {
      scavenge: true,
      farm: false,
      cook: false,
      build: true,
      guard: true,
      craft: false,
      heal: true,
    },
    status: 'idle',
    currentTaskLabel: 'Standing by',
    x: 11.5,
    y: 11.5,
    targetX: 11.5,
    targetY: 11.5,
    workProgress: 0,
    attackCooldown: 0,
    color: PAWN_COLORS[0],
    age: 29,
    relationships: {},
    memories: [],
    backstoryTags: ['courier', 'survivor'],
    desiredItemIds: ['brass_locket', 'polaroid_camera', 'vintage_coffee', 'cedar_candle'],
    familyGrowthAllowed: false,
    familyProgressDays: 0,
  }

  const second: Pawn = includeAsher
    ? createAsherPawn(1)
    : {
        id: 'pawn-2',
        name: 'Marcus Cole',
        callsign: 'Rook',
        hp: 125,
        maxHp: 125,
        hunger: 20,
        fatigue: 18,
        morale: 76,
        skills: { scavenge: 5, combat: 8, build: 5, medical: 3, farm: 2 },
        traits: ['marksman', 'tough'],
        weapon: 'rifle',
        jobs: {
          scavenge: true,
          farm: false,
          cook: false,
          build: false,
          guard: true,
          craft: false,
          heal: false,
        },
        status: 'guarding',
        currentTaskLabel: 'Watching perimeter',
        x: 6.5,
        y: 17.5,
        targetX: 6.5,
        targetY: 17.5,
        workProgress: 0,
        attackCooldown: 0,
        color: PAWN_COLORS[1],
        age: 35,
        isPlayerMc: true,
        relationships: {},
        memories: [],
        backstoryTags: ['guard'],
        desiredItemIds: ['hunting_rifle', 'bourbon_flask', 'silver_watch'],
        familyGrowthAllowed: false,
        familyProgressDays: 0,
      }

  const nadia: Pawn = {
    id: 'pawn-3',
    name: 'Nadia Okafor',
    callsign: 'Wrench',
    hp: 100,
    maxHp: 100,
    hunger: 18,
    fatigue: 15,
    morale: 80,
    skills: { scavenge: 5, combat: 4, build: 8, medical: 4, farm: 6 },
    traits: ['handy'],
    weapon: 'crowbar',
    jobs: {
      scavenge: true,
      farm: true,
      cook: true,
      build: true,
      guard: false,
      craft: true,
      heal: false,
    },
    status: 'idle',
    currentTaskLabel: 'Checking tools',
    x: 13.5,
    y: 9.5,
    targetX: 13.5,
    targetY: 9.5,
    workProgress: 0,
    attackCooldown: 0,
    color: PAWN_COLORS[2],
    age: 31,
    relationships: {},
    memories: [],
    backstoryTags: ['mechanic'],
    desiredItemIds: ['mechanic_toolkit', 'acoustic_guitar', 'sketchbook_set'],
    familyGrowthAllowed: false,
    familyProgressDays: 0,
  }

  const devon: Pawn = {
    id: 'pawn-4',
    name: 'Devon Reyes',
    callsign: 'Flint',
    hp: 100,
    maxHp: 100,
    hunger: 22,
    fatigue: 10,
    morale: 78,
    skills: { scavenge: 6, combat: 5, build: 4, medical: 8, farm: 5 },
    traits: ['medic', 'paranoid'],
    weapon: 'shotgun',
    jobs: {
      scavenge: true,
      farm: true,
      cook: true,
      build: false,
      guard: true,
      craft: true,
      heal: true,
    },
    status: 'idle',
    currentTaskLabel: 'Organizing medkit',
    x: 11.5,
    y: 12.5,
    targetX: 11.5,
    targetY: 12.5,
    workProgress: 0,
    attackCooldown: 0,
    color: PAWN_COLORS[3],
    age: 30,
    relationships: {},
    memories: [],
    backstoryTags: ['paramedic'],
    desiredItemIds: ['surgical_kit', 'vintage_coffee', 'bourbon_flask'],
    familyGrowthAllowed: false,
    familyProgressDays: 0,
  }

  const squad = [elena, second, nadia, devon]

  // Seed initial interpersonal dynamics (Elena starts as warm friend of MC Asher & Devon so MC choices shape romance)
  for (let i = 0; i < squad.length; i++) {
    for (let j = i + 1; j < squad.length; j++) {
      ensureRelationship(squad[i], squad[j].id)
      ensureRelationship(squad[j], squad[i].id)
    }
  }
  adjustRelationshipPair(elena, second, 38, 42, 'friend')
  adjustRelationshipPair(nadia, second, 34, 36, 'friend')
  adjustRelationshipPair(elena, devon, 36, 40, 'friend')

  return squad
}

const POSITIVE_TRAITS: TraitId[] = [
  'steadfast',
  'handy',
  'marksman',
  'resourceful',
  'medic',
  'tough',
  'fleetfoot',
]

const RISKY_TRAITS: TraitId[] = ['paranoid', 'reckless', 'haunted']

export function createRescuedSurvivor(
  existingCount: number,
  options?: { day?: number; risky?: boolean },
): Pawn {
  const first =
    SURVIVOR_FIRST_NAMES[Math.floor(Math.random() * SURVIVOR_FIRST_NAMES.length)]
  const callsign =
    SURVIVOR_CALLSIGNS[Math.floor(Math.random() * SURVIVOR_CALLSIGNS.length)]
  const t1 = POSITIVE_TRAITS[Math.floor(Math.random() * POSITIVE_TRAITS.length)]
  const t2 = options?.risky && Math.random() < 0.65
    ? RISKY_TRAITS[Math.floor(Math.random() * RISKY_TRAITS.length)]
    : POSITIVE_TRAITS[Math.floor(Math.random() * POSITIVE_TRAITS.length)]
  const traits: TraitId[] = t1 === t2 ? [t1] : [t1, t2]
  const maxHp = traits.includes('tough') ? 125 : 100
  const weapons: WeaponId[] = ['crowbar', 'pistol', 'shotgun']
  const weapon = weapons[Math.floor(Math.random() * weapons.length)]

  const randSkill = () => 2 + Math.floor(Math.random() * 7)
  const hpFraction = options?.risky ? 0.58 + Math.random() * 0.25 : 0.78

  return {
    id: `pawn-${Date.now()}-${existingCount}-${Math.random().toString(36).slice(2, 5)}`,
    name: `${first} "${callsign}"`,
    callsign,
    hp: Math.round(maxHp * hpFraction),
    maxHp,
    hunger: 46,
    fatigue: 38,
    morale: 70,
    skills: {
      scavenge: randSkill(),
      combat: randSkill(),
      build: randSkill(),
      medical: randSkill(),
      farm: randSkill(),
    },
    traits,
    weapon,
    jobs: {
      scavenge: true,
      farm: true,
      cook: true,
      build: true,
      guard: weapon !== 'crowbar',
      craft: false,
      heal: false,
    },
    status: 'idle',
    currentTaskLabel: 'Settling into compound',
    x: 11.5,
    y: 13.5,
    targetX: 11.5,
    targetY: 13.5,
    workProgress: 0,
    attackCooldown: 0,
    color: PAWN_COLORS[existingCount % PAWN_COLORS.length],
    age: 20 + Math.floor(Math.random() * 24),
    relationships: {},
    memories: [
      {
        id: `mem-join-${Date.now()}`,
        day: options?.day ?? 1,
        label: 'Found refuge inside the compound',
        moodDelta: 8,
        remainingHours: 36,
        maxHours: 36,
        tag: 'hope',
      },
    ],
    backstoryTags: [options?.risky ? 'drifter' : 'rescued'],
    desiredItemIds: ['vintage_coffee', 'silver_watch', 'music_box'].slice(0, 2),
    familyGrowthAllowed: false,
    familyProgressDays: 0,
  }
}

export function createDependentChild(
  existingCount: number,
  day: number,
  parentIds?: [string, string],
): Pawn {
  const first =
    CHILD_FIRST_NAMES[Math.floor(Math.random() * CHILD_FIRST_NAMES.length)]
  return {
    id: `child-${Date.now()}-${existingCount}-${Math.random().toString(36).slice(2, 5)}`,
    name: first,
    callsign: first,
    hp: 65,
    maxHp: 65,
    hunger: 18,
    fatigue: 15,
    morale: 88,
    skills: {
      scavenge: 1,
      combat: 0,
      build: 1,
      medical: 1,
      farm: 2,
    },
    traits: ['steadfast'],
    weapon: 'crowbar',
    jobs: {
      scavenge: false,
      farm: false,
      cook: false,
      build: false,
      guard: false,
      craft: false,
      heal: false,
    },
    status: 'idle',
    currentTaskLabel: 'Safe inside shelter',
    x: 11.2,
    y: 11.2,
    targetX: 11.2,
    targetY: 11.2,
    workProgress: 0,
    attackCooldown: 0,
    color: '#7ac7e8',
    age: 4,
    isDependent: true,
    growthProgress: 0,
    relationships: {},
    memories: [
      {
        id: `mem-child-${Date.now()}`,
        day,
        label: 'Growing up behind safe walls',
        moodDelta: 10,
        remainingHours: 72,
        maxHours: 72,
        tag: 'hope',
      },
    ],
    backstoryTags: ['shelter-born'],
    desiredItemIds: ['sketchbook_set', 'music_box'],
    familyGrowthAllowed: false,
    parentIds,
  }
}
