import { Check, Compass, Shield, Sparkles, X } from 'lucide-react'
import { useState } from 'react'
import { CHILD_GROWTH_RATES, SKILL_LABELS, TRAIT_META } from '../data/constants'
import { ASHER_PRESET } from '../data/presets/heroes'
import { useGameStore } from '../store/useGameStore'
import type { ChildGrowthRate, SkillKey } from '../types/game'

export function NewGameModal() {
  const open = useGameStore((s) => s.newGameModalOpen)
  const settings = useGameStore((s) => s.settings)
  const setNewGameModalOpen = useGameStore((s) => s.setNewGameModalOpen)
  const startNewCampaign = useGameStore((s) => s.startNewCampaign)

  const [includeAsher, setIncludeAsher] = useState(settings.startWithAsher)
  const [growthRate, setGrowthRate] = useState<ChildGrowthRate>(settings.childGrowthRate)
  const [keepSector, setKeepSector] = useState(true)

  if (!open) return null

  const handleLaunch = async () => {
    await startNewCampaign({
      includeAsher,
      childGrowthRate: growthRate,
      keepCurrentSector: keepSector,
    })
  }

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) setNewGameModalOpen(false)
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-2.5 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div
        id="new-game-modal"
        className="surface-panel flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-xl"
      >
        <div className="flex items-center justify-between border-b border-[#25303b] bg-[#12171d] px-4 py-3">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-[#d49a3a]" />
            <div>
              <h2 className="text-sm font-bold text-[#eef3f7]">New Campaign Setup</h2>
              <p className="text-[11px] text-[#8c9aa6]">
                Configure starting founder preset, colony growth rate, and sector map
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setNewGameModalOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1c242c] text-[#98a6b3] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {/* Start with Asher Toggle */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#9aa8b5]">
              Hero Founder Preset
            </div>

            <button
              id="toggle-start-with-asher"
              type="button"
              onClick={() => setIncludeAsher((v) => !v)}
              className={`w-full rounded-xl border p-3.5 text-left transition ${
                includeAsher
                  ? 'border-[#d49a3a] bg-[#241d11]'
                  : 'border-[#27323d] bg-[#12171d]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-[#f0ba59]" />
                    <span className="text-sm font-bold text-[#eef3f7]">
                      Start with {ASHER_PRESET.name}
                    </span>
                    <span className="font-tactical rounded bg-[#d49a3a]/25 px-1.5 py-0.5 text-[9px] font-bold text-[#f3c66c]">
                      HERO
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#9eb0c0]">
                    {ASHER_PRESET.summary}
                  </p>
                </div>
                <div
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
                    includeAsher
                      ? 'border-[#d49a3a] bg-[#d49a3a] text-[#111519]'
                      : 'border-[#3a4754] bg-[#0d1013] text-transparent'
                  }`}
                >
                  <Check className="h-4 w-4" />
                </div>
              </div>

              {/* Asher Stats & Traits */}
              <div className="mt-2.5 grid grid-cols-5 gap-1">
                {(Object.keys(SKILL_LABELS) as SkillKey[]).map((sk) => (
                  <div key={sk} className="surface-inset rounded px-1.5 py-1 text-center">
                    <div className="text-[9px] uppercase text-[#7c8b99]">
                      {SKILL_LABELS[sk]}
                    </div>
                    <div className="font-tactical text-xs font-bold text-[#f0ba59]">
                      {ASHER_PRESET.skills[sk]}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-2 flex flex-wrap gap-1.5">
                {ASHER_PRESET.traits.map((tr) => (
                  <span
                    key={tr}
                    className="font-tactical rounded border border-[#d49a3a]/40 bg-[#1a150c] px-2 py-0.5 text-[10px] font-semibold text-[#f3c66c]"
                  >
                    {TRAIT_META[tr].label}
                  </span>
                ))}
                {ASHER_PRESET.backstoryTags.map((tag) => (
                  <span
                    key={tag}
                    className="font-tactical rounded bg-[#182028] px-1.5 py-0.5 text-[10px] text-[#8ea0b0]"
                  >
                    #{tag}
                  </span>
                ))}
              </div>

              {!includeAsher && (
                <p className="mt-2 text-[11px] text-[#8c9aa6]">
                  Off: Start with standard survivors. Asher may still appear later as a rare Nomad Flare recruit event.
                </p>
              )}
            </button>
          </div>

          {/* Dependent Growth Rate */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#9aa8b5]">
              Family & Dependent Growth Rate
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(Object.keys(CHILD_GROWTH_RATES) as ChildGrowthRate[]).map((rate) => {
                const active = growthRate === rate
                return (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setGrowthRate(rate)}
                    className={`rounded-lg border px-2.5 py-2 text-left transition ${
                      active
                        ? 'border-[#6f8c4a] bg-[#1a2617] text-[#c2ea94]'
                        : 'border-[#25303b] bg-[#12171d] text-[#98a6b3]'
                    }`}
                  >
                    <div className="font-tactical text-[11px] font-bold">
                      {CHILD_GROWTH_RATES[rate].label}
                    </div>
                  </button>
                )
              })}
            </div>
            <p className="text-[11px] text-[#7c8b99]">
              {CHILD_GROWTH_RATES[growthRate].description}
            </p>
          </div>

          {/* Map Option */}
          <div className="flex items-center justify-between rounded-lg border border-[#25303b] bg-[#11161c] px-3 py-2.5">
            <div>
              <div className="text-xs font-semibold text-[#e6edf3]">
                Keep Cached Offline Map Sector
              </div>
              <div className="text-[11px] text-[#8c9aa6]">
                Turn off to generate a fresh procedural county map.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setKeepSector((v) => !v)}
              className={`font-tactical rounded-md px-3 py-1.5 text-[11px] font-bold ${
                keepSector
                  ? 'bg-[#6f8c4a] text-[#0d120a]'
                  : 'bg-[#1d252e] text-[#9aa8b5]'
              }`}
            >
              {keepSector ? 'KEEP' : 'NEW MAP'}
            </button>
          </div>

          <button
            id="confirm-new-campaign-btn"
            type="button"
            onClick={handleLaunch}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#c23636] px-4 py-2 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-[#d63e3e]"
          >
            <Shield className="h-4 w-4" />
            Launch Campaign
          </button>
        </div>
      </div>
    </div>
  )
}
