import type {
  ChildGrowthRate,
  DangerLevel,
  JobKey,
  PoiCategory,
  RelationshipStatus,
  ResourceBundle,
  ResourceKey,
  SkillKey,
  StructureType,
  TraitId,
  WeaponId,
} from '../types/game'

export const COMPOUND_SIZE = 24
export const SAVE_SCHEMA_VERSION = 1

export const RESOURCE_META: Record<
  ResourceKey,
  { label: string; short: string; color: string }
> = {
  food: { label: 'Rations', short: 'FOOD', color: '#8ab865' },
  water: { label: 'Water', short: 'H2O', color: '#5fa3c7' },
  meds: { label: 'Meds', short: 'MEDS', color: '#d95b5b' },
  bandages: { label: 'Bandages', short: 'BAND', color: '#e28f8f' },
  scrap: { label: 'Scrap Metal', short: 'SCRAP', color: '#9aa5b1' },
  wood: { label: 'Timber', short: 'WOOD', color: '#b58453' },
  nails: { label: 'Nails', short: 'NAIL', color: '#7e8c99' },
  ammo: { label: 'Ammo', short: 'AMMO', color: '#d49a3a' },
  fuel: { label: 'Fuel', short: 'FUEL', color: '#c96f32' },
  seeds: { label: 'Seeds', short: 'SEED', color: '#78a65a' },
  tools: { label: 'Tools', short: 'TOOL', color: '#b5bec7' },
}

export const INITIAL_RESOURCES: ResourceBundle = {
  food: 20,
  water: 20,
  meds: 4,
  bandages: 5,
  scrap: 26,
  wood: 32,
  nails: 18,
  ammo: 34,
  fuel: 6,
  seeds: 6,
  tools: 2,
}

export const CHILD_GROWTH_RATES: Record<
  ChildGrowthRate,
  { label: string; description: string; progressPerDay: number; familyDaysRequired: number }
> = {
  standard: {
    label: 'Standard',
    description: 'Dependents mature over ~20 days; families form after 3 stable days.',
    progressPerDay: 5,
    familyDaysRequired: 3,
  },
  fast: {
    label: 'Fast',
    description: 'Dependents mature over ~8 days; families form after 2 stable days.',
    progressPerDay: 12.5,
    familyDaysRequired: 2,
  },
  rapid: {
    label: 'Rapid (Testing)',
    description: 'Dependents mature in ~3 days; families form after 1 stable day.',
    progressPerDay: 34,
    familyDaysRequired: 1,
  },
}

export const RELATIONSHIP_META: Record<
  RelationshipStatus,
  { label: string; color: string; bg: string }
> = {
  stranger: { label: 'Acquaintance', color: '#8c9aa6', bg: 'rgba(140, 154, 166, 0.16)' },
  friend: { label: 'Friend', color: '#7da852', bg: 'rgba(125, 168, 82, 0.2)' },
  rival: { label: 'Rival', color: '#d9534f', bg: 'rgba(217, 83, 79, 0.2)' },
  partner: { label: 'Partner', color: '#e6985e', bg: 'rgba(230, 152, 94, 0.24)' },
  family: { label: 'Family', color: '#6ba8cf', bg: 'rgba(107, 168, 207, 0.24)' },
}

export const POI_CATEGORY_META: Record<
  PoiCategory,
  {
    label: string
    short: string
    color: string
    bgTint: string
    baseDanger: DangerLevel
    baseNoise: number
    lootSummary: string
    lootTable: Array<{ key: ResourceKey; min: number; max: number; chance: number }>
  }
> = {
  MEDICAL: {
    label: 'Medical',
    short: 'MED',
    color: '#d9534f',
    bgTint: 'rgba(217, 83, 79, 0.22)',
    baseDanger: 'HIGH',
    baseNoise: 58,
    lootSummary: 'Antibiotics, bandages, surgical supplies',
    lootTable: [
      { key: 'meds', min: 2, max: 5, chance: 1 },
      { key: 'bandages', min: 3, max: 7, chance: 1 },
      { key: 'water', min: 2, max: 5, chance: 0.6 },
      { key: 'scrap', min: 2, max: 5, chance: 0.45 },
    ],
  },
  FOOD: {
    label: 'Food Supply',
    short: 'FOOD',
    color: '#7da852',
    bgTint: 'rgba(125, 168, 82, 0.22)',
    baseDanger: 'MEDIUM',
    baseNoise: 74,
    lootSummary: 'Canned rations, bottled water, seed packets',
    lootTable: [
      { key: 'food', min: 6, max: 14, chance: 1 },
      { key: 'water', min: 5, max: 12, chance: 0.95 },
      { key: 'seeds', min: 2, max: 5, chance: 0.7 },
      { key: 'wood', min: 2, max: 6, chance: 0.4 },
    ],
  },
  HARDWARE: {
    label: 'Hardware / Industrial',
    short: 'MATS',
    color: '#d49a3a',
    bgTint: 'rgba(212, 154, 58, 0.22)',
    baseDanger: 'MEDIUM',
    baseNoise: 52,
    lootSummary: 'Scrap metal, timber, nails, hand tools',
    lootTable: [
      { key: 'scrap', min: 8, max: 18, chance: 1 },
      { key: 'wood', min: 8, max: 16, chance: 0.95 },
      { key: 'nails', min: 6, max: 14, chance: 0.9 },
      { key: 'tools', min: 1, max: 2, chance: 0.65 },
    ],
  },
  ARMORY: {
    label: 'Armory / Tactical',
    short: 'ARMS',
    color: '#e06d38',
    bgTint: 'rgba(224, 109, 56, 0.24)',
    baseDanger: 'EXTREME',
    baseNoise: 82,
    lootSummary: 'Ammunition crates, tactical gear, field meds',
    lootTable: [
      { key: 'ammo', min: 14, max: 30, chance: 1 },
      { key: 'scrap', min: 6, max: 12, chance: 0.8 },
      { key: 'bandages', min: 2, max: 4, chance: 0.7 },
      { key: 'tools', min: 1, max: 2, chance: 0.5 },
    ],
  },
  FUEL: {
    label: 'Fuel Depot',
    short: 'FUEL',
    color: '#c97b2b',
    bgTint: 'rgba(201, 123, 43, 0.24)',
    baseDanger: 'HIGH',
    baseNoise: 84,
    lootSummary: 'Diesel reserves, scrap parts, convenience food',
    lootTable: [
      { key: 'fuel', min: 5, max: 12, chance: 1 },
      { key: 'scrap', min: 4, max: 10, chance: 0.8 },
      { key: 'food', min: 2, max: 5, chance: 0.6 },
      { key: 'water', min: 2, max: 5, chance: 0.55 },
    ],
  },
  RESIDENTIAL: {
    label: 'Residential',
    short: 'HOME',
    color: '#6b8ea6',
    bgTint: 'rgba(107, 142, 166, 0.2)',
    baseDanger: 'LOW',
    baseNoise: 28,
    lootSummary: 'Mixed household supplies, possible trapped survivors',
    lootTable: [
      { key: 'food', min: 3, max: 7, chance: 0.9 },
      { key: 'water', min: 2, max: 6, chance: 0.85 },
      { key: 'wood', min: 4, max: 9, chance: 0.75 },
      { key: 'bandages', min: 1, max: 3, chance: 0.55 },
      { key: 'ammo', min: 3, max: 8, chance: 0.35 },
      { key: 'nails', min: 2, max: 6, chance: 0.5 },
    ],
  },
  COMMERCIAL: {
    label: 'Commercial',
    short: 'SHOP',
    color: '#8f9ba6',
    bgTint: 'rgba(143, 155, 166, 0.18)',
    baseDanger: 'MEDIUM',
    baseNoise: 48,
    lootSummary: 'Assorted scrap, wood, packaged goods, possible stragglers',
    lootTable: [
      { key: 'scrap', min: 4, max: 10, chance: 0.85 },
      { key: 'food', min: 2, max: 6, chance: 0.7 },
      { key: 'wood', min: 3, max: 8, chance: 0.7 },
      { key: 'nails', min: 2, max: 6, chance: 0.6 },
    ],
  },
}

export const DANGER_META: Record<
  DangerLevel,
  { label: string; color: string; bg: string; zombiesMin: number; zombiesMax: number }
> = {
  LOW: {
    label: 'LOW',
    color: '#7da852',
    bg: 'rgba(125, 168, 82, 0.18)',
    zombiesMin: 2,
    zombiesMax: 5,
  },
  MEDIUM: {
    label: 'MEDIUM',
    color: '#d49a3a',
    bg: 'rgba(212, 154, 58, 0.2)',
    zombiesMin: 5,
    zombiesMax: 9,
  },
  HIGH: {
    label: 'HIGH',
    color: '#d96838',
    bg: 'rgba(217, 104, 56, 0.22)',
    zombiesMin: 9,
    zombiesMax: 15,
  },
  EXTREME: {
    label: 'EXTREME',
    color: '#d93838',
    bg: 'rgba(217, 56, 56, 0.24)',
    zombiesMin: 14,
    zombiesMax: 22,
  },
}

export interface StructureSpec {
  id: StructureType
  label: string
  short: string
  description: string
  cost: Partial<ResourceBundle>
  maxHp: number
  passableForPawn: boolean
  passableForZombie: boolean
  buildable: boolean
  category: 'defense' | 'survival' | 'utility'
}

export const STRUCTURE_SPECS: Record<StructureType, StructureSpec> = {
  none: {
    id: 'none',
    label: 'Clear Ground',
    short: 'NONE',
    description: 'Empty tile',
    cost: {},
    maxHp: 0,
    passableForPawn: true,
    passableForZombie: true,
    buildable: false,
    category: 'utility',
  },
  wood_barricade: {
    id: 'wood_barricade',
    label: 'Wood Barricade',
    short: 'BARRICADE',
    description: 'Cheap defensive cover that slows and blocks zombies.',
    cost: { wood: 4, scrap: 2 },
    maxHp: 110,
    passableForPawn: false,
    passableForZombie: false,
    buildable: true,
    category: 'defense',
  },
  reinforced_wall: {
    id: 'reinforced_wall',
    label: 'Reinforced Wall',
    short: 'WALL',
    description: 'Heavy scrap-plated fortification with high durability.',
    cost: { scrap: 6, wood: 4, nails: 3 },
    maxHp: 260,
    passableForPawn: false,
    passableForZombie: false,
    buildable: true,
    category: 'defense',
  },
  steel_door: {
    id: 'steel_door',
    label: 'Steel Door',
    short: 'DOOR',
    description: 'Passable by survivors; locks out infected.',
    cost: { scrap: 5, nails: 3 },
    maxHp: 180,
    passableForPawn: true,
    passableForZombie: false,
    buildable: true,
    category: 'defense',
  },
  watchtower: {
    id: 'watchtower',
    label: 'Watchtower',
    short: 'TOWER',
    description: 'Elevated guard post granting +3 range & +25% accuracy.',
    cost: { wood: 8, scrap: 6, nails: 4 },
    maxHp: 190,
    passableForPawn: true,
    passableForZombie: false,
    buildable: true,
    category: 'defense',
  },
  planter: {
    id: 'planter',
    label: 'Planter Bed',
    short: 'PLANTER',
    description: 'Grows fresh rations when tended by farming pawns.',
    cost: { wood: 4, seeds: 2 },
    maxHp: 75,
    passableForPawn: true,
    passableForZombie: true,
    buildable: true,
    category: 'survival',
  },
  rain_collector: {
    id: 'rain_collector',
    label: 'Rain Collector',
    short: 'WATER',
    description: 'Passively harvests clean drinking water every day.',
    cost: { scrap: 5, wood: 3 },
    maxHp: 85,
    passableForPawn: true,
    passableForZombie: true,
    buildable: true,
    category: 'survival',
  },
  bed: {
    id: 'bed',
    label: 'Camp Bed',
    short: 'BED',
    description: 'Restores survivor fatigue and heals light wounds.',
    cost: { wood: 5, nails: 1 },
    maxHp: 70,
    passableForPawn: true,
    passableForZombie: true,
    buildable: true,
    category: 'survival',
  },
  double_bed: {
    id: 'double_bed',
    label: 'Double Bed',
    short: 'DBL BED',
    description:
      'Shared partner quarters. Inside a private enclosed room enables full Lover’s Embrace (+20 morale) & family growth without Disturbed Sleep.',
    cost: { wood: 8, nails: 3, scrap: 2 },
    maxHp: 90,
    passableForPawn: true,
    passableForZombie: true,
    buildable: true,
    category: 'survival',
  },
  workbench: {
    id: 'workbench',
    label: 'Workbench',
    short: 'BENCH',
    description: 'Craft ammo, bandages, and repairs from scavenged scrap.',
    cost: { scrap: 8, wood: 6, tools: 1 },
    maxHp: 120,
    passableForPawn: true,
    passableForZombie: true,
    buildable: true,
    category: 'utility',
  },
  stockpile: {
    id: 'stockpile',
    label: 'Stockpile Zone',
    short: 'STOCK',
    description: 'Designated supply depot for hauled loot.',
    cost: {},
    maxHp: 40,
    passableForPawn: true,
    passableForZombie: true,
    buildable: true,
    category: 'utility',
  },
  campfire: {
    id: 'campfire',
    label: 'Camp Stove',
    short: 'STOVE',
    description: 'Cooks warm meals to boost colony morale and nutrition.',
    cost: { scrap: 4, wood: 4 },
    maxHp: 80,
    passableForPawn: true,
    passableForZombie: true,
    buildable: true,
    category: 'survival',
  },
}

export const BUILDABLE_STRUCTURES: StructureType[] = [
  'wood_barricade',
  'reinforced_wall',
  'steel_door',
  'watchtower',
  'planter',
  'rain_collector',
  'bed',
  'double_bed',
  'workbench',
  'campfire',
  'stockpile',
]

export interface WeaponSpec {
  id: WeaponId
  label: string
  range: number
  damage: number
  cooldown: number
  usesAmmo: boolean
  noise: number
}

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  crowbar: {
    id: 'crowbar',
    label: 'Crowbar',
    range: 1.8,
    damage: 22,
    cooldown: 1.0,
    usesAmmo: false,
    noise: 8,
  },
  pistol: {
    id: 'pistol',
    label: '9mm Pistol',
    range: 6.5,
    damage: 28,
    cooldown: 1.1,
    usesAmmo: true,
    noise: 24,
  },
  shotgun: {
    id: 'shotgun',
    label: 'Pump Shotgun',
    range: 4.5,
    damage: 48,
    cooldown: 1.6,
    usesAmmo: true,
    noise: 42,
  },
  rifle: {
    id: 'rifle',
    label: 'Scout Rifle',
    range: 9.0,
    damage: 40,
    cooldown: 1.35,
    usesAmmo: true,
    noise: 34,
  },
}

export const TRAIT_META: Record<
  TraitId,
  { label: string; effect: string; tone: 'positive' | 'mixed' | 'hero' }
> = {
  steadfast: {
    label: 'Steadfast',
    effect: '+15% morale stability, resists panic on raids',
    tone: 'positive',
  },
  paranoid: {
    label: 'Paranoid',
    effect: '+2 Guard range, slower morale recovery',
    tone: 'mixed',
  },
  handy: {
    label: 'Handy',
    effect: '+35% faster building, repairing & crafting',
    tone: 'positive',
  },
  marksman: {
    label: 'Marksman',
    effect: '+25% ranged combat damage & raid suppression',
    tone: 'positive',
  },
  resourceful: {
    label: 'Resourceful',
    effect: '+25% bonus loot found on scavenging runs',
    tone: 'positive',
  },
  medic: {
    label: 'Field Medic',
    effect: '+40% healing efficiency & medkit value',
    tone: 'positive',
  },
  tough: {
    label: 'Tough',
    effect: '+25 Max HP and reduced wound severity',
    tone: 'positive',
  },
  fleetfoot: {
    label: 'Fleetfoot',
    effect: '+20% movement & raid extraction speed',
    tone: 'positive',
  },
  hardened: {
    label: 'Hardened',
    effect: 'Hero: +30 Max HP, reduces combat damage & cuts Grief/Trauma in half',
    tone: 'hero',
  },
  sharp_eyed: {
    label: 'Sharp-Eyed',
    effect: 'Hero: +2 Guard sight range, early ambush spotting & +15% raid stealth',
    tone: 'hero',
  },
  protector: {
    label: 'Protector',
    effect: 'Hero Aura: boosts nearby squad/compound allies morale & combat resolve',
    tone: 'hero',
  },
  reckless: {
    label: 'Reckless',
    effect: 'Higher raid noise footprint, but fearless under pressure',
    tone: 'mixed',
  },
  haunted: {
    label: 'Haunted',
    effect: 'Carries old-world trauma; benefits strongly from bonds & warm quarters',
    tone: 'mixed',
  },
}

export const JOB_META: Record<JobKey, { label: string; short: string }> = {
  scavenge: { label: 'Scavenge / Haul', short: 'HAUL' },
  farm: { label: 'Farm & Water', short: 'FARM' },
  cook: { label: 'Cook Rations', short: 'COOK' },
  build: { label: 'Build / Repair', short: 'BUILD' },
  guard: { label: 'Guard Perimeter', short: 'GUARD' },
  craft: { label: 'Craft Gear', short: 'CRAFT' },
  heal: { label: 'Treat Wounds', short: 'HEAL' },
}

export const JOB_KEYS: JobKey[] = [
  'scavenge',
  'farm',
  'cook',
  'build',
  'guard',
  'craft',
  'heal',
]

export const SKILL_LABELS: Record<SkillKey, string> = {
  scavenge: 'Scav',
  combat: 'Cmbt',
  build: 'Bld',
  medical: 'Med',
  farm: 'Farm',
}

export const SURVIVOR_FIRST_NAMES = [
  'Elena',
  'Marcus',
  'Nadia',
  'Caleb',
  'Sora',
  'Devon',
  'Tessa',
  'Mateo',
  'Priya',
  'Garrett',
  'Hannah',
  'Rami',
  'Maren',
  'Jude',
  'Keiko',
  'Owen',
]

export const CHILD_FIRST_NAMES = [
  'Milo',
  'Clara',
  'Leo',
  'Iris',
  'Rowan',
  'Wren',
  'Theo',
  'June',
  'Eli',
  'Nora',
]

export const SURVIVOR_CALLSIGNS = [
  'Viper',
  'Ash',
  'Wrench',
  'Rook',
  'Ghost',
  'Kestrel',
  'Flint',
  'Sable',
  'Mule',
  'Echo',
  'Spade',
  'Torch',
]

export const PAWN_COLORS = [
  '#d49a3a',
  '#6f9c54',
  '#5d94b8',
  '#cf664c',
  '#a68a64',
  '#7ba695',
  '#c78556',
  '#b87a9c',
]
