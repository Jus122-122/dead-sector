import {
  Activity,
  Bot,
  Heart,
  Package,
  ShieldAlert,
  Swords,
  Volume2,
  X,
} from 'lucide-react'
import { RESOURCE_META } from '../data/constants'
import { ITEM_CATALOG } from '../data/items'
import { useGameStore } from '../store/useGameStore'
import type { ResourceKey } from '../types/game'

export function TacticalRaidModal() {
  const raidModalOpen = useGameStore((s) => s.raidModalOpen)
  const activeRaid = useGameStore((s) => s.activeRaid)
  const pawns = useGameStore((s) => s.pawns)
  const setRaidModalOpen = useGameStore((s) => s.setRaidModalOpen)
  const chooseRaidOption = useGameStore((s) => s.chooseRaidOption)
  const toggleRaidAutoResolve = useGameStore((s) => s.toggleRaidAutoResolve)

  if (!raidModalOpen || !activeRaid) return null

  const squad = pawns.filter((p) => activeRaid.pawnIds.includes(p.id))
  const enc = activeRaid.encounter
  const collectedEntries = (
    Object.entries(activeRaid.collectedLoot) as Array<[ResourceKey, number]>
  ).filter(([, qty]) => qty > 0)
  const collectedItems = activeRaid.collectedItems || []

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) setRaidModalOpen(false)
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="surface-panel flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-xl">
        {/* Top Bar */}
        <div className="flex items-center justify-between border-b border-[#25303b] bg-[#12171d] px-4 py-3">
          <div className="flex items-center gap-2">
            <Swords className="h-4 w-4 text-[#d49a3a]" />
            <div>
              <h2 className="text-sm font-bold text-[#eef3f7]">
                {enc ? enc.title : `Tactical Op — ${activeRaid.poiName}`}
              </h2>
              <div className="font-tactical text-[10px] uppercase text-[#8c9aa6]">
                {activeRaid.phase === 'outbound'
                  ? `Approaching target (${Math.round(activeRaid.progress * 100)}%)`
                  : activeRaid.phase === 'encounter'
                    ? 'Active Contact — Issue Tactical Orders'
                    : `Returning to Safehouse (${Math.round(activeRaid.progress * 100)}%)`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {activeRaid.phase === 'encounter' && enc && !enc.finished && (
              <button
                type="button"
                onClick={toggleRaidAutoResolve}
                className={`font-tactical flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-bold transition ${
                  activeRaid.autoResolve
                    ? 'border-[#d49a3a] bg-[#2e2313] text-[#f3c66c]'
                    : 'border-[#2c3845] bg-[#182028] text-[#98a6b3]'
                }`}
              >
                <Bot className="h-3.5 w-3.5" />
                {activeRaid.autoResolve ? 'AUTO ON' : 'AUTO'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setRaidModalOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1c242c] text-[#98a6b3] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {/* Squad Strip */}
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {squad.map((p) => {
              const hpPct = Math.max(0, Math.round((p.hp / p.maxHp) * 100))
              return (
                <div key={p.id} className="surface-inset rounded-lg px-2 py-1.5">
                  <div className="flex items-center justify-between">
                    <span className="truncate text-xs font-semibold text-[#e6edf3]">
                      {p.callsign}
                    </span>
                    <span className="font-tactical text-[10px] text-[#98a6b3]">
                      {Math.round(p.hp)}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#1d252d]">
                    <div
                      className="h-full transition-all"
                      style={{
                        width: `${hpPct}%`,
                        backgroundColor:
                          hpPct > 60 ? '#7da852' : hpPct > 30 ? '#d49a3a' : '#d93838',
                      }}
                    />
                  </div>
                </div>
              )
            })}
          </div>

          {/* Encounter Telemetry */}
          <div className="mt-3 grid grid-cols-4 gap-1.5">
            <div className="surface-inset rounded-lg px-2 py-1.5 text-center">
              <div className="flex items-center justify-center gap-1 text-[9px] text-[#8c9aa6]">
                <ShieldAlert className="h-3 w-3 text-[#d9534f]" /> HOSTILES
              </div>
              <div className="font-tactical text-sm font-bold text-[#ff8a8a]">
                {enc ? enc.zombieCount : '—'}
              </div>
            </div>
            <div className="surface-inset rounded-lg px-2 py-1.5 text-center">
              <div className="flex items-center justify-center gap-1 text-[9px] text-[#8c9aa6]">
                <Volume2 className="h-3 w-3 text-[#d49a3a]" /> NOISE
              </div>
              <div className="font-tactical text-sm font-bold text-[#f0ba59]">
                {enc ? `${enc.noiseLevel}%` : `${activeRaid.noiseGenerated}%`}
              </div>
            </div>
            <div className="surface-inset rounded-lg px-2 py-1.5 text-center">
              <div className="flex items-center justify-center gap-1 text-[9px] text-[#8c9aa6]">
                <Activity className="h-3 w-3 text-[#d49a3a]" /> AMMO
              </div>
              <div className="font-tactical text-sm font-bold text-[#dfe5ea]">
                {activeRaid.ammoAllocated}
              </div>
            </div>
            <div className="surface-inset rounded-lg px-2 py-1.5 text-center">
              <div className="flex items-center justify-center gap-1 text-[9px] text-[#8c9aa6]">
                <Heart className="h-3 w-3 text-[#d9534f]" /> MEDS
              </div>
              <div className="font-tactical text-sm font-bold text-[#dfe5ea]">
                {activeRaid.medkits}
              </div>
            </div>
          </div>

          {/* Collected Haul */}
          <div className="mt-3 rounded-lg border border-[#24303a] bg-[#10151a] p-2.5">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#8c9aa6]">
              <Package className="h-3.5 w-3.5 text-[#7da852]" /> Squad Pack Haul
            </div>
            {collectedEntries.length > 0 || collectedItems.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {collectedEntries.map(([k, qty]) => (
                  <span
                    key={k}
                    className="font-tactical rounded bg-[#182028] px-2 py-0.5 text-[11px] font-semibold"
                    style={{ color: RESOURCE_META[k].color }}
                  >
                    +{qty} {RESOURCE_META[k].short}
                  </span>
                ))}
                {collectedItems.map((it) => {
                  const spec = ITEM_CATALOG[it.specId]
                  if (!spec) return null
                  return (
                    <span
                      key={it.uid}
                      className="font-tactical rounded border border-[#d49a3a]/60 bg-[#2a2010] px-2 py-0.5 text-[11px] font-bold text-[#f5cb75]"
                    >
                      ★ {spec.name}
                    </span>
                  )
                })}
              </div>
            ) : (
              <div className="mt-1 text-xs text-[#6f7e8c]">No supplies bagged yet.</div>
            )}
          </div>

          {/* Encounter Log */}
          {enc && (
            <div className="mt-3 space-y-1.5 rounded-lg border border-[#222c36] bg-[#0b0e12] p-3">
              {enc.log.map((line, idx) => (
                <p
                  key={idx}
                  className={`text-xs leading-relaxed ${
                    idx === enc.log.length - 1 ? 'font-medium text-[#e6edf3]' : 'text-[#8997a5]'
                  }`}
                >
                  › {line}
                </p>
              ))}
            </div>
          )}

          {/* Tactical Choice Nodes */}
          {activeRaid.phase === 'encounter' && enc && !enc.finished && (
            <div className="mt-3 space-y-2">
              {enc.choices.map((choice) => {
                const accent =
                  choice.kind === 'stealth'
                    ? 'border-[#6f8c4a]/60 bg-[#172115] hover:bg-[#1f2d1b]'
                    : choice.kind === 'combat'
                      ? 'border-[#d49a3a]/60 bg-[#241d12] hover:bg-[#302617]'
                      : choice.kind === 'breach'
                        ? 'border-[#c23636]/60 bg-[#261414] hover:bg-[#331a1a]'
                        : choice.kind === 'rescue'
                          ? 'border-[#5a829c]/70 bg-[#13222e] hover:bg-[#192f40]'
                          : choice.kind === 'medkit'
                            ? 'border-[#7da852]/60 bg-[#152418] hover:bg-[#1d3121]'
                            : 'border-[#3a4754] bg-[#171e26] hover:bg-[#202933]'
                return (
                  <button
                    key={choice.id}
                    type="button"
                    disabled={choice.disabled}
                    onClick={() => chooseRaidOption(choice.id)}
                    className={`w-full rounded-lg border p-3 text-left transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 ${accent}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#eef3f7]">
                        {choice.label}
                      </span>
                      <span className="font-tactical text-[10px] text-[#b4c0cb]">
                        +{choice.noiseDelta} NOISE
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#9aa8b5]">
                      {choice.disabledReason || choice.detail}
                    </p>
                  </button>
                )
              })}
            </div>
          )}

          {activeRaid.phase === 'returning' && (
            <div className="mt-3 rounded-lg border border-[#6f8c4a]/50 bg-[#162115] p-3 text-center">
              <p className="text-xs font-semibold text-[#bce38e]">
                Squad is extracting back to the Safehouse ({Math.round(activeRaid.progress * 100)}%).
              </p>
              <button
                type="button"
                onClick={() => setRaidModalOpen(false)}
                className="mt-2 rounded-lg bg-[#6f8c4a] px-4 py-2 text-xs font-bold text-[#0c1109]"
              >
                Track Extraction on Map
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
