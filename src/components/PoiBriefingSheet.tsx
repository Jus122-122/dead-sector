import {
  AlertTriangle,
  Check,
  Clock,
  Crosshair,
  Home,
  Minus,
  Plus,
  Swords,
  UserPlus,
  Volume2,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  DANGER_META,
  POI_CATEGORY_META,
  RESOURCE_META,
  WEAPON_SPECS,
} from '../data/constants'
import { computeSquadSynergy } from '../lib/relationships'
import { useGameStore } from '../store/useGameStore'
import type { ResourceKey } from '../types/game'

export function PoiBriefingSheet() {
  const sectors = useGameStore((s) => s.sectors)
  const activeSectorId = useGameStore((s) => s.activeSectorId)
  const selectedPoiId = useGameStore((s) => s.selectedPoiId)
  const selectedBuildingId = useGameStore((s) => s.selectedBuildingId)
  const pawns = useGameStore((s) => s.pawns)
  const resources = useGameStore((s) => s.resources)
  const activeRaid = useGameStore((s) => s.activeRaid)
  const selectPoi = useGameStore((s) => s.selectPoi)
  const setSafehouseBuilding = useGameStore((s) => s.setSafehouseBuilding)
  const dispatchRaid = useGameStore((s) => s.dispatchRaid)

  const sector = useMemo(
    () => sectors.find((s) => s.id === activeSectorId) || sectors[0],
    [sectors, activeSectorId],
  )

  const poi = useMemo(
    () => sector.pois.find((p) => p.id === selectedPoiId) || null,
    [sector, selectedPoiId],
  )

  const building = useMemo(
    () =>
      sector.buildings.find(
        (b) => b.id === (selectedBuildingId || poi?.buildingId),
      ) || null,
    [sector, selectedBuildingId, poi],
  )

  const availablePawns = useMemo(
    () => pawns.filter((p) => !p.isDependent && p.hp > 10 && p.status !== 'on_raid'),
    [pawns],
  )

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [medkits, setMedkits] = useState(1)
  const [ammoAlloc, setAmmoAlloc] = useState(10)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  if (!poi && !building) return null

  const safehouseB = sector.buildings.find((b) => b.id === sector.safehouseBuildingId)
  const targetX = poi ? poi.x : building!.center[0]
  const targetY = poi ? poi.y : building!.center[1]
  const distMeters = safehouseB
    ? Math.round(Math.hypot(targetX - safehouseB.center[0], targetY - safehouseB.center[1]))
    : 0
  const travelMins = Math.max(20, Math.min(85, Math.round(distMeters / 16)))
  const isCurrentSafehouse = building?.id === sector.safehouseBuildingId

  // Effective selected squad defaults to first 2 available pawns when user hasn't clicked yet
  const effectiveSquad =
    selectedIds.length > 0
      ? selectedIds.filter((id) => availablePawns.some((p) => p.id === id))
      : availablePawns.slice(0, 2).map((p) => p.id)

  const togglePawn = (id: string) => {
    setErrorMsg(null)
    if (effectiveSquad.includes(id)) {
      if (effectiveSquad.length === 1) return
      setSelectedIds(effectiveSquad.filter((x) => x !== id))
    } else if (effectiveSquad.length < 4) {
      setSelectedIds([...effectiveSquad, id])
    }
  }

  const handleDeploy = () => {
    if (!poi) return
    const res = dispatchRaid({
      poiId: poi.id,
      pawnIds: effectiveSquad,
      medkits: Math.min(medkits, resources.meds),
      ammoAllocated: Math.min(ammoAlloc, resources.ammo),
    })
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not deploy squad.')
    }
  }

  const catMeta = POI_CATEGORY_META[poi ? poi.category : building!.category]
  const dangerMeta = poi ? DANGER_META[poi.danger] : DANGER_META.LOW
  const lootEntries = poi
    ? (Object.entries(poi.lootRemaining) as Array<[ResourceKey, number]>).filter(
        ([, val]) => val > 0,
      )
    : []

  return (
    <div
      id="poi-briefing-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) selectPoi(null, null)
      }}
      className="absolute inset-0 z-20 flex items-end justify-center bg-black/45 p-2.5 sm:p-4"
    >
      <div className="surface-panel max-h-[calc(100%-0.5rem)] w-full max-w-lg overflow-y-auto rounded-xl p-3.5 text-[#dfe5ea]">
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="font-tactical rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                style={{ backgroundColor: catMeta.bgTint, color: catMeta.color }}
              >
                {catMeta.label}
              </span>
              {poi && (
                <span
                  className="font-tactical rounded px-1.5 py-0.5 text-[10px] font-bold"
                  style={{ backgroundColor: dangerMeta.bg, color: dangerMeta.color }}
                >
                  DANGER: {dangerMeta.label}
                </span>
              )}
              {poi && (
                <span className="font-tactical rounded bg-[#1f2730] px-1.5 py-0.5 text-[10px] text-[#98a6b3]">
                  {poi.status}
                </span>
              )}
              {isCurrentSafehouse && (
                <span className="font-tactical rounded bg-[#6f8c4a]/25 px-1.5 py-0.5 text-[10px] font-bold text-[#a9d477]">
                  ACTIVE SAFEHOUSE
                </span>
              )}
            </div>
            <h2 className="mt-1 truncate text-base font-bold text-[#eef3f7]">
              {poi ? poi.name : building?.name || 'Unmarked Structure'}
            </h2>
          </div>

          <button
            type="button"
            aria-label="Close briefing"
            onClick={() => selectPoi(null, null)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#1d242c] text-[#9aa8b5] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tactical Telemetry Row */}
        <div className="mt-2.5 grid grid-cols-3 gap-2">
          <div className="surface-inset rounded-lg px-2.5 py-1.5">
            <div className="flex items-center gap-1 text-[10px] text-[#7c8b99]">
              <Crosshair className="h-3 w-3" /> DISTANCE
            </div>
            <div className="font-tactical text-xs font-bold text-[#dfe5ea]">
              {isCurrentSafehouse ? '0m (HQ)' : `${distMeters}m`}
            </div>
          </div>
          <div className="surface-inset rounded-lg px-2.5 py-1.5">
            <div className="flex items-center gap-1 text-[10px] text-[#7c8b99]">
              <Clock className="h-3 w-3" /> TRAVEL
            </div>
            <div className="font-tactical text-xs font-bold text-[#dfe5ea]">
              {isCurrentSafehouse ? '—' : `~${travelMins}m`}
            </div>
          </div>
          <div className="surface-inset rounded-lg px-2.5 py-1.5">
            <div className="flex items-center gap-1 text-[10px] text-[#7c8b99]">
              <Volume2 className="h-3 w-3" /> NOISE RISK
            </div>
            <div className="font-tactical text-xs font-bold text-[#e6a44e]">
              {poi ? `${poi.noiseRisk}%` : 'LOW'}
            </div>
          </div>
        </div>

        {/* Expected Loot & Trapped Survivor Intel */}
        {poi && !isCurrentSafehouse && (
          <div className="mt-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8c9aa6]">
              Expected Loot Recon
            </div>
            {lootEntries.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {lootEntries.map(([key, qty]) => (
                  <span
                    key={key}
                    className="font-tactical rounded border border-[#2a343f] bg-[#13181e] px-2 py-0.5 text-[11px] font-semibold"
                    style={{ color: RESOURCE_META[key].color }}
                  >
                    {RESOURCE_META[key].short} ~{qty}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-xs text-[#7c8b99]">
                Picked clean — negligible supplies left on site.
              </p>
            )}

            {poi.hasTrappedSurvivor && (
              <div className="mt-2 flex items-center gap-2 rounded-lg border border-[#5a829c]/50 bg-[#152430] px-2.5 py-1.5 text-xs text-[#9fd2f0]">
                <UserPlus className="h-4 w-4 shrink-0" />
                <span>SOS signal detected! Possible trapped survivor inside.</span>
              </div>
            )}
          </div>
        )}

        {/* Squad Dispatch Controls (only for non-safehouse POIs) */}
        {poi && !isCurrentSafehouse && (
          <div className="mt-3 border-t border-[#252f39] pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#b6c2cc]">
                Select Raid Squad ({effectiveSquad.length}/4)
              </span>
              <span className="font-tactical text-[10px] text-[#8c9aa6]">
                {availablePawns.length} ready
              </span>
            </div>

            {(() => {
              const chosenPawns = availablePawns.filter((p) =>
                effectiveSquad.includes(p.id),
              )
              const syn = computeSquadSynergy(chosenPawns)
              if (
                !syn.hasTrustedPair &&
                !syn.hasProtectorAura &&
                !syn.hasSharpEyed
              ) {
                return null
              }
              return (
                <div className="font-tactical mt-1.5 flex flex-wrap gap-1.5 text-[10px]">
                  {syn.hasTrustedPair && (
                    <span className="rounded bg-[#21301b] px-1.5 py-0.5 font-semibold text-[#a9d477]">
                      +10% TRUST SYNERGY
                    </span>
                  )}
                  {syn.hasSharpEyed && (
                    <span className="rounded bg-[#292112] px-1.5 py-0.5 font-semibold text-[#f3c66c]">
                      SHARP-EYED RECON
                    </span>
                  )}
                  {syn.hasProtectorAura && (
                    <span className="rounded bg-[#292112] px-1.5 py-0.5 font-semibold text-[#f3c66c]">
                      PROTECTOR AURA
                    </span>
                  )}
                </div>
              )
            })()}

            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {availablePawns.map((p) => {
                const chosen = effectiveSquad.includes(p.id)
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => togglePawn(p.id)}
                    className={`flex min-h-12 items-center justify-between rounded-lg border px-2.5 py-1.5 text-left transition ${
                      chosen
                        ? 'border-[#d49a3a] bg-[#261f13]'
                        : 'border-[#25303b] bg-[#12171d] hover:border-[#394756]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: p.color }}
                        />
                        <span className="truncate text-xs font-semibold text-[#e6edf3]">
                          {p.callsign}
                        </span>
                      </div>
                      <div className="font-tactical text-[10px] text-[#8c9aa6]">
                        HP {Math.round(p.hp)} · S{p.skills.scavenge}/C{p.skills.combat} ·{' '}
                        {WEAPON_SPECS[p.weapon].label.split(' ').pop()}
                      </div>
                    </div>
                    {chosen && <Check className="h-4 w-4 shrink-0 text-[#d49a3a]" />}
                  </button>
                )
              })}
            </div>

            {/* Kit Loadout Row */}
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <div className="surface-inset flex items-center justify-between rounded-lg px-2.5 py-1.5">
                <div>
                  <div className="text-[10px] text-[#8c9aa6]">MEDKITS</div>
                  <div className="font-tactical text-xs font-bold text-[#e27c7c]">
                    {Math.min(medkits, resources.meds)} / {resources.meds}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setMedkits((m) => Math.max(0, m - 1))}
                    className="flex h-7 w-7 items-center justify-center rounded bg-[#1d252e] text-[#dfe5ea]"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMedkits((m) => Math.min(resources.meds, m + 1))}
                    className="flex h-7 w-7 items-center justify-center rounded bg-[#1d252e] text-[#dfe5ea]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="surface-inset flex items-center justify-between rounded-lg px-2.5 py-1.5">
                <div>
                  <div className="text-[10px] text-[#8c9aa6]">AMMO</div>
                  <div className="font-tactical text-xs font-bold text-[#d49a3a]">
                    {Math.min(ammoAlloc, resources.ammo)} / {resources.ammo}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setAmmoAlloc((a) => Math.max(0, a - 5))}
                    className="flex h-7 w-7 items-center justify-center rounded bg-[#1d252e] text-[#dfe5ea]"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setAmmoAlloc((a) => Math.min(resources.ammo, a + 5))}
                    className="flex h-7 w-7 items-center justify-center rounded bg-[#1d252e] text-[#dfe5ea]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {errorMsg && (
              <div className="mt-2 flex items-center gap-1.5 text-xs text-[#f07575]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>
        )}

        {/* Action Buttons */}
        <div className="mt-3 flex flex-wrap gap-2">
          {poi && !isCurrentSafehouse && (
            <button
              id="deploy-raid-btn"
              type="button"
              disabled={Boolean(activeRaid) || effectiveSquad.length === 0}
              onClick={handleDeploy}
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#b83232] px-4 py-2 text-xs font-bold uppercase tracking-wider text-white shadow transition hover:bg-[#cc3b3b] disabled:cursor-not-allowed disabled:bg-[#3a2626] disabled:text-[#8f7c7c]"
            >
              <Swords className="h-4 w-4" />
              {activeRaid ? 'Squad Already Deployed' : 'Deploy Raid Squad'}
            </button>
          )}

          {building && !isCurrentSafehouse && (
            <button
              id="set-safehouse-btn"
              type="button"
              onClick={() => {
                setSafehouseBuilding(building.id)
                selectPoi(null, null)
              }}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-[#6f8c4a]/60 bg-[#1c2617] px-3.5 py-2 text-xs font-semibold text-[#b3db86] transition hover:bg-[#25331e]"
            >
              <Home className="h-4 w-4" />
              Set Safehouse
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
