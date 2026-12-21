import {
  Baby,
  Check,
  Clock,
  Crosshair,
  Gift,
  Heart,
  Shield,
  Sparkles,
  Users,
} from 'lucide-react'
import { useState } from 'react'
import {
  JOB_KEYS,
  JOB_META,
  RELATIONSHIP_META,
  SKILL_LABELS,
  TRAIT_META,
  WEAPON_SPECS,
} from '../data/constants'
import { ITEM_CATALOG } from '../data/items'
import { findPartnerOf, getActiveMemoryMoodBonus } from '../lib/relationships'
import { useGameStore } from '../store/useGameStore'
import type { SkillKey, WeaponId } from '../types/game'

const WEAPON_LIST: WeaponId[] = ['crowbar', 'pistol', 'shotgun', 'rifle']

export function SurvivorsPanel() {
  const pawns = useGameStore((s) => s.pawns)
  const togglePawnJob = useGameStore((s) => s.togglePawnJob)
  const setPawnWeapon = useGameStore((s) => s.setPawnWeapon)
  const toggleFamilyGrowth = useGameStore((s) => s.toggleFamilyGrowth)
  const [subTab, setSubTab] = useState<'roster' | 'relationships'>('roster')

  const adultPawns = pawns.filter((p) => !p.isDependent)
  const dependentCount = pawns.filter((p) => p.isDependent).length

  return (
    <div className="h-full w-full overflow-y-auto bg-[#0d1013] p-3 sm:p-4">
      <div className="mx-auto max-w-4xl space-y-4">
        {/* Sub-navigation: Duties & Roster vs Relationships & Memories */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-[#25303b] bg-[#11161c] p-1">
            <button
              id="survivors-tab-roster"
              type="button"
              onClick={() => setSubTab('roster')}
              className={`rounded-md px-3 py-1.5 text-xs font-bold transition ${
                subTab === 'roster'
                  ? 'bg-[#212b35] text-[#f0ba59]'
                  : 'text-[#8c9aa6] hover:text-white'
              }`}
            >
              Jobs & Roster
            </button>
            <button
              id="survivors-tab-relationships"
              type="button"
              onClick={() => setSubTab('relationships')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition ${
                subTab === 'relationships'
                  ? 'bg-[#212b35] text-[#f0ba59]'
                  : 'text-[#8c9aa6] hover:text-white'
              }`}
            >
              <Heart className="h-3.5 w-3.5 text-[#e6985e]" />
              Relationships & Memories
            </button>
          </div>
          <span className="font-tactical rounded bg-[#1b242c] px-2 py-1 text-[10px] font-bold text-[#a7d176]">
            {adultPawns.length} ADULTS{dependentCount > 0 ? ` · ${dependentCount} CHILD` : ''}
          </span>
        </div>

        {subTab === 'roster' && (
          <>
            {/* Job Priority Matrix */}
            <section className="surface-panel rounded-xl p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#eef3f7]">Job Priority Matrix</h2>
                  <p className="text-[11px] text-[#8c9aa6]">
                    Toggle colony duties. Adult survivors execute enabled tasks in the 24×24 compound.
                  </p>
                </div>
              </div>

              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[460px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#25303b]">
                      <th className="py-1.5 pr-2 text-[10px] font-bold uppercase tracking-wider text-[#8c9aa6]">
                        Survivor
                      </th>
                      {JOB_KEYS.map((job) => (
                        <th
                          key={job}
                          className="font-tactical px-1 py-1.5 text-center text-[10px] font-bold text-[#9aa8b5]"
                        >
                          {JOB_META[job].short}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1d252e]">
                    {pawns.map((pawn) => (
                      <tr key={pawn.id}>
                        <td className="py-2 pr-2">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: pawn.color }}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-xs font-semibold text-[#e6edf3]">
                                  {pawn.callsign}
                                </span>
                                {pawn.isPlayerMc && (
                                  <span className="font-tactical rounded bg-[#6f8c4a]/30 px-1 text-[9px] font-bold text-[#c2ee8e]">
                                    MC
                                  </span>
                                )}
                                {pawn.isHero && (
                                  <span className="font-tactical rounded bg-[#d49a3a]/25 px-1 text-[9px] font-bold text-[#f3c66c]">
                                    HERO
                                  </span>
                                )}
                                {pawn.isDependent && (
                                  <span className="font-tactical rounded bg-[#5a829c]/30 px-1 text-[9px] font-bold text-[#9cd4f5]">
                                    CHILD
                                  </span>
                                )}
                              </div>
                              <div className="font-tactical truncate text-[10px] text-[#7c8b99]">
                                {pawn.status === 'on_raid' ? 'ON RAID' : pawn.currentTaskLabel}
                              </div>
                            </div>
                          </div>
                        </td>
                        {JOB_KEYS.map((job) => {
                          const enabled = pawn.jobs[job]
                          return (
                            <td key={job} className="px-1 py-1.5 text-center">
                              <button
                                type="button"
                                disabled={Boolean(pawn.isDependent)}
                                aria-label={`${pawn.callsign} ${JOB_META[job].label}`}
                                onClick={() => togglePawnJob(pawn.id, job)}
                                className={`mx-auto flex h-9 w-9 items-center justify-center rounded-lg border transition active:scale-95 disabled:opacity-30 ${
                                  enabled
                                    ? 'border-[#6f8c4a] bg-[#21301b] text-[#b4e07e]'
                                    : 'border-[#25303b] bg-[#12171d] text-[#45515e]'
                                }`}
                              >
                                {enabled ? <Check className="h-4 w-4" /> : '—'}
                              </button>
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Individual Survivor Roster Cards */}
            <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {pawns.map((pawn) => {
                const hpPct = Math.round((pawn.hp / pawn.maxHp) * 100)
                const memMood = getActiveMemoryMoodBonus(pawn)
                const partner = findPartnerOf(pawn, pawns)
                const desiredNames = (pawn.desiredItemIds || [])
                  .map((id) => ITEM_CATALOG[id]?.name)
                  .filter(Boolean)
                return (
                  <div
                    key={pawn.id}
                    className={`surface-panel rounded-xl p-3.5 ${
                      pawn.isHero ? 'border-[#d49a3a]/45' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="flex h-10 w-10 items-center justify-center rounded-full text-xs font-extrabold text-[#0d1013]"
                          style={{ backgroundColor: pawn.color }}
                        >
                          {pawn.callsign.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold text-[#eef3f7]">
                              {pawn.name}
                            </span>
                            {pawn.isPlayerMc && (
                              <span className="font-tactical rounded border border-[#6f8c4a]/60 bg-[#203018] px-1.5 py-0.5 text-[9px] font-bold text-[#c2ee8e]">
                                MC · YOU
                              </span>
                            )}
                            {pawn.isHero && (
                              <span className="font-tactical rounded bg-[#d49a3a]/25 px-1.5 py-0.5 text-[9px] font-bold text-[#f3c66c]">
                                HERO
                              </span>
                            )}
                            {pawn.isDependent && (
                              <span className="font-tactical rounded bg-[#5a829c]/30 px-1.5 py-0.5 text-[9px] font-bold text-[#9cd4f5]">
                                DEPENDENT
                              </span>
                            )}
                          </div>
                          <div className="font-tactical text-[10px] uppercase text-[#8c9aa6]">
                            Age {pawn.age} · {pawn.currentTaskLabel}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`font-tactical rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                          pawn.status === 'on_raid'
                            ? 'bg-[#d49a3a]/25 text-[#f0ba59]'
                            : pawn.status === 'downed'
                              ? 'bg-[#c23636]/25 text-[#ff8787]'
                              : 'bg-[#6f8c4a]/20 text-[#a7d176]'
                        }`}
                      >
                        {pawn.status.replace('_', ' ')}
                      </span>
                    </div>

                    {/* Vitals Bars */}
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <VitalBar
                        label="HP"
                        value={`${Math.round(pawn.hp)}/${pawn.maxHp}`}
                        pct={hpPct}
                        color={hpPct > 60 ? '#7da852' : hpPct > 30 ? '#d49a3a' : '#d93838'}
                      />
                      <VitalBar
                        label={`Morale${memMood !== 0 ? ` (${memMood > 0 ? '+' : ''}${memMood})` : ''}`}
                        value={`${Math.round(pawn.morale)}%`}
                        pct={pawn.morale}
                        color="#5fa3c7"
                      />
                      <VitalBar
                        label="Hunger"
                        value={`${Math.round(pawn.hunger)}%`}
                        pct={pawn.hunger}
                        color={pawn.hunger > 70 ? '#d9534f' : '#b58453'}
                      />
                      <VitalBar
                        label="Fatigue"
                        value={`${Math.round(pawn.fatigue)}%`}
                        pct={pawn.fatigue}
                        color={pawn.fatigue > 75 ? '#d9534f' : '#8e9ba8'}
                      />
                    </div>

                    {/* Dependent Maturation Bar */}
                    {pawn.isDependent && (
                      <div className="mt-2.5 rounded-lg border border-[#324a5e] bg-[#111c24] p-2">
                        <div className="flex items-center justify-between text-[10px] text-[#9bd1f0]">
                          <span className="inline-flex items-center gap-1 font-semibold">
                            <Baby className="h-3.5 w-3.5" /> Growing into Junior Scout
                          </span>
                          <span className="font-tactical font-bold">
                            {Math.round(pawn.growthProgress ?? 0)}%
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#1a2833]">
                          <div
                            className="h-full bg-[#6ba8cf]"
                            style={{ width: `${Math.min(100, pawn.growthProgress ?? 0)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Skills Strip */}
                    <div className="mt-3 grid grid-cols-5 gap-1">
                      {(Object.keys(SKILL_LABELS) as SkillKey[]).map((sk) => (
                        <div key={sk} className="surface-inset rounded px-1.5 py-1 text-center">
                          <div className="text-[9px] uppercase text-[#7b8a99]">
                            {SKILL_LABELS[sk]}
                          </div>
                          <div className="font-tactical text-xs font-bold text-[#e6edf3]">
                            {pawn.skills[sk]}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Traits & Backstory Tags */}
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {pawn.traits.map((tr) => {
                        const meta = TRAIT_META[tr]
                        return (
                          <span
                            key={tr}
                            title={meta.effect}
                            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold ${
                              meta.tone === 'hero'
                                ? 'border-[#d49a3a]/60 bg-[#261f11] text-[#f3c66c]'
                                : 'border-[#2a3642] bg-[#141a21] text-[#c5d1dc]'
                            }`}
                          >
                            <Sparkles className="h-2.5 w-2.5 text-[#d49a3a]" />
                            {meta.label}
                          </span>
                        )
                      })}
                      {pawn.backstoryTags?.map((tag) => (
                        <span
                          key={tag}
                          className="font-tactical rounded bg-[#151c24] px-1.5 py-0.5 text-[9px] text-[#7f91a3]"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>

                    {/* Treasured / Desired Items Wishlist */}
                    {desiredNames.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1 rounded-lg border border-[#2a323c] bg-[#10151b] px-2 py-1.5 text-[10px]">
                        <span className="inline-flex items-center gap-1 font-bold text-[#f0ba59]">
                          <Gift className="h-3 w-3" /> Wishes for:
                        </span>
                        <span className="text-[#c5d1dc]">{desiredNames.join(' · ')}</span>
                      </div>
                    )}

                    {/* Partner quick chip */}
                    {partner && (
                      <div className="mt-2 flex items-center justify-between rounded-lg border border-[#523929] bg-[#1d1510] px-2.5 py-1.5 text-[11px]">
                        <span className="inline-flex items-center gap-1.5 text-[#f0b484]">
                          <Heart className="h-3.5 w-3.5" /> Partner: <strong>{partner.callsign}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleFamilyGrowth(pawn.id)}
                          className={`font-tactical rounded px-2 py-0.5 text-[10px] font-bold transition ${
                            pawn.familyGrowthAllowed
                              ? 'bg-[#6f8c4a] text-[#0d120a]'
                              : 'bg-[#26201c] text-[#b39c8d]'
                          }`}
                        >
                          {pawn.familyGrowthAllowed ? 'ALLOW FAMILY' : 'AVOID FAMILY'}
                        </button>
                      </div>
                    )}

                    {/* Loadout Weapon Selector (Adults only) */}
                    {!pawn.isDependent && (
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#232d37] pt-2.5">
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-[#8c9aa6]">
                          <Crosshair className="h-3.5 w-3.5 text-[#d49a3a]" /> Weapon
                        </span>
                        <div className="flex flex-wrap gap-1">
                          {WEAPON_LIST.map((wId) => {
                            const active = pawn.weapon === wId
                            return (
                              <button
                                key={wId}
                                type="button"
                                onClick={() => setPawnWeapon(pawn.id, wId)}
                                className={`font-tactical rounded px-2 py-1 text-[10px] font-bold transition ${
                                  active
                                    ? 'bg-[#d49a3a] text-[#111519]'
                                    : 'bg-[#171e26] text-[#8c9aa6] hover:text-white'
                                }`}
                              >
                                {WEAPON_SPECS[wId].label.split(' ').pop()}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </section>
          </>
        )}

        {subTab === 'relationships' && (
          <section className="space-y-3">
            <div className="surface-panel rounded-xl p-3.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#eef3f7]">
                <Users className="h-4 w-4 text-[#e6985e]" />
                Bonds, Quarters & Lover’s Embrace
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#8c9aa6]">
                High-trust pairs (Trust ≥ 65 or Partner) gain <strong className="text-[#a9d477]">+10% raid effectiveness</strong>. Partners resting in an enclosed private <strong className="text-[#f0b484]">Double Bed</strong> trigger <strong className="text-[#f0b484]">Lover’s Embrace (+20 Morale for 48h)</strong> and heal trauma faster—decoupled from family growth via each couple’s <strong className="text-[#dfe5ea]">Avoid / Allow Family</strong> toggle below.
              </p>
            </div>

            {pawns.map((pawn) => {
              const partner = findPartnerOf(pawn, pawns)
              const relEntries = Object.entries(pawn.relationships || {})
                .map(([otherId, rel]) => ({
                  other: pawns.find((x) => x.id === otherId),
                  rel,
                }))
                .filter((x): x is { other: (typeof pawns)[number]; rel: typeof x.rel } =>
                  Boolean(x.other),
                )
                .sort((a, b) => b.rel.affinity - a.rel.affinity)

              return (
                <div key={pawn.id} className="surface-panel rounded-xl p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: pawn.color }}
                      />
                      <h3 className="text-sm font-bold text-[#eef3f7]">{pawn.name}</h3>
                      {pawn.isPlayerMc && (
                        <span className="font-tactical rounded border border-[#6f8c4a]/60 bg-[#203018] px-1.5 py-0.5 text-[9px] font-bold text-[#c2ee8e]">
                          MC · YOU
                        </span>
                      )}
                      {pawn.isHero && (
                        <span className="font-tactical rounded bg-[#d49a3a]/25 px-1.5 py-0.5 text-[9px] font-bold text-[#f3c66c]">
                          HERO
                        </span>
                      )}
                    </div>

                    {partner && (
                      <div className="flex items-center gap-2">
                        <span className="font-tactical text-[10px] text-[#f0b484]">
                          Family Progress: {pawn.familyProgressDays ?? 0}d
                        </span>
                        <button
                          id={`family-toggle-${pawn.id}`}
                          type="button"
                          onClick={() => toggleFamilyGrowth(pawn.id)}
                          className={`font-tactical rounded-md border px-2.5 py-1 text-[10px] font-bold transition ${
                            pawn.familyGrowthAllowed
                              ? 'border-[#6f8c4a] bg-[#21301b] text-[#b4e07e]'
                              : 'border-[#3a4754] bg-[#161d25] text-[#9aa8b5]'
                          }`}
                        >
                          {pawn.familyGrowthAllowed ? 'Allow Family: ON' : 'Avoid Family: ON'}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Relationship Grid */}
                  <div className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {relEntries.map(({ other, rel }) => {
                      const meta = RELATIONSHIP_META[rel.status]
                      return (
                        <div
                          key={other.id}
                          className="surface-inset flex items-center justify-between rounded-lg px-2.5 py-1.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-semibold text-[#dfe5ea]">
                                {other.name}
                              </span>
                              <span
                                className="font-tactical rounded px-1.5 py-0.5 text-[9px] font-bold uppercase"
                                style={{ backgroundColor: meta.bg, color: meta.color }}
                              >
                                {meta.label}
                              </span>
                            </div>
                            <div className="font-tactical text-[10px] text-[#8c9aa6]">
                              Affinity {rel.affinity >= 0 ? `+${rel.affinity}` : rel.affinity} · Trust{' '}
                              {rel.trust}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {/* Active Memories */}
                  <div className="mt-3 border-t border-[#222c36] pt-2.5">
                    <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#8c9aa6]">
                      Active Memories & Mood Modifiers
                    </div>
                    {pawn.memories && pawn.memories.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {pawn.memories.map((mem) => (
                          <div
                            key={mem.id}
                            className="inline-flex items-center gap-1.5 rounded-md border border-[#273340] bg-[#11161c] px-2 py-1 text-[11px]"
                          >
                            <span
                              className={`font-tactical font-bold ${
                                mem.moodDelta > 0
                                  ? 'text-[#9bd173]'
                                  : mem.moodDelta < 0
                                    ? 'text-[#f07d7d]'
                                    : 'text-[#9aa8b5]'
                              }`}
                            >
                              {mem.moodDelta > 0 ? `+${mem.moodDelta}` : mem.moodDelta}
                            </span>
                            <span className="text-[#cfd8e0]">{mem.label}</span>
                            {mem.remainingHours !== undefined && (
                              <span className="font-tactical inline-flex items-center gap-0.5 text-[9px] text-[#7c8b99]">
                                <Clock className="h-2.5 w-2.5" />
                                {Math.ceil(mem.remainingHours)}h
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] text-[#6d7c8a]">
                        No recent emotional memories recorded yet.
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </section>
        )}

        <div className="flex flex-wrap items-center justify-center gap-4 pb-2 text-[11px] text-[#6d7c8a]">
          <span className="inline-flex items-center gap-1">
            <Heart className="h-3 w-3 text-[#e6985e]" /> Private Double Bed enables full Lover’s Embrace (+20)
          </span>
          <span className="inline-flex items-center gap-1">
            <Shield className="h-3 w-3 text-[#d49a3a]" /> High-trust pairs gain +10% raid synergy
          </span>
        </div>
      </div>
    </div>
  )
}

function VitalBar({
  label,
  value,
  pct,
  color,
}: {
  label: string
  value: string
  pct: number
  color: string
}) {
  return (
    <div>
      <div className="flex items-center justify-between text-[10px]">
        <span className="text-[#8c9aa6]">{label}</span>
        <span className="font-tactical font-bold text-[#cfd8e0]">{value}</span>
      </div>
      <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-[#1a222a]">
        <div
          className="h-full transition-all"
          style={{ width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: color }}
        />
      </div>
    </div>
  )
}
