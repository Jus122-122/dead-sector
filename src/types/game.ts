export type PoiCategory =
  | 'MEDICAL'
  | 'FOOD'
  | 'HARDWARE'
  | 'ARMORY'
  | 'FUEL'
  | 'RESIDENTIAL'
  | 'COMMERCIAL'

export type DangerLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'EXTREME'

export type ScavengeStatus = 'UNSEARCHED' | 'PARTIAL' | 'CLEARED'

export type ResourceKey =
  | 'food'
  | 'water'
  | 'meds'
  | 'bandages'
  | 'scrap'
  | 'wood'
  | 'nails'
  | 'ammo'
  | 'fuel'
  | 'seeds'
  | 'tools'

export type ResourceBundle = Record<ResourceKey, number>

export type SkillKey = 'scavenge' | 'combat' | 'build' | 'medical' | 'farm'

export type JobKey =
  | 'scavenge'
  | 'farm'
  | 'cook'
  | 'build'
  | 'guard'
  | 'craft'
  | 'heal'

export type TraitId =
  | 'steadfast'
  | 'paranoid'
  | 'handy'
  | 'marksman'
  | 'resourceful'
  | 'medic'
  | 'tough'
  | 'fleetfoot'
  | 'hardened'
  | 'sharp_eyed'
  | 'protector'
  | 'reckless'
  | 'haunted'

export type WeaponId = 'crowbar' | 'pistol' | 'shotgun' | 'rifle'

export type SimSpeed = 0 | 1 | 2 | 3

export type ActiveTab = 'map' | 'compound' | 'rpg' | 'survivors' | 'ops'

export type RelationshipStatus =
  | 'stranger'
  | 'friend'
  | 'rival'
  | 'partner'
  | 'family'

export interface PawnRelationship {
  /** -100..100 interpersonal warmth */
  affinity: number
  /** 0..100 reliability in crises */
  trust: number
  status: RelationshipStatus
}

export interface PawnMemory {
  id: string
  day: number
  label: string
  moodDelta: number
  /** Optional decaying duration in in-game hours (undefined = permanent log memory, 0 mood) */
  remainingHours?: number
  maxHours?: number
  tag?: 'lovers_embrace' | 'disturbed_sleep' | 'grief' | 'trauma' | 'hope' | 'bond' | 'event'
}

export type ChildGrowthRate = 'standard' | 'fast' | 'rapid'

export interface GameSettings {
  childGrowthRate: ChildGrowthRate
  startWithAsher: boolean
}

export interface MapRoad {
  id: string
  name?: string
  highway: string
  /** Local meters [x, y] relative to sector center (+x East, +y North) */
  points: Array<[number, number]>
}

export interface MapBuilding {
  id: string
  /** Closed polygon ring in local meters [x, y] */
  polygon: Array<[number, number]>
  center: [number, number]
  area: number
  name?: string
  category: PoiCategory
}

export interface MapPoi {
  id: string
  buildingId: string
  name: string
  category: PoiCategory
  x: number
  y: number
  lat: number
  lng: number
  danger: DangerLevel
  /** 1-100 baseline noise risk */
  noiseRisk: number
  status: ScavengeStatus
  lootRemaining: Partial<ResourceBundle>
  hasTrappedSurvivor?: boolean
  timesRaided: number
}

export interface DangerZone {
  id: string
  x: number
  y: number
  /** Radius in meters */
  radius: number
  /** Current 0..1 intensity */
  intensity: number
  /** Baseline 0..1 intensity */
  baseIntensity: number
  label?: string
}

export interface TerrainPatch {
  id: string
  kind: 'woodland' | 'field' | 'park' | 'water'
  x: number
  y: number
  radiusX: number
  radiusY: number
  rotation: number
  label: string
}

export interface SweptZone {
  id: string
  kind: 'houses' | 'field' | 'woodland'
  x: number
  y: number
  radius: number
  sweptDay: number
  label: string
  houseCount: number
}

export interface MapSector {
  id: string
  name: string
  source: 'osm' | 'procedural'
  centerLat: number
  centerLng: number
  radiusMeters: number
  downloadedAt: number
  roads: MapRoad[]
  buildings: MapBuilding[]
  pois: MapPoi[]
  dangerZones: DangerZone[]
  safehouseBuildingId: string | null
  terrainPatches?: TerrainPatch[]
  sweptZones?: SweptZone[]
}

export type PawnStatus =
  | 'idle'
  | 'working'
  | 'resting'
  | 'guarding'
  | 'on_raid'
  | 'downed'

export type ItemCategory = 'weapon' | 'tool' | 'keepsake' | 'medical' | 'gear'

export interface ItemSpec {
  id: string
  name: string
  category: ItemCategory
  rarity: 'common' | 'uncommon' | 'rare' | 'treasured'
  description: string
  /** If category === 'weapon', maps to combat weapon tier */
  weaponId?: WeaponId
  /** Mood & affinity bonus when gifted */
  giftAffinity: number
  giftMorale: number
  tags: string[]
  /** Best POI categories & outdoor terrains where this item spawns (for Direct Item Search) */
  preferredPois?: PoiCategory[]
  preferredTerrain?: Array<'houses' | 'field' | 'woodland'>
  spawnHint?: string
}

export interface InventoryItem {
  uid: string
  specId: string
  foundDay: number
  foundLocation?: string
}

export interface Pawn {
  id: string
  name: string
  callsign: string
  hp: number
  maxHp: number
  /** 0 = full, 100 = starving */
  hunger: number
  /** 0 = rested, 100 = exhausted */
  fatigue: number
  /** 0..100 */
  morale: number
  skills: Record<SkillKey, number>
  traits: TraitId[]
  weapon: WeaponId
  jobs: Record<JobKey, boolean>
  status: PawnStatus
  currentTaskLabel: string
  /** Continuous tile coordinates on 24x24 grid */
  x: number
  y: number
  targetX: number
  targetY: number
  workProgress: number
  attackCooldown: number
  color: string

  // Pass 2: Relationships, Memories, Family, Hero / MC
  age: number
  relationships: Record<string, PawnRelationship>
  memories: PawnMemory[]
  isDependent?: boolean
  /** 0..100 progress until dependent transitions into junior worker/scout */
  growthProgress?: number
  isHero?: boolean
  isPlayerMc?: boolean
  heroId?: string
  backstoryTags?: string[]
  /** Item spec IDs this survivor especially treasures or wishes for */
  desiredItemIds?: string[]
  /** Per-couple toggle for natural family growth (decoupled from Lover's Embrace) */
  familyGrowthAllowed?: boolean
  /** Consecutive stable days meeting family growth criteria */
  familyProgressDays?: number
  /** Last in-game day Lover's Embrace triggered */
  lastEmbraceDay?: number
  parentIds?: [string, string]
}

export type GroundType = 'dirt' | 'grass' | 'concrete' | 'wood_floor' | 'asphalt'

export type StructureType =
  | 'none'
  | 'wood_barricade'
  | 'reinforced_wall'
  | 'steel_door'
  | 'planter'
  | 'rain_collector'
  | 'bed'
  | 'double_bed'
  | 'workbench'
  | 'watchtower'
  | 'stockpile'
  | 'campfire'

export interface CompoundTile {
  x: number
  y: number
  ground: GroundType
  structure: StructureType
  hp: number
  maxHp: number
  blueprint?: StructureType
  buildProgress?: number
  /** 0..100 for planters and rain collectors */
  growth?: number
}

export interface ZombieEntity {
  id: string
  x: number
  y: number
  hp: number
  maxHp: number
  speed: number
  damage: number
  kind: 'walker' | 'runner' | 'brute'
  attackCooldown: number
}

export interface CombatTracer {
  id: string
  x1: number
  y1: number
  x2: number
  y2: number
  ttl: number
  color: string
}

export interface RaidChoice {
  id: string
  label: string
  detail: string
  kind: 'stealth' | 'breach' | 'combat' | 'rescue' | 'medkit' | 'retreat'
  noiseDelta: number
  ammoCost?: number
  disabled?: boolean
  disabledReason?: string
}

export interface RaidEncounterState {
  stage: number
  maxStages: number
  title: string
  narrative: string
  zombieCount: number
  noiseLevel: number
  choices: RaidChoice[]
  log: string[]
  finished: boolean
  retreated: boolean
  rescuedSurvivorName?: string
}

export interface ActiveRaid {
  id: string
  poiId: string
  poiName: string
  category: PoiCategory
  pawnIds: string[]
  medkits: number
  ammoAllocated: number
  phase: 'outbound' | 'encounter' | 'returning'
  /** 0..1 for outbound/returning */
  progress: number
  /** In game-minutes */
  travelDuration: number
  startX: number
  startY: number
  targetX: number
  targetY: number
  encounter: RaidEncounterState | null
  collectedLoot: Partial<ResourceBundle>
  collectedItems?: InventoryItem[]
  noiseGenerated: number
  autoResolve: boolean
}

export interface HordeState {
  /** 0..100 global horde migration pressure */
  threat: number
  /** True when zombies are actively attacking the compound */
  active: boolean
  /** True during early-warning migration before perimeter contact */
  incoming: boolean
  /** Countdown in game-minutes until contact */
  etaMinutes: number
  originX: number
  originY: number
  originLabel: string
  waveNumber: number
  remainingToSpawn: number
  totalInWave: number
  lastHordeDay: number
}

export interface LogEntry {
  id: string
  day: number
  timeStr: string
  category: 'raid' | 'compound' | 'horde' | 'system' | 'narrative'
  text: string
}

export interface ContinuityEntry {
  id: string
  day: number
  timeStr: string
  eventId: string
  title: string
  choiceLabel: string
  outcomeSummary: string
  involvedPawnNames: string[]
}

export interface NarrativeChoiceEffect {
  resources?: Partial<ResourceBundle>
  moraleDelta?: number
  hpDelta?: number
  threatDelta?: number
  affinityDelta?: number
  trustDelta?: number
  setRelationshipStatus?: RelationshipStatus
  memoryLabel?: string
  memoryMoodDelta?: number
  memoryHours?: number
  recruitSurvivor?: 'vetted' | 'risky' | 'family_pair' | 'asher' | 'dependent_child'
}

export interface NarrativeEventChoice {
  id: string
  label: string
  preview: string
  outcomeText: string
  requiresResource?: Partial<ResourceBundle>
  effects: NarrativeChoiceEffect
}

export interface NarrativeEventDefinition {
  id: string
  title: string
  category: 'relationship' | 'hero' | 'population' | 'survival'
  description: string
  triggers: {
    minDay?: number
    requiresStatus?: RelationshipStatus | 'any_pair'
    requiresHeroId?: string
    forbidsHeroId?: string
    minNoiseHeat?: number
    cooldownDays: number
    requiresFamilyReady?: boolean
    weight?: number
  }
  choices: NarrativeEventChoice[]
}

export interface ActiveNarrativeEvent {
  definitionId: string
  title: string
  category: NarrativeEventDefinition['category']
  description: string
  pawnAId?: string
  pawnBId?: string
  pawnAName?: string
  pawnBName?: string
  choices: Array<
    NarrativeEventChoice & {
      resolvedLabel: string
      resolvedPreview: string
      resolvedOutcome: string
    }
  >
}

export interface StorytellerState {
  lastEventDay: number
  lastEventMinute: number
  eventCooldowns: Record<string, number>
  activeEvent: ActiveNarrativeEvent | null
  continuityLog: ContinuityEntry[]
}

export interface SaveGameSnapshot {
  version: number
  savedAt: number
  day: number
  /** Minutes since midnight 0..1439 */
  minuteOfDay: number
  activeSectorId: string
  resources: ResourceBundle
  inventory?: InventoryItem[]
  pawns: Pawn[]
  compoundGrid: CompoundTile[]
  zombies: ZombieEntity[]
  activeRaid: ActiveRaid | null
  horde: HordeState
  logs: LogEntry[]
  storyteller?: StorytellerState
  settings?: GameSettings
  stats: {
    raidsCompleted: number
    zombiesEliminated: number
    structuresBuilt: number
    survivorsRescued: number
  }
}
