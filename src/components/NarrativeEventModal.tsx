import { BookOpen, Heart, Shield, Sparkles, Users } from 'lucide-react'
import { RESOURCE_META } from '../data/constants'
import { useGameStore } from '../store/useGameStore'
import type { ResourceKey } from '../types/game'

export function NarrativeEventModal() {
  const activeEvent = useGameStore((s) => s.storyteller.activeEvent)
  const resources = useGameStore((s) => s.resources)
  const resolveNarrativeEvent = useGameStore((s) => s.resolveNarrativeEvent)

  if (!activeEvent) return null

  const categoryMeta =
    activeEvent.category === 'relationship'
      ? { label: 'RELATIONSHIP BEAT', color: '#e6985e', bg: 'rgba(230, 152, 94, 0.2)', Icon: Heart }
      : activeEvent.category === 'hero'
        ? { label: 'HERO BEAT — ASHER', color: '#f0ba59', bg: 'rgba(240, 186, 89, 0.2)', Icon: Sparkles }
        : activeEvent.category === 'population'
          ? { label: 'POPULATION & SHELTER', color: '#6ba8cf', bg: 'rgba(107, 168, 207, 0.2)', Icon: Users }
          : { label: 'SURVIVAL DILEMMA', color: '#d9534f', bg: 'rgba(217, 83, 79, 0.2)', Icon: Shield }

  const Icon = categoryMeta.Icon

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-2.5 backdrop-blur-xs sm:items-center sm:p-4">
      <div
        id="narrative-event-modal"
        className="surface-panel flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-xl"
      >
        {/* Header */}
        <div className="border-b border-[#26313c] bg-[#12171d] px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <span
              className="font-tactical inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[10px] font-bold tracking-wider"
              style={{ backgroundColor: categoryMeta.bg, color: categoryMeta.color }}
            >
              <Icon className="h-3.5 w-3.5" />
              {categoryMeta.label}
            </span>
            <span className="font-tactical flex items-center gap-1 text-[10px] text-[#7c8b99]">
              <BookOpen className="h-3 w-3" /> SIM PAUSED
            </span>
          </div>
          <h2 className="mt-1.5 text-base font-bold text-[#eef3f7]">
            {activeEvent.title}
          </h2>
          {(activeEvent.pawnAName || activeEvent.pawnBName) && (
            <div className="font-tactical mt-1 flex flex-wrap gap-1.5 text-[10px] text-[#9aa8b5]">
              {activeEvent.pawnAName && (
                <span className="rounded bg-[#1a222b] px-1.5 py-0.5 text-[#dfe5ea]">
                  {activeEvent.pawnAName}
                </span>
              )}
              {activeEvent.pawnBName && (
                <span className="rounded bg-[#1a222b] px-1.5 py-0.5 text-[#dfe5ea]">
                  {activeEvent.pawnBName}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Narrative Body & Choices */}
        <div className="flex-1 space-y-3.5 overflow-y-auto p-4">
          <p className="rounded-lg border border-[#222c36] bg-[#0b0e12] p-3.5 text-xs leading-relaxed text-[#d7e0e8] sm:text-sm">
            {activeEvent.description}
          </p>

          <div className="space-y-2">
            {activeEvent.choices.map((choice) => {
              const missingResources: string[] = []
              if (choice.requiresResource) {
                for (const [k, cost] of Object.entries(choice.requiresResource) as Array<
                  [ResourceKey, number]
                >) {
                  if ((resources[k] || 0) < cost) {
                    missingResources.push(`${cost} ${RESOURCE_META[k].short}`)
                  }
                }
              }
              const disabled = missingResources.length > 0

              return (
                <button
                  key={choice.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => resolveNarrativeEvent(choice.id)}
                  className="w-full rounded-lg border border-[#2d3946] bg-[#151c24] p-3 text-left transition hover:border-[#d49a3a]/70 hover:bg-[#1c2530] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <div className="text-xs font-bold text-[#eef3f7] sm:text-sm">
                    {choice.resolvedLabel}
                  </div>
                  <div className="font-tactical mt-1 text-[10px] text-[#b3c2cf]">
                    {disabled
                      ? `Requires: ${missingResources.join(', ')}`
                      : choice.resolvedPreview}
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
