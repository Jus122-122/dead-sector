import { create } from 'zustand'
import {
  COMPOUND_SIZE,
  INITIAL_RESOURCES,
  SAVE_SCHEMA_VERSION,
  STRUCTURE_SPECS,
} from '../data/constants'
import {
  ITEM_CATALOG,
  createInventoryItem,
  createStarterInventory,
  rollAoeSpecialItem,
  rollSpecialPoiItem,
} from '../data/items'
import { createUtah193Sector } from '../data/utah193Sector'
import {
  createInitialCompoundGrid,
  createRescuedSurvivor,
  createStartingPawns,
} from '../lib/compoundGen'
import {
  clearAllDbData,
  deleteSectorFromDb,
  getAllSectorsFromDb,
  loadSnapshotFromDb,
  saveSectorToDb,
  saveSnapshotToDb,
  validateBackupPayload,
  type FullBackupPayload,
} from '../lib/db'
import { generateProceduralSector } from '../lib/proceduralMap'
import { resolveRaidChoice } from '../lib/raidEngine'
import { addPawnMemory, adjustRelationshipPair, findPartnerOf, migratePawnsToPass2 } from '../lib/relationships'
import { evaluateAoeTarget, rollAoeSweepLoot } from '../lib/sectorTerrain'
import { formatGameTime, stepSimulation } from '../lib/simulation'
import {
  applyNarrativeChoice,
  createInitialStorytellerState,
  evaluateStorytellerEvent,
} from '../lib/storyteller'
import type {
  ActiveRaid,
  ActiveTab,
  ChildGrowthRate,
  CombatTracer,
  CompoundTile,
  GameSettings,
  HordeState,
  InventoryItem,
  JobKey,
  LogEntry,
  MapSector,
  Pawn,
  ResourceBundle,
  ResourceKey,
  SaveGameSnapshot,
  SimSpeed,
  StorytellerState,
  StructureType,
  WeaponId,
  ZombieEntity,
} from '../types/game'

function createInitialHorde(): HordeState {
  return {
    threat: 18,
    active: false,
    incoming: false,
    etaMinutes: 0,
    originX: 300,
    originY: 300,
    originLabel: 'Downtown Core',
    waveNumber: 0,
    remainingToSpawn: 0,
    totalInWave: 0,
    lastHordeDay: 0,
  }
}

const DEFAULT_SETTINGS: GameSettings = {
  childGrowthRate: 'fast',
  startWithAsher: true,
}

export interface GameStore {
  hydrated: boolean
  activeTab: ActiveTab
  simSpeed: SimSpeed
  day: number
  minuteOfDay: number
  sectors: MapSector[]
  activeSectorId: string
  selectedBuildingId: string | null
  selectedPoiId: string | null
  importerOpen: boolean
  raidModalOpen: boolean
  newGameModalOpen: boolean
  waveModalOpen: boolean
  waveMode: 'horde' | 'loot_run'

  resources: ResourceBundle
  inventory: InventoryItem[]
  pawns: Pawn[]
  compoundGrid: CompoundTile[]
  zombies: ZombieEntity[]
  tracers: CombatTracer[]
  activeRaid: ActiveRaid | null
  horde: HordeState
  storyteller: StorytellerState
  settings: GameSettings
  logs: LogEntry[]
  stats: {
    raidsCompleted: number
    zombiesEliminated: number
    structuresBuilt: number
    survivorsRescued: number
  }
  lastSavedAt: number | null

  // Lifecycle & persistence
  hydrateFromDb: () => Promise<void>
  persistNow: () => Promise<void>
  exportBackupJson: () => string
  importBackupJson: (rawText: string) => Promise<{ ok: boolean; message: string }>
  startNewCampaign: (opts?: {
    includeAsher?: boolean
    childGrowthRate?: ChildGrowthRate
    keepCurrentSector?: boolean
  }) => Promise<void>

  // UI & simulation controls
  setActiveTab: (tab: ActiveTab) => void
  setSimSpeed: (speed: SimSpeed) => void
  setImporterOpen: (open: boolean) => void
  setRaidModalOpen: (open: boolean) => void
  setNewGameModalOpen: (open: boolean) => void
  setWaveModalOpen: (open: boolean, mode?: 'horde' | 'loot_run') => void
  selectPoi: (poiId: string | null, buildingId?: string | null) => void
  tick: (dtSeconds: number) => void
  updateSettings: (partial: Partial<GameSettings>) => void

  // Sector & safehouse actions
  addAndActivateSector: (sector: MapSector) => Promise<void>
  switchSector: (sectorId: string) => void
  removeSector: (sectorId: string) => Promise<void>
  setSafehouseBuilding: (buildingId: string) => void

  // Raid, AOE Sweep, Targeted Item Search & 2D Wave actions
  dispatchRaid: (params: {
    poiId: string
    pawnIds: string[]
    medkits: number
    ammoAllocated: number
  }) => { ok: boolean; error?: string }
  sweepAoeArea: (params: {
    x: number
    y: number
    radius?: number
    pawnIds?: string[]
    preferredKind?: 'houses' | 'field' | 'woodland'
  }) => {
    ok: boolean
    error?: string
    label?: string
    kind?: 'houses' | 'field' | 'woodland'
    houseCount?: number
    loot?: Partial<ResourceBundle>
    foundItem?: InventoryItem
    squadNames?: string[]
    injuryNote?: string
    noiseAdded?: number
  }
  searchForSpecificItem: (
    specId: string,
    pawnIds?: string[],
  ) => {
    ok: boolean
    foundExact: boolean
    error?: string
    locationName?: string
    item?: InventoryItem
    consolationLoot?: Partial<ResourceBundle>
    squadNames?: string[]
    noiseAdded?: number
    message: string
  }
  claimWaveLoot: (payload: {
    loot: Partial<ResourceBundle>
    items: InventoryItem[]
    kills: number
    repelledHorde: boolean
    barricadeDamagePct: number
    ammoSpent: number
    waveLabel: string
  }) => void
  chooseRaidOption: (choiceId: string) => void
  toggleRaidAutoResolve: () => void

  // Compound actions
  placeBlueprint: (x: number, y: number, structure: StructureType) => { ok: boolean; error?: string }
  demolishTile: (x: number, y: number) => void
  triggerHordeNow: () => void

  // Survivor, gear, relationship & narrative actions
  togglePawnJob: (pawnId: string, job: JobKey) => void
  setPawnWeapon: (pawnId: string, weapon: WeaponId) => void
  equipInventoryItem: (uid: string, pawnId: string) => { ok: boolean; message: string }
  giftInventoryItem: (
    uid: string,
    pawnId: string,
    giverId?: string,
  ) => {
    ok: boolean
    message: string
    isDesired?: boolean
    itemName?: string
    affinityDelta?: number
    trustDelta?: number
    moraleDelta?: number
    giverName?: string
    recipientName?: string
  }
  toggleFamilyGrowth: (pawnId: string) => void
  resolveNarrativeEvent: (choiceId: string) => void
  triggerNarrativeEventNow: () => boolean
}

let autoSaveTimer: number | null = null

function scheduleAutoSave(saveFn: () => Promise<void>) {
  if (autoSaveTimer !== null) return
  autoSaveTimer = window.setTimeout(() => {
    autoSaveTimer = null
    void saveFn()
  }, 2500)
}

function getActiveSectorFromList(sectors: MapSector[], id: string): MapSector {
  return sectors.find((s) => s.id === id) || sectors[0]
}

const initialUtah193 = createUtah193Sector()
const initialProcedural = generateProceduralSector(4092026, 'Millbrook County')

export const useGameStore = create<GameStore>((set, get) => ({
  hydrated: false,
  activeTab: 'map',
  simSpeed: 1,
  day: 1,
  minuteOfDay: 8 * 60, // 08:00 AM
  sectors: [initialUtah193, initialProcedural],
  activeSectorId: initialUtah193.id,
  selectedBuildingId: null,
  selectedPoiId: null,
  importerOpen: false,
  raidModalOpen: false,
  newGameModalOpen: false,
  waveModalOpen: false,
  waveMode: 'horde',

  resources: { ...INITIAL_RESOURCES },
  inventory: createStarterInventory(),
  pawns: createStartingPawns({ includeAsher: true }),
  compoundGrid: createInitialCompoundGrid(),
  zombies: [],
  tracers: [],
  activeRaid: null,
  horde: createInitialHorde(),
  storyteller: createInitialStorytellerState(),
  settings: { ...DEFAULT_SETTINGS },
  logs: [
    {
      id: 'boot-1',
      day: 1,
      timeStr: '08:00',
      category: 'system',
      text: 'Safehouse established at 935 E Hwy 193, Clearfield UT (OSM Cached) with Asher Vance (You / MC) on watch. Tap any building to scout or open the RPG Terminal.',
    },
  ],
  stats: {
    raidsCompleted: 0,
    zombiesEliminated: 0,
    structuresBuilt: 0,
    survivorsRescued: 0,
  },
  lastSavedAt: null,

  hydrateFromDb: async () => {
    try {
      const [storedSectors, snapshot] = await Promise.all([
        getAllSectorsFromDb(),
        loadSnapshotFromDb(),
      ])

      if (storedSectors.length === 0) {
        await saveSectorToDb(initialUtah193)
        await saveSectorToDb(initialProcedural)
      }

      const sectors =
        storedSectors.length > 0 ? storedSectors : [initialUtah193, initialProcedural]

      if (snapshot && snapshot.version === SAVE_SCHEMA_VERSION) {
        const validSectorId = sectors.some((s) => s.id === snapshot.activeSectorId)
          ? snapshot.activeSectorId
          : sectors[0].id
        set({
          hydrated: true,
          sectors,
          activeSectorId: validSectorId,
          day: snapshot.day,
          minuteOfDay: snapshot.minuteOfDay,
          resources: { ...INITIAL_RESOURCES, ...snapshot.resources },
          inventory: Array.isArray(snapshot.inventory)
            ? snapshot.inventory
            : createStarterInventory(),
          pawns: migratePawnsToPass2(snapshot.pawns),
          compoundGrid: snapshot.compoundGrid,
          zombies: snapshot.zombies || [],
          activeRaid: snapshot.activeRaid || null,
          horde: snapshot.horde || createInitialHorde(),
          storyteller: snapshot.storyteller
            ? {
                ...createInitialStorytellerState(),
                ...snapshot.storyteller,
              }
            : createInitialStorytellerState(),
          settings: snapshot.settings
            ? { ...DEFAULT_SETTINGS, ...snapshot.settings }
            : { ...DEFAULT_SETTINGS },
          logs: snapshot.logs || [],
          stats: snapshot.stats || {
            raidsCompleted: 0,
            zombiesEliminated: 0,
            structuresBuilt: 0,
            survivorsRescued: 0,
          },
          lastSavedAt: snapshot.savedAt,
        })
      } else {
        set({ hydrated: true, sectors, activeSectorId: sectors[0].id })
        await get().persistNow()
      }
    } catch {
      set({ hydrated: true })
    }
  },

  persistNow: async () => {
    const s = get()
    const snapshot: SaveGameSnapshot = {
      version: SAVE_SCHEMA_VERSION,
      savedAt: Date.now(),
      day: s.day,
      minuteOfDay: s.minuteOfDay,
      activeSectorId: s.activeSectorId,
      resources: s.resources,
      inventory: s.inventory,
      pawns: s.pawns,
      compoundGrid: s.compoundGrid,
      zombies: s.zombies,
      activeRaid: s.activeRaid,
      horde: s.horde,
      storyteller: s.storyteller,
      settings: s.settings,
      logs: s.logs.slice(0, 80),
      stats: s.stats,
    }
    try {
      const activeSector = getActiveSectorFromList(s.sectors, s.activeSectorId)
      await Promise.all([saveSnapshotToDb(snapshot), saveSectorToDb(activeSector)])
      set({ lastSavedAt: snapshot.savedAt })
    } catch {
      // Fail gracefully if IndexedDB unavailable
    }
  },

  exportBackupJson: () => {
    const s = get()
    const payload: FullBackupPayload = {
      app: 'dead-sector',
      exportedAt: Date.now(),
      snapshot: {
        version: SAVE_SCHEMA_VERSION,
        savedAt: Date.now(),
        day: s.day,
        minuteOfDay: s.minuteOfDay,
        activeSectorId: s.activeSectorId,
        resources: s.resources,
        inventory: s.inventory,
        pawns: s.pawns,
        compoundGrid: s.compoundGrid,
        zombies: s.zombies,
        activeRaid: s.activeRaid,
        horde: s.horde,
        storyteller: s.storyteller,
        settings: s.settings,
        logs: s.logs.slice(0, 80),
        stats: s.stats,
      },
      sectors: s.sectors,
    }
    return JSON.stringify(payload, null, 2)
  },

  importBackupJson: async (rawText: string) => {
    try {
      const parsed: unknown = JSON.parse(rawText)
      const valid = validateBackupPayload(parsed)
      if (!valid) {
        return { ok: false, message: 'Invalid DEAD SECTOR backup file format.' }
      }
      await clearAllDbData()
      for (const sec of valid.sectors) {
        await saveSectorToDb(sec)
      }
      await saveSnapshotToDb(valid.snapshot)
      const activeSectorId = valid.sectors.some(
        (sec) => sec.id === valid.snapshot.activeSectorId,
      )
        ? valid.snapshot.activeSectorId
        : valid.sectors[0].id
      set({
        sectors: valid.sectors,
        activeSectorId,
        day: valid.snapshot.day,
        minuteOfDay: valid.snapshot.minuteOfDay,
        resources: { ...INITIAL_RESOURCES, ...valid.snapshot.resources },
        inventory: Array.isArray(valid.snapshot.inventory)
          ? valid.snapshot.inventory
          : createStarterInventory(),
        pawns: migratePawnsToPass2(valid.snapshot.pawns),
        compoundGrid: valid.snapshot.compoundGrid,
        zombies: valid.snapshot.zombies || [],
        activeRaid: valid.snapshot.activeRaid || null,
        horde: valid.snapshot.horde || createInitialHorde(),
        storyteller: valid.snapshot.storyteller
          ? { ...createInitialStorytellerState(), ...valid.snapshot.storyteller }
          : createInitialStorytellerState(),
        settings: valid.snapshot.settings
          ? { ...DEFAULT_SETTINGS, ...valid.snapshot.settings }
          : { ...DEFAULT_SETTINGS },
        logs: valid.snapshot.logs || [],
        stats: valid.snapshot.stats,
        selectedPoiId: null,
        selectedBuildingId: null,
        lastSavedAt: Date.now(),
      })
      return {
        ok: true,
        message: `Restored Day ${valid.snapshot.day} save with ${valid.sectors.length} cached sector(s).`,
      }
    } catch {
      return { ok: false, message: 'Could not parse JSON backup file.' }
    }
  },

  startNewCampaign: async (opts) => {
    const s = get()
    const includeAsher = opts?.includeAsher ?? s.settings.startWithAsher
    const childGrowthRate = opts?.childGrowthRate ?? s.settings.childGrowthRate
    const keepCurrentSector = opts?.keepCurrentSector ?? false

    let nextSectors = s.sectors
    let nextSectorId = s.activeSectorId

    if (!keepCurrentSector) {
      const freshSector = generateProceduralSector(Date.now())
      await clearAllDbData()
      await saveSectorToDb(freshSector)
      nextSectors = [freshSector]
      nextSectorId = freshSector.id
    }

    const activeSec = getActiveSectorFromList(nextSectors, nextSectorId)
    set({
      simSpeed: 1,
      day: 1,
      minuteOfDay: 8 * 60,
      sectors: nextSectors,
      activeSectorId: nextSectorId,
      selectedBuildingId: null,
      selectedPoiId: null,
      newGameModalOpen: false,
      resources: { ...INITIAL_RESOURCES },
      inventory: createStarterInventory(),
      pawns: createStartingPawns({ includeAsher }),
      compoundGrid: createInitialCompoundGrid(),
      zombies: [],
      tracers: [],
      activeRaid: null,
      horde: createInitialHorde(),
      storyteller: createInitialStorytellerState(),
      settings: {
        childGrowthRate,
        startWithAsher: includeAsher,
      },
      logs: [
        {
          id: `newgame-${Date.now()}`,
          day: 1,
          timeStr: '08:00',
          category: 'system',
          text: `New survival campaign started in ${activeSec.name}${includeAsher ? ' with Hero MC Asher Vance' : ' with standard random survivors'}.`,
        },
      ],
      stats: {
        raidsCompleted: 0,
        zombiesEliminated: 0,
        structuresBuilt: 0,
        survivorsRescued: 0,
      },
    })
    await get().persistNow()
  },

  setActiveTab: (tab) =>
    set({
      activeTab: tab,
      selectedPoiId: null,
      selectedBuildingId: null,
      importerOpen: false,
      newGameModalOpen: false,
      waveModalOpen: false,
    }),
  setSimSpeed: (speed) => set({ simSpeed: speed }),
  setImporterOpen: (open) =>
    set(
      open
        ? {
            importerOpen: true,
            newGameModalOpen: false,
            raidModalOpen: false,
            waveModalOpen: false,
            selectedPoiId: null,
            selectedBuildingId: null,
          }
        : { importerOpen: false },
    ),
  setRaidModalOpen: (open) =>
    set(
      open
        ? {
            raidModalOpen: true,
            importerOpen: false,
            newGameModalOpen: false,
            waveModalOpen: false,
            selectedPoiId: null,
            selectedBuildingId: null,
          }
        : { raidModalOpen: false },
    ),
  setNewGameModalOpen: (open) =>
    set(
      open
        ? {
            newGameModalOpen: true,
            importerOpen: false,
            raidModalOpen: false,
            waveModalOpen: false,
            selectedPoiId: null,
            selectedBuildingId: null,
          }
        : { newGameModalOpen: false },
    ),
  setWaveModalOpen: (open, mode) =>
    set((s) =>
      open
        ? {
            waveModalOpen: true,
            waveMode: mode ?? (s.horde.active || s.horde.incoming ? 'horde' : 'loot_run'),
            importerOpen: false,
            newGameModalOpen: false,
            raidModalOpen: false,
            selectedPoiId: null,
            selectedBuildingId: null,
          }
        : { waveModalOpen: false },
    ),
  selectPoi: (poiId, buildingId = null) =>
    set({ selectedPoiId: poiId, selectedBuildingId: buildingId }),
  updateSettings: (partial) => {
    set((s) => ({ settings: { ...s.settings, ...partial } }))
    scheduleAutoSave(() => get().persistNow())
  },

  tick: (dtSeconds) => {
    const s = get()
    // Pause background simulation while any modal menu or narrative event is open so popups never hijack menus
    if (
      s.simSpeed === 0 ||
      s.storyteller.activeEvent ||
      s.importerOpen ||
      s.newGameModalOpen ||
      s.raidModalOpen ||
      s.waveModalOpen
    ) {
      return
    }
    const scaledDt = Math.min(0.25, dtSeconds) * s.simSpeed
    const activeSector = getActiveSectorFromList(s.sectors, s.activeSectorId)

    const out = stepSimulation({
      dtSeconds: scaledDt,
      day: s.day,
      minuteOfDay: s.minuteOfDay,
      sector: activeSector,
      resources: s.resources,
      pawns: s.pawns,
      grid: s.compoundGrid,
      zombies: s.zombies,
      tracers: s.tracers,
      activeRaid: s.activeRaid,
      horde: s.horde,
      storyteller: s.storyteller,
      settings: s.settings,
    })

    const nextSectors = s.sectors.map((sec) =>
      sec.id === activeSector.id ? out.sector : sec,
    )

    let nextPawns = out.pawns
    if (out.rescuedCountDelta > 0) {
      for (let i = 0; i < out.rescuedCountDelta; i++) {
        nextPawns = [
          ...nextPawns,
          createRescuedSurvivor(nextPawns.length, { day: out.day }),
        ]
      }
      nextPawns = migratePawnsToPass2(nextPawns)
    }

    const shouldOpenRaidModal =
      !s.raidModalOpen &&
      s.activeRaid?.phase === 'outbound' &&
      out.activeRaid?.phase === 'encounter'

    set({
      day: out.day,
      minuteOfDay: out.minuteOfDay,
      sectors: nextSectors,
      resources: out.resources,
      inventory:
        out.collectedItemsDelta.length > 0
          ? [...out.collectedItemsDelta, ...s.inventory]
          : s.inventory,
      pawns: nextPawns,
      compoundGrid: out.grid,
      zombies: out.zombies,
      tracers: out.tracers,
      activeRaid: out.activeRaid,
      horde: out.horde,
      storyteller: out.storyteller,
      raidModalOpen: shouldOpenRaidModal ? true : s.raidModalOpen,
      logs: out.newLogs.length > 0 ? [...out.newLogs, ...s.logs].slice(0, 80) : s.logs,
      stats: {
        raidsCompleted: s.stats.raidsCompleted + (out.raidCompleted ? 1 : 0),
        zombiesEliminated: s.stats.zombiesEliminated + out.zombiesKilledDelta,
        structuresBuilt: s.stats.structuresBuilt + out.structuresBuiltDelta,
        survivorsRescued: s.stats.survivorsRescued + out.rescuedCountDelta,
      },
    })

    if (out.newLogs.length > 0 || out.raidCompleted || out.structuresBuiltDelta > 0) {
      scheduleAutoSave(() => get().persistNow())
    }
  },

  addAndActivateSector: async (sector) => {
    await saveSectorToDb(sector)
    const s = get()
    const nextSectors = [sector, ...s.sectors.filter((x) => x.id !== sector.id)]
    const entry: LogEntry = {
      id: `sec-${Date.now()}`,
      day: s.day,
      timeStr: formatGameTime(s.minuteOfDay),
      category: 'system',
      text: `Cached sector "${sector.name}" (${sector.buildings.length} buildings, ${sector.pois.length} POIs) to IndexedDB for 100% offline play.`,
    }
    set({
      sectors: nextSectors,
      activeSectorId: sector.id,
      selectedBuildingId: null,
      selectedPoiId: null,
      importerOpen: false,
      activeRaid: null,
      logs: [entry, ...s.logs].slice(0, 80),
    })
    await get().persistNow()
  },

  switchSector: (sectorId) => {
    const s = get()
    if (!s.sectors.some((sec) => sec.id === sectorId)) return
    set({
      activeSectorId: sectorId,
      selectedBuildingId: null,
      selectedPoiId: null,
    })
    scheduleAutoSave(() => get().persistNow())
  },

  removeSector: async (sectorId) => {
    const s = get()
    if (s.sectors.length <= 1) return
    await deleteSectorFromDb(sectorId)
    const remaining = s.sectors.filter((sec) => sec.id !== sectorId)
    const nextActive =
      s.activeSectorId === sectorId ? remaining[0].id : s.activeSectorId
    set({ sectors: remaining, activeSectorId: nextActive })
    await get().persistNow()
  },

  setSafehouseBuilding: (buildingId) => {
    const s = get()
    const activeSector = getActiveSectorFromList(s.sectors, s.activeSectorId)
    const building = activeSector.buildings.find((b) => b.id === buildingId)
    if (!building) return
    const updated: MapSector = {
      ...activeSector,
      safehouseBuildingId: buildingId,
    }
    const entry: LogEntry = {
      id: `safe-${Date.now()}`,
      day: s.day,
      timeStr: formatGameTime(s.minuteOfDay),
      category: 'system',
      text: `Compound Safehouse relocated to ${building.name || 'selected structure'}.`,
    }
    set({
      sectors: s.sectors.map((sec) => (sec.id === updated.id ? updated : sec)),
      logs: [entry, ...s.logs].slice(0, 80),
    })
    scheduleAutoSave(() => get().persistNow())
  },

  dispatchRaid: ({ poiId, pawnIds, medkits, ammoAllocated }) => {
    const s = get()
    if (s.activeRaid) {
      return { ok: false, error: 'A raiding squad is already deployed.' }
    }
    if (pawnIds.length === 0 || pawnIds.length > 4) {
      return { ok: false, error: 'Select 1 to 4 available adult survivors.' }
    }
    const sector = getActiveSectorFromList(s.sectors, s.activeSectorId)
    const poi = sector.pois.find((p) => p.id === poiId)
    if (!poi) return { ok: false, error: 'Target POI not found.' }
    if (!sector.safehouseBuildingId) {
      return { ok: false, error: 'Designate a Safehouse building on the map first.' }
    }
    const safeB = sector.buildings.find((b) => b.id === sector.safehouseBuildingId)
    const startX = safeB ? safeB.center[0] : 0
    const startY = safeB ? safeB.center[1] : 0

    const validPawns = s.pawns.filter(
      (p) =>
        pawnIds.includes(p.id) &&
        !p.isDependent &&
        p.hp > 10 &&
        p.status !== 'on_raid',
    )
    if (validPawns.length !== pawnIds.length) {
      return { ok: false, error: 'Dependents or unavailable survivors cannot join raids.' }
    }

    const safeMeds = Math.min(medkits, s.resources.meds)
    const safeAmmo = Math.min(ammoAllocated, s.resources.ammo)
    const distMeters = Math.hypot(poi.x - startX, poi.y - startY)
    const fleetfootBonus = validPawns.every((p) => p.traits.includes('fleetfoot')) ? 0.8 : 1
    const travelDuration = Math.max(
      20,
      Math.min(85, Math.round((distMeters / 16) * fleetfootBonus)),
    )

    const nextResources: ResourceBundle = {
      ...s.resources,
      meds: s.resources.meds - safeMeds,
      ammo: s.resources.ammo - safeAmmo,
    }

    const nextPawns = s.pawns.map((p) =>
      pawnIds.includes(p.id)
        ? { ...p, status: 'on_raid' as const, currentTaskLabel: `Raiding ${poi.name}` }
        : p,
    )

    const raid: ActiveRaid = {
      id: `raid-${Date.now()}`,
      poiId: poi.id,
      poiName: poi.name,
      category: poi.category,
      pawnIds,
      medkits: safeMeds,
      ammoAllocated: safeAmmo,
      phase: 'outbound',
      progress: 0,
      travelDuration,
      startX,
      startY,
      targetX: poi.x,
      targetY: poi.y,
      encounter: null,
      collectedLoot: {},
      noiseGenerated: 0,
      autoResolve: false,
    }

    const entry: LogEntry = {
      id: `dispatch-${Date.now()}`,
      day: s.day,
      timeStr: formatGameTime(s.minuteOfDay),
      category: 'raid',
      text: `Dispatched ${validPawns.map((p) => p.callsign).join(', ')} to ${poi.name} (${Math.round(distMeters)}m).`,
    }

    set({
      resources: nextResources,
      pawns: nextPawns,
      activeRaid: raid,
      selectedPoiId: null,
      selectedBuildingId: null,
      simSpeed: s.simSpeed === 0 ? 1 : s.simSpeed,
      logs: [entry, ...s.logs].slice(0, 80),
    })
    scheduleAutoSave(() => get().persistNow())
    return { ok: true }
  },

  sweepAoeArea: ({ x, y, radius = 230, pawnIds, preferredKind }) => {
    const s = get()
    const sector = getActiveSectorFromList(s.sectors, s.activeSectorId)
    const preview = evaluateAoeTarget(sector, x, y, radius)
    const finalKind = preferredKind ?? preview.kind
    const sweepLabel =
      finalKind === 'woodland' && preview.kind !== 'woodland'
        ? 'Timber Grove (Woodland Forage)'
        : finalKind === 'field' && preview.kind !== 'field'
          ? 'Open Fields (Field Forage)'
          : preview.label

    if (preview.alreadySwept) {
      return {
        ok: false,
        error: 'That area was already combed clean. Pick a fresh neighborhood block, field, or timber grove.',
      }
    }

    const readyAdults = s.pawns.filter(
      (p) => !p.isDependent && p.hp > 18 && p.status !== 'on_raid',
    )
    const squad =
      pawnIds && pawnIds.length > 0
        ? readyAdults.filter((p) => pawnIds.includes(p.id))
        : readyAdults
            .sort((a, b) => b.skills.scavenge - a.skills.scavenge)
            .slice(0, 2)

    if (squad.length === 0) {
      return { ok: false, error: 'No healthy adult survivors available on site to run an area sweep.' }
    }

    const avgScav =
      squad.reduce((acc, p) => acc + p.skills.scavenge, 0) / squad.length
    const hasResourceful = squad.some((p) => p.traits.includes('resourceful'))
    const hasSharpEyed = squad.some((p) => p.traits.includes('sharp_eyed'))
    const loot = rollAoeSweepLoot(finalKind, preview.houseCount, avgScav, hasResourceful)
    const foundItem = rollAoeSpecialItem(finalKind, s.day, sweepLabel) ?? undefined
    const foundSpec = foundItem ? ITEM_CATALOG[foundItem.specId] : undefined

    let injuryNote: string | undefined
    const riskChance =
      preview.dangerLabel === 'HIGH'
        ? 0.34
        : preview.dangerLabel === 'MEDIUM'
          ? 0.16
          : 0.05
    const adjustedRisk = hasSharpEyed ? riskChance * 0.45 : riskChance
    let injuredPawnId: string | null = null
    let injuryDmg = 0
    if (Math.random() < adjustedRisk) {
      const victim = squad[Math.floor(Math.random() * squad.length)]
      injuryDmg = victim.traits.includes('tough') || victim.traits.includes('hardened') ? 6 : 11
      injuredPawnId = victim.id
      injuryNote = `${victim.callsign} took a light scrape from a backyard straggler (-${injuryDmg} HP).`
    }

    const nextResources: ResourceBundle = { ...s.resources }
    for (const [k, v] of Object.entries(loot) as Array<[ResourceKey, number]>) {
      nextResources[k] = (nextResources[k] || 0) + v
    }

    const noiseAdded = finalKind === 'houses' ? 6 : 3
    const squadIdSet = new Set(squad.map((p) => p.id))
    const nextPawns = s.pawns.map((p) => {
      if (!squadIdSet.has(p.id)) return p
      const copy = {
        ...p,
        fatigue: Math.min(95, p.fatigue + 10),
        hp: p.id === injuredPawnId ? Math.max(5, p.hp - injuryDmg) : p.hp,
        relationships: { ...p.relationships },
        memories: [...p.memories],
      }
      addPawnMemory(
        copy,
        {
          day: s.day,
          label: foundSpec
            ? `Found ${foundSpec.name} at ${sweepLabel}`
            : `Combed ${sweepLabel}`,
          moodDelta: foundSpec ? 7 : 4,
          remainingHours: 18,
          maxHours: 18,
          tag: 'bond',
        },
        'bond',
      )
      return copy
    })

    if (squad.length >= 2) {
      const a = nextPawns.find((p) => p.id === squad[0].id)
      const b = nextPawns.find((p) => p.id === squad[1].id)
      if (a && b) adjustRelationshipPair(a, b, 4, 5)
    }

    const newZone = {
      id: `sw-${Date.now()}`,
      kind: finalKind,
      x: Math.round(x),
      y: Math.round(y),
      radius,
      sweptDay: s.day,
      label: sweepLabel,
      houseCount: preview.houseCount,
    }

    const updatedSector: MapSector = {
      ...sector,
      sweptZones: [...(sector.sweptZones || []), newZone],
    }

    const lootSummary = (Object.entries(loot) as Array<[ResourceKey, number]>)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `+${v} ${k.toUpperCase()}`)
      .join(', ')

    const entry: LogEntry = {
      id: `sweep-${Date.now()}`,
      day: s.day,
      timeStr: formatGameTime(s.minuteOfDay),
      category: 'raid',
      text: `AOE Sweep (${sweepLabel}): ${squad.map((p) => p.callsign).join(' & ')} hauled ${lootSummary}${foundSpec ? ` + Special Find: ${foundSpec.name}` : ''}.${injuryNote ? ` ${injuryNote}` : ''}`,
    }

    set({
      resources: nextResources,
      inventory: foundItem ? [foundItem, ...s.inventory] : s.inventory,
      pawns: nextPawns,
      horde: { ...s.horde, threat: Math.min(100, s.horde.threat + noiseAdded) },
      sectors: s.sectors.map((sec) => (sec.id === updatedSector.id ? updatedSector : sec)),
      logs: [entry, ...s.logs].slice(0, 80),
      stats: {
        ...s.stats,
        raidsCompleted: s.stats.raidsCompleted + 1,
      },
    })
    scheduleAutoSave(() => get().persistNow())

    return {
      ok: true,
      label: sweepLabel,
      kind: finalKind,
      houseCount: preview.houseCount,
      loot,
      foundItem,
      squadNames: squad.map((p) => p.name),
      injuryNote,
      noiseAdded,
    }
  },

  searchForSpecificItem: (specId, pawnIds) => {
    const s = get()
    const spec = ITEM_CATALOG[specId]
    if (!spec) {
      return { ok: false, foundExact: false, error: 'Item not in catalog.', message: 'Item not found in catalog.' }
    }

    const readyAdults = s.pawns.filter(
      (p) => !p.isDependent && p.hp > 18 && p.status !== 'on_raid',
    )
    const mc = readyAdults.find((p) => p.isPlayerMc || p.heroId === 'asher')
    const squad =
      pawnIds && pawnIds.length > 0
        ? readyAdults.filter((p) => pawnIds.includes(p.id))
        : [
            ...(mc ? [mc] : []),
            ...readyAdults
              .filter((p) => p.id !== mc?.id)
              .sort((a, b) => b.skills.scavenge - a.skills.scavenge)
              .slice(0, mc ? 1 : 2),
          ]

    if (squad.length === 0) {
      return {
        ok: false,
        foundExact: false,
        error: 'No healthy adult survivors available on site for a targeted item hunt.',
        message: 'No healthy adult survivors available on site.',
      }
    }

    const sector = getActiveSectorFromList(s.sectors, s.activeSectorId)
    const preferredCats = spec.preferredPois || ['RESIDENTIAL']
    const matchingPoi =
      sector.pois.find(
        (p) =>
          p.buildingId !== sector.safehouseBuildingId &&
          p.status !== 'CLEARED' &&
          preferredCats.includes(p.category),
      ) ||
      sector.pois.find((p) => p.buildingId !== sector.safehouseBuildingId && p.status !== 'CLEARED')

    const locationName = matchingPoi
      ? `${matchingPoi.name} (${matchingPoi.category})`
      : spec.spawnHint || `${sector.name} Backstreets`

    const avgScav = squad.reduce((acc, p) => acc + p.skills.scavenge, 0) / squad.length
    const hasSharp = squad.some((p) => p.traits.includes('sharp_eyed'))
    const hasRes = squad.some((p) => p.traits.includes('resourceful'))
    const baseChance =
      spec.rarity === 'common'
        ? 0.84
        : spec.rarity === 'uncommon'
          ? 0.76
          : spec.rarity === 'rare'
            ? 0.66
            : 0.56
    const finalChance = Math.min(
      0.95,
      baseChance + (avgScav - 5) * 0.03 + (hasSharp ? 0.08 : 0) + (hasRes ? 0.06 : 0),
    )

    const foundExact = Math.random() < finalChance
    const consolationLoot: Partial<ResourceBundle> = {
      scrap: 2 + Math.floor(Math.random() * 3),
      food: spec.preferredPois?.includes('FOOD') ? 3 : 1,
      meds: spec.category === 'medical' ? 1 : 0,
      ammo: spec.category === 'weapon' ? 3 : 0,
      wood: 1 + Math.floor(Math.random() * 2),
    }

    const item = foundExact
      ? createInventoryItem(spec.id, s.day, locationName)
      : rollSpecialPoiItem(preferredCats[0] || 'RESIDENTIAL', s.day, locationName, 0.55) ?? undefined

    const noiseAdded = spec.preferredPois?.includes('ARMORY') ? 8 : 5
    const nextResources: ResourceBundle = { ...s.resources }
    for (const [k, v] of Object.entries(consolationLoot) as Array<[ResourceKey, number]>) {
      nextResources[k] = (nextResources[k] || 0) + v
    }

    const squadIds = new Set(squad.map((p) => p.id))
    const nextPawns = s.pawns.map((p) => {
      if (!squadIds.has(p.id)) return p
      const copy = {
        ...p,
        fatigue: Math.min(95, p.fatigue + 9),
        morale: Math.min(100, p.morale + (foundExact ? 7 : 2)),
        relationships: { ...p.relationships },
        memories: [...p.memories],
      }
      if (foundExact) {
        addPawnMemory(
          copy,
          {
            day: s.day,
            label: `Tracked down ${spec.name} at ${locationName}`,
            moodDelta: 7,
            remainingHours: 24,
            maxHours: 24,
            tag: 'bond',
          },
          'bond',
        )
      }
      return copy
    })
    if (squad.length >= 2) {
      const a = nextPawns.find((p) => p.id === squad[0].id)
      const b = nextPawns.find((p) => p.id === squad[1].id)
      if (a && b) adjustRelationshipPair(a, b, 4, 5)
    }

    const squadNames = squad.map((p) => p.name)
    const foundSpec = item ? ITEM_CATALOG[item.specId] : undefined
    const msg = foundExact
      ? `TARGET FOUND! ${squadNames.join(' & ')} combed ${locationName} and recovered ${spec.name}! Added to Footlocker.`
      : foundSpec
        ? `No ${spec.name} at ${locationName}, but ${squadNames.join(' & ')} salvaged ${foundSpec.name} plus spare supplies instead.`
        : `${squadNames.join(' & ')} searched ${locationName} for ${spec.name}—came up dry on the target, but brought back spare supplies. Try hunting again!`

    const entry: LogEntry = {
      id: `hunt-${Date.now()}`,
      day: s.day,
      timeStr: formatGameTime(s.minuteOfDay),
      category: 'raid',
      text: msg,
    }

    set({
      resources: nextResources,
      inventory: item ? [item, ...s.inventory] : s.inventory,
      pawns: nextPawns,
      horde: { ...s.horde, threat: Math.min(100, s.horde.threat + noiseAdded) },
      logs: [entry, ...s.logs].slice(0, 80),
      stats: { ...s.stats, raidsCompleted: s.stats.raidsCompleted + 1 },
    })
    scheduleAutoSave(() => get().persistNow())

    return {
      ok: true,
      foundExact,
      locationName,
      item,
      consolationLoot,
      squadNames,
      noiseAdded,
      message: msg,
    }
  },

  claimWaveLoot: ({ loot, items, kills, repelledHorde, barricadeDamagePct, ammoSpent, waveLabel }) => {
    const s = get()
    const nextResources: ResourceBundle = { ...s.resources }
    for (const [k, v] of Object.entries(loot) as Array<[ResourceKey, number]>) {
      nextResources[k] = (nextResources[k] || 0) + v
    }
    nextResources.ammo = Math.max(0, nextResources.ammo - Math.floor(ammoSpent * 0.35))

    // Apply light barricade damage to outer walls if zombies chewed on the fence
    const nextGrid =
      barricadeDamagePct > 15
        ? s.compoundGrid.map((t) => {
            if (
              (t.structure === 'wood_barricade' || t.structure === 'reinforced_wall') &&
              t.hp > 0 &&
              Math.random() < 0.25
            ) {
              return {
                ...t,
                hp: Math.max(15, Math.round(t.hp * (1 - (barricadeDamagePct / 100) * 0.45))),
              }
            }
            return t
          })
        : s.compoundGrid

    const nextPawns = s.pawns.map((p) => {
      if (p.isDependent || p.status === 'on_raid' || p.hp <= 0) return p
      const copy = {
        ...p,
        morale: Math.min(100, p.morale + (repelledHorde ? 10 : 6)),
        fatigue: Math.min(95, p.fatigue + 8),
        memories: [...p.memories],
        relationships: { ...p.relationships },
      }
      addPawnMemory(
        copy,
        {
          day: s.day,
          label: `Held the barricade in ${waveLabel} (${kills} infected dropped)`,
          moodDelta: 9,
          remainingHours: 36,
          maxHours: 36,
          tag: 'bond',
        },
        'bond',
      )
      return copy
    })

    const adults = nextPawns.filter((p) => !p.isDependent && p.status !== 'on_raid' && p.hp > 0)
    for (let i = 0; i < adults.length; i++) {
      for (let j = i + 1; j < adults.length; j++) {
        adjustRelationshipPair(adults[i], adults[j], 5, 8)
      }
    }

    const itemNames = items
      .map((it) => ITEM_CATALOG[it.specId]?.name)
      .filter(Boolean)
      .join(', ')

    const entry: LogEntry = {
      id: `wave-${Date.now()}`,
      day: s.day,
      timeStr: formatGameTime(s.minuteOfDay),
      category: 'horde',
      text: `LAST STAND (${waveLabel}): Dropped ${kills} infected!${itemNames ? ` Recovered: ${itemNames}.` : ''}${repelledHorde ? ' Compound horde repelled!' : ''}`,
    }

    set({
      resources: nextResources,
      inventory: items.length > 0 ? [...items, ...s.inventory] : s.inventory,
      compoundGrid: nextGrid,
      pawns: nextPawns,
      zombies: repelledHorde ? [] : s.zombies,
      horde: repelledHorde
        ? { ...s.horde, active: false, incoming: false, remainingToSpawn: 0, threat: 14 }
        : { ...s.horde, threat: Math.max(10, s.horde.threat - 12) },
      logs: [entry, ...s.logs].slice(0, 80),
      stats: {
        ...s.stats,
        zombiesEliminated: s.stats.zombiesEliminated + kills,
        raidsCompleted: s.stats.raidsCompleted + 1,
      },
      waveModalOpen: false,
    })
    scheduleAutoSave(() => get().persistNow())
  },

  chooseRaidOption: (choiceId) => {
    const s = get()
    if (!s.activeRaid || !s.activeRaid.encounter || s.activeRaid.encounter.finished) return
    const sector = getActiveSectorFromList(s.sectors, s.activeSectorId)
    const poiIdx = sector.pois.findIndex((p) => p.id === s.activeRaid!.poiId)
    if (poiIdx < 0) return

    const poi = sector.pois[poiIdx]
    const squad = s.pawns.filter((p) => s.activeRaid!.pawnIds.includes(p.id))
    const outcome = resolveRaidChoice(choiceId, s.activeRaid, poi, squad, s.day)

    const nextCollected = { ...s.activeRaid.collectedLoot }
    for (const [k, v] of Object.entries(outcome.lootGained) as Array<[ResourceKey, number]>) {
      nextCollected[k] = (nextCollected[k] || 0) + v
    }

    const nextCollectedItems = [...(s.activeRaid.collectedItems || [])]
    const gainedAnyLoot = Object.values(outcome.lootGained).some((v) => (v || 0) > 0)
    if (gainedAnyLoot && nextCollectedItems.length < 2) {
      const rolled = rollSpecialPoiItem(
        poi.category,
        s.day,
        poi.name,
        outcome.encounter.finished ? 0.78 : 0.42,
      )
      if (rolled) {
        nextCollectedItems.push(rolled)
      }
    }

    const updatedRaid: ActiveRaid = {
      ...s.activeRaid,
      encounter: outcome.encounter,
      collectedLoot: nextCollected,
      collectedItems: nextCollectedItems,
      ammoAllocated: Math.max(0, s.activeRaid.ammoAllocated - outcome.ammoUsed),
      medkits: Math.max(0, s.activeRaid.medkits - outcome.medkitsUsed),
      noiseGenerated: s.activeRaid.noiseGenerated + outcome.noiseAdded,
      phase: outcome.encounter.finished ? 'returning' : 'encounter',
      progress: outcome.encounter.finished ? 0 : s.activeRaid.progress,
    }

    let nextPawns = s.pawns.map((p) => {
      const updated = outcome.updatedPawns.find((up) => up.id === p.id)
      return updated ? updated : p
    })

    if (outcome.rescuedSurvivor) {
      nextPawns = migratePawnsToPass2([
        ...nextPawns,
        createRescuedSurvivor(nextPawns.length, { day: s.day }),
      ])
    }

    const totalLeft = Object.values(outcome.remainingPoiLoot).reduce(
      (a, b) => a + (b || 0),
      0,
    )
    const nextPois = [...sector.pois]
    nextPois[poiIdx] = {
      ...poi,
      lootRemaining: outcome.remainingPoiLoot,
      status: totalLeft <= 1 ? 'CLEARED' : 'PARTIAL',
      hasTrappedSurvivor: outcome.rescuedSurvivor ? false : poi.hasTrappedSurvivor,
    }

    const nextSectors = s.sectors.map((sec) =>
      sec.id === sector.id ? { ...sec, pois: nextPois } : sec,
    )

    const logs = outcome.rescuedSurvivor
      ? [
          {
            id: `rescue-${Date.now()}`,
            day: s.day,
            timeStr: formatGameTime(s.minuteOfDay),
            category: 'raid' as const,
            text: `Rescued a trapped survivor at ${poi.name}! They have joined your compound.`,
          },
          ...s.logs,
        ].slice(0, 80)
      : s.logs

    set({
      activeRaid: updatedRaid,
      pawns: nextPawns,
      sectors: nextSectors,
      logs,
      stats: {
        ...s.stats,
        zombiesEliminated: s.stats.zombiesEliminated + outcome.zombiesKilled,
        survivorsRescued: s.stats.survivorsRescued + (outcome.rescuedSurvivor ? 1 : 0),
      },
    })
    scheduleAutoSave(() => get().persistNow())
  },

  toggleRaidAutoResolve: () => {
    const s = get()
    if (!s.activeRaid) return
    set({
      activeRaid: { ...s.activeRaid, autoResolve: !s.activeRaid.autoResolve },
    })
  },

  placeBlueprint: (x, y, structure) => {
    const s = get()
    if (x < 0 || y < 0 || x >= COMPOUND_SIZE || y >= COMPOUND_SIZE) {
      return { ok: false, error: 'Out of bounds.' }
    }
    const idx = y * COMPOUND_SIZE + x
    const tile = s.compoundGrid[idx]
    if (!tile) return { ok: false, error: 'Invalid tile.' }
    if (tile.structure !== 'none' || tile.blueprint) {
      return { ok: false, error: 'Tile already occupied.' }
    }

    const spec = STRUCTURE_SPECS[structure]
    if (!spec.buildable) return { ok: false, error: 'Cannot build this type.' }

    for (const [k, cost] of Object.entries(spec.cost) as Array<[ResourceKey, number]>) {
      if ((s.resources[k] || 0) < cost) {
        return { ok: false, error: `Need ${cost} ${k.toUpperCase()}.` }
      }
    }

    const nextResources = { ...s.resources }
    for (const [k, cost] of Object.entries(spec.cost) as Array<[ResourceKey, number]>) {
      nextResources[k] -= cost
    }

    const nextGrid = [...s.compoundGrid]
    if (structure === 'stockpile') {
      nextGrid[idx] = {
        ...tile,
        structure: 'stockpile',
        hp: spec.maxHp,
        maxHp: spec.maxHp,
      }
    } else {
      nextGrid[idx] = {
        ...tile,
        blueprint: structure,
        buildProgress: 0,
      }
    }

    set({ resources: nextResources, compoundGrid: nextGrid })
    scheduleAutoSave(() => get().persistNow())
    return { ok: true }
  },

  demolishTile: (x, y) => {
    const s = get()
    if (x < 0 || y < 0 || x >= COMPOUND_SIZE || y >= COMPOUND_SIZE) return
    const idx = y * COMPOUND_SIZE + x
    const tile = s.compoundGrid[idx]
    if (!tile || (tile.structure === 'none' && !tile.blueprint)) return

    const targetType = tile.blueprint || tile.structure
    const spec = STRUCTURE_SPECS[targetType]
    const nextResources = { ...s.resources }
    const refundMult = tile.blueprint ? 1 : 0.5
    for (const [k, cost] of Object.entries(spec.cost) as Array<[ResourceKey, number]>) {
      nextResources[k] += Math.floor(cost * refundMult)
    }

    const nextGrid = [...s.compoundGrid]
    nextGrid[idx] = {
      ...tile,
      structure: 'none',
      hp: 0,
      maxHp: 0,
      blueprint: undefined,
      buildProgress: undefined,
      growth: undefined,
    }
    set({ resources: nextResources, compoundGrid: nextGrid })
    scheduleAutoSave(() => get().persistNow())
  },

  triggerHordeNow: () => {
    const s = get()
    if (s.horde.active || s.horde.incoming) return
    const sector = getActiveSectorFromList(s.sectors, s.activeSectorId)
    const hottest =
      [...sector.dangerZones].sort((a, b) => b.intensity - a.intensity)[0] || {
        x: 320,
        y: 320,
        label: 'Red Sector',
      }
    const waveNumber = s.horde.waveNumber + 1
    const totalInWave = Math.min(22, 5 + waveNumber * 3)
    set({
      simSpeed: s.simSpeed === 0 ? 1 : s.simSpeed,
      horde: {
        ...s.horde,
        threat: 100,
        incoming: true,
        etaMinutes: 25,
        originX: hottest.x,
        originY: hottest.y,
        originLabel: hottest.label || 'Crimson Zone',
        waveNumber,
        totalInWave,
        remainingToSpawn: totalInWave,
      },
      logs: [
        {
          id: `horde-manual-${Date.now()}`,
          day: s.day,
          timeStr: formatGameTime(s.minuteOfDay),
          category: 'horde' as const,
          text: `NOISE SPIKE: ${totalInWave} infected converging from ${hottest.label || 'Crimson Zone'}! ETA ~25m.`,
        },
        ...s.logs,
      ].slice(0, 80),
    })
  },

  togglePawnJob: (pawnId, job) => {
    set((s) => ({
      pawns: s.pawns.map((p) =>
        p.id === pawnId && !p.isDependent
          ? { ...p, jobs: { ...p.jobs, [job]: !p.jobs[job] } }
          : p,
      ),
    }))
    scheduleAutoSave(() => get().persistNow())
  },

  setPawnWeapon: (pawnId, weapon) => {
    set((s) => ({
      pawns: s.pawns.map((p) =>
        p.id === pawnId && !p.isDependent ? { ...p, weapon } : p,
      ),
    }))
    scheduleAutoSave(() => get().persistNow())
  },

  equipInventoryItem: (uid, pawnId) => {
    const s = get()
    const item = s.inventory.find((it) => it.uid === uid)
    if (!item) return { ok: false, message: 'Item not found in Footlocker.' }
    const spec = ITEM_CATALOG[item.specId]
    if (!spec) return { ok: false, message: 'Unknown item specification.' }
    const pawn = s.pawns.find((p) => p.id === pawnId)
    if (!pawn) return { ok: false, message: 'Survivor not found.' }
    if (pawn.isDependent) {
      return { ok: false, message: `${pawn.name} is a dependent and cannot equip combat gear.` }
    }
    if (!spec.weaponId) {
      return {
        ok: false,
        message: `${spec.name} is a ${spec.category}—gift it to a survivor to boost morale & bonds.`,
      }
    }

    const nextPawns = s.pawns.map((p) => {
      if (p.id !== pawnId) return p
      const copy = {
        ...p,
        weapon: spec.weaponId!,
        morale: Math.min(100, p.morale + 6),
        memories: [...p.memories],
      }
      addPawnMemory(
        copy,
        {
          day: s.day,
          label: `Equipped ${spec.name}`,
          moodDelta: 5,
          remainingHours: 36,
          maxHours: 36,
          tag: 'bond',
        },
        'bond',
      )
      return copy
    })

    const entry: LogEntry = {
      id: `equip-${Date.now()}`,
      day: s.day,
      timeStr: formatGameTime(s.minuteOfDay),
      category: 'system',
      text: `${pawn.name} equipped ${spec.name} (${spec.weaponId.toUpperCase()}).`,
    }

    set({
      pawns: nextPawns,
      inventory: s.inventory.filter((it) => it.uid !== uid),
      logs: [entry, ...s.logs].slice(0, 80),
    })
    scheduleAutoSave(() => get().persistNow())
    return {
      ok: true,
      message: `${pawn.name} equipped ${spec.name} (${spec.weaponId.toUpperCase()}). +6 Morale.`,
    }
  },

  giftInventoryItem: (uid, pawnId, giverId) => {
    const s = get()
    const item = s.inventory.find((it) => it.uid === uid)
    if (!item) return { ok: false, message: 'Item not found in Footlocker.' }
    const spec = ITEM_CATALOG[item.specId]
    if (!spec) return { ok: false, message: 'Unknown item specification.' }
    const recipient = s.pawns.find((p) => p.id === pawnId)
    if (!recipient) return { ok: false, message: 'Recipient survivor not found.' }

    const giver =
      (giverId ? s.pawns.find((p) => p.id === giverId) : undefined) ||
      s.pawns.find((p) => (p.isPlayerMc || p.heroId === 'asher') && p.id !== pawnId && p.hp > 0) ||
      s.pawns.find((p) => p.id !== pawnId && !p.isDependent && p.hp > 0)

    const isDesired = Boolean(recipient.desiredItemIds?.includes(spec.id))
    const mult = isDesired ? 1.55 : 1.0
    const affinityDelta = Math.round(spec.giftAffinity * mult)
    const trustDelta = Math.round((spec.giftAffinity * 0.65) * mult)
    const moraleDelta = Math.round(spec.giftMorale * mult)

    const nextPawns = s.pawns.map((p) => ({
      ...p,
      relationships: { ...p.relationships },
      memories: [...p.memories],
    }))
    const recCopy = nextPawns.find((p) => p.id === recipient.id)!
    const giverCopy = giver ? nextPawns.find((p) => p.id === giver.id) : undefined

    recCopy.morale = Math.min(100, recCopy.morale + moraleDelta)
    if (spec.weaponId && !recCopy.isDependent) {
      recCopy.weapon = spec.weaponId
    }
    if (
      (spec.category === 'tool' || spec.category === 'medical' || spec.category === 'gear') &&
      !recCopy.isDependent
    ) {
      // Specialty tools, medical kits & field gear grant +1 to the matching skill (capped at 10)
      if (spec.tags.includes('build')) recCopy.skills = { ...recCopy.skills, build: Math.min(10, recCopy.skills.build + 1) }
      else if (spec.tags.includes('medical')) recCopy.skills = { ...recCopy.skills, medical: Math.min(10, recCopy.skills.medical + 1) }
      else if (spec.tags.includes('recon') || spec.tags.includes('stealth')) {
        recCopy.skills = { ...recCopy.skills, scavenge: Math.min(10, recCopy.skills.scavenge + 1) }
      }
    }

    if (giverCopy) {
      adjustRelationshipPair(giverCopy, recCopy, affinityDelta, trustDelta)
      giverCopy.morale = Math.min(100, giverCopy.morale + (isDesired ? 8 : 4))
    }

    addPawnMemory(
      recCopy,
      {
        day: s.day,
        label: isDesired
          ? `Treasured gift from ${giverCopy?.name ?? 'Camp'}: ${spec.name}`
          : `Gifted ${spec.name} by ${giverCopy?.name ?? 'Camp'}`,
        moodDelta: Math.min(20, moraleDelta),
        remainingHours: isDesired ? 72 : 48,
        maxHours: isDesired ? 72 : 48,
        tag: 'bond',
      },
      'bond',
    )

    const entry: LogEntry = {
      id: `gift-${Date.now()}`,
      day: s.day,
      timeStr: formatGameTime(s.minuteOfDay),
      category: 'narrative',
      text: isDesired
        ? `${giverCopy?.name ?? 'Compound'} gifted ${recipient.name} a TREASURED WISH: ${spec.name}! (+${affinityDelta} Affinity, +${moraleDelta} Morale)`
        : `${giverCopy?.name ?? 'Compound'} gave ${recipient.name} ${spec.name}. (+${affinityDelta} Affinity, +${moraleDelta} Morale)`,
    }

    set({
      pawns: nextPawns,
      inventory: s.inventory.filter((it) => it.uid !== uid),
      logs: [entry, ...s.logs].slice(0, 80),
    })
    scheduleAutoSave(() => get().persistNow())

    return {
      ok: true,
      isDesired,
      itemName: spec.name,
      affinityDelta,
      trustDelta,
      moraleDelta,
      giverName: giverCopy?.name ?? 'Camp',
      recipientName: recipient.name,
      message: entry.text,
    }
  },

  toggleFamilyGrowth: (pawnId) => {
    const s = get()
    const target = s.pawns.find((p) => p.id === pawnId)
    if (!target || target.isDependent) return
    const partner = findPartnerOf(target, s.pawns)
    const nextVal = !target.familyGrowthAllowed
    set({
      pawns: s.pawns.map((p) => {
        if (p.id === pawnId || (partner && p.id === partner.id)) {
          return {
            ...p,
            familyGrowthAllowed: nextVal,
            familyProgressDays: nextVal ? p.familyProgressDays ?? 0 : 0,
          }
        }
        return p
      }),
    })
    scheduleAutoSave(() => get().persistNow())
  },

  resolveNarrativeEvent: (choiceId) => {
    const s = get()
    const activeEvent = s.storyteller.activeEvent
    if (!activeEvent) return
    const timeStr = formatGameTime(s.minuteOfDay)
    const outcome = applyNarrativeChoice({
      event: activeEvent,
      choiceId,
      day: s.day,
      timeStr,
      pawns: s.pawns,
      resources: s.resources,
      hordeThreat: s.horde.threat,
    })

    const nextPawns = migratePawnsToPass2(outcome.pawns)
    const logEntry: LogEntry = {
      id: `story-${Date.now()}`,
      day: s.day,
      timeStr,
      category: 'narrative',
      text: outcome.logText,
    }

    set({
      pawns: nextPawns,
      resources: outcome.resources,
      horde: { ...s.horde, threat: outcome.hordeThreat },
      storyteller: {
        ...s.storyteller,
        activeEvent: null,
        continuityLog: [outcome.continuityEntry, ...s.storyteller.continuityLog].slice(0, 60),
      },
      logs: [logEntry, ...s.logs].slice(0, 80),
      stats: {
        ...s.stats,
        survivorsRescued: s.stats.survivorsRescued + outcome.recruitedCount,
      },
    })
    scheduleAutoSave(() => get().persistNow())
  },

  triggerNarrativeEventNow: () => {
    const s = get()
    if (s.storyteller.activeEvent) return true
    const candidate = evaluateStorytellerEvent({
      day: s.day,
      minuteOfDay: s.minuteOfDay,
      pawns: s.pawns,
      grid: s.compoundGrid,
      resources: s.resources,
      hordeThreat: s.horde.threat,
      storyteller: s.storyteller,
      settings: s.settings,
      forceTrigger: true,
    })
    if (!candidate) return false
    set({
      storyteller: {
        ...s.storyteller,
        activeEvent: candidate,
        lastEventDay: s.day,
        lastEventMinute: s.minuteOfDay,
        eventCooldowns: {
          ...s.storyteller.eventCooldowns,
          [candidate.definitionId]: s.day,
        },
      },
    })
    return true
  },
}))
