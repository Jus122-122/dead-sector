import rawEvents from '../data/events.json'
import { CHILD_GROWTH_RATES } from '../data/constants'
import { createAsherPawn } from '../data/presets/heroes'
import type {
  ActiveNarrativeEvent,
  CompoundTile,
  ContinuityEntry,
  GameSettings,
  NarrativeEventDefinition,
  Pawn,
  ResourceBundle,
  ResourceKey,
  StorytellerState,
} from '../types/game'
import {
  createDependentChild,
  createRescuedSurvivor,
} from './compoundGen'
import {
  addPawnMemory,
  adjustRelationshipPair,
  evaluatePrivateShelterRoom,
  findPartnerOf,
} from './relationships'

export const NARRATIVE_EVENTS = rawEvents as unknown as NarrativeEventDefinition[]

export function createInitialStorytellerState(): StorytellerState {
  return {
    lastEventDay: 0,
    lastEventMinute: 0,
    eventCooldowns: {},
    activeEvent: null,
    continuityLog: [],
  }
}

export function findFamilyReadyCouple(
  pawns: Pawn[],
  grid: CompoundTile[],
  resources: ResourceBundle,
  settings: GameSettings,
): [Pawn, Pawn] | null {
  if (resources.food < 10 || resources.water < 10) return null
  const rateSpec = CHILD_GROWTH_RATES[settings.childGrowthRate]

  // Must have at least one private enclosed double_bed
  const hasPrivateDoubleBed = grid.some((t) => {
    if (t.structure !== 'double_bed' || t.hp <= 0) return false
    const room = evaluatePrivateShelterRoom(grid, t.x, t.y)
    return room.enclosed && room.otherBedsInRoom === 0
  })
  if (!hasPrivateDoubleBed) return null

  const seen = new Set<string>()
  for (const p of pawns) {
    if (p.isDependent || p.hp <= 0 || seen.has(p.id)) continue
    const partner = findPartnerOf(p, pawns)
    if (!partner || partner.isDependent || partner.hp <= 0) continue
    seen.add(p.id)
    seen.add(partner.id)

    if (
      p.familyGrowthAllowed &&
      partner.familyGrowthAllowed &&
      p.morale > 70 &&
      partner.morale > 70 &&
      (p.familyProgressDays ?? 0) >= rateSpec.familyDaysRequired
    ) {
      return [p, partner]
    }
  }
  return null
}

function interpolateText(
  text: string,
  vars: { pawnA?: string; pawnB?: string; hero?: string },
): string {
  return text
    .replaceAll('{{pawnA}}', vars.pawnA || 'a survivor')
    .replaceAll('{{pawnB}}', vars.pawnB || 'another survivor')
    .replaceAll('{{hero}}', vars.hero || 'Asher')
}

export function evaluateStorytellerEvent(params: {
  day: number
  minuteOfDay: number
  pawns: Pawn[]
  grid: CompoundTile[]
  resources: ResourceBundle
  hordeThreat: number
  storyteller: StorytellerState
  settings: GameSettings
  forceTrigger?: boolean
}): ActiveNarrativeEvent | null {
  const {
    day,
    minuteOfDay,
    pawns,
    grid,
    resources,
    hordeThreat,
    storyteller,
    settings,
    forceTrigger,
  } = params

  if (storyteller.activeEvent) return null

  // Minimum spacing between automatic events (~10 in-game hours unless forced)
  const totalMinsNow = day * 1440 + minuteOfDay
  const totalMinsLast = storyteller.lastEventDay * 1440 + storyteller.lastEventMinute
  if (!forceTrigger && storyteller.lastEventDay > 0 && totalMinsNow - totalMinsLast < 560) {
    return null
  }

  const adults = pawns.filter((p) => !p.isDependent && p.hp > 0 && p.status !== 'on_raid')
  if (adults.length === 0) return null

  const familyCouple = findFamilyReadyCouple(pawns, grid, resources, settings)
  const candidates: Array<{
    def: NarrativeEventDefinition
    weight: number
    pawnA?: Pawn
    pawnB?: Pawn
  }> = []

  for (const def of NARRATIVE_EVENTS) {
    const tr = def.triggers
    if (tr.minDay !== undefined && day < tr.minDay) continue

    const lastFiredDay = storyteller.eventCooldowns[def.id]
    if (
      !forceTrigger &&
      lastFiredDay !== undefined &&
      day - lastFiredDay < tr.cooldownDays
    ) {
      continue
    }

    if (tr.minNoiseHeat !== undefined && hordeThreat < tr.minNoiseHeat) continue

    if (tr.requiresHeroId) {
      const hero = adults.find((p) => p.heroId === tr.requiresHeroId)
      if (!hero) continue
    }

    if (tr.forbidsHeroId) {
      const hasHero = pawns.some((p) => p.heroId === tr.forbidsHeroId)
      if (hasHero) continue
    }

    if (tr.requiresFamilyReady && !familyCouple) continue

    let pawnA: Pawn | undefined
    let pawnB: Pawn | undefined

    if (tr.requiresHeroId) {
      pawnA = adults.find((p) => p.heroId === tr.requiresHeroId)
      pawnB = adults.find((p) => p.id !== pawnA?.id)
    } else if (tr.requiresFamilyReady && familyCouple) {
      pawnA = familyCouple[0]
      pawnB = familyCouple[1]
    } else if (tr.requiresStatus) {
      if (tr.requiresStatus === 'any_pair') {
        if (adults.length < 2) continue
        // Pick two non-partner adults first for sparks/argument variety
        const pairPool: Array<[Pawn, Pawn]> = []
        for (let i = 0; i < adults.length; i++) {
          for (let j = i + 1; j < adults.length; j++) {
            const st = adults[i].relationships?.[adults[j].id]?.status
            if (st !== 'family') {
              pairPool.push([adults[i], adults[j]])
            }
          }
        }
        if (pairPool.length === 0) continue
        const pick = pairPool[Math.floor(Math.random() * pairPool.length)]
        pawnA = pick[0]
        pawnB = pick[1]
      } else {
        let found: [Pawn, Pawn] | null = null
        for (let i = 0; i < adults.length && !found; i++) {
          for (let j = i + 1; j < adults.length && !found; j++) {
            const st = adults[i].relationships?.[adults[j].id]?.status
            if (st === tr.requiresStatus) {
              found = [adults[i], adults[j]]
            }
          }
        }
        if (!found) continue
        pawnA = found[0]
        pawnB = found[1]
      }
    } else {
      pawnA = adults[Math.floor(Math.random() * adults.length)]
      pawnB = adults.find((p) => p.id !== pawnA?.id)
    }

    candidates.push({
      def,
      weight: tr.weight ?? 1,
      pawnA,
      pawnB,
    })
  }

  if (candidates.length === 0) return null

  // Priority weight for family milestone if eligible
  const totalWeight = candidates.reduce((acc, c) => acc + c.weight, 0)
  let roll = Math.random() * totalWeight
  let chosen = candidates[0]
  for (const c of candidates) {
    roll -= c.weight
    if (roll <= 0) {
      chosen = c
      break
    }
  }

  const heroPawn = pawns.find((p) => p.isHero)
  const vars = {
    pawnA: chosen.pawnA?.name,
    pawnB: chosen.pawnB?.name,
    hero: heroPawn?.name || chosen.pawnA?.name || 'Asher',
  }

  return {
    definitionId: chosen.def.id,
    title: chosen.def.title,
    category: chosen.def.category,
    description: interpolateText(chosen.def.description, vars),
    pawnAId: chosen.pawnA?.id,
    pawnBId: chosen.pawnB?.id,
    pawnAName: chosen.pawnA?.name,
    pawnBName: chosen.pawnB?.name,
    choices: chosen.def.choices.map((ch) => ({
      ...ch,
      resolvedLabel: interpolateText(ch.label, vars),
      resolvedPreview: interpolateText(ch.preview, vars),
      resolvedOutcome: interpolateText(ch.outcomeText, vars),
    })),
  }
}

export function applyNarrativeChoice(params: {
  event: ActiveNarrativeEvent
  choiceId: string
  day: number
  timeStr: string
  pawns: Pawn[]
  resources: ResourceBundle
  hordeThreat: number
}): {
  pawns: Pawn[]
  resources: ResourceBundle
  hordeThreat: number
  continuityEntry: ContinuityEntry
  logText: string
  recruitedCount: number
} {
  const { event, choiceId, day, timeStr } = params
  const choice = event.choices.find((c) => c.id === choiceId) || event.choices[0]
  const effects = choice.effects

  const resources: ResourceBundle = { ...params.resources }
  const pawns: Pawn[] = params.pawns.map((p) => ({
    ...p,
    relationships: { ...p.relationships },
    memories: [...p.memories],
  }))
  let hordeThreat = params.hordeThreat
  let recruitedCount = 0

  if (effects.resources) {
    for (const [k, delta] of Object.entries(effects.resources) as Array<[ResourceKey, number]>) {
      resources[k] = Math.max(0, (resources[k] || 0) + delta)
    }
  }

  if (effects.threatDelta) {
    hordeThreat = Math.max(0, Math.min(100, hordeThreat + effects.threatDelta))
  }

  const pawnA = event.pawnAId ? pawns.find((p) => p.id === event.pawnAId) : undefined
  const pawnB = event.pawnBId ? pawns.find((p) => p.id === event.pawnBId) : undefined

  if (pawnA && pawnB && (effects.affinityDelta || effects.trustDelta || effects.setRelationshipStatus)) {
    adjustRelationshipPair(
      pawnA,
      pawnB,
      effects.affinityDelta || 0,
      effects.trustDelta || 0,
      effects.setRelationshipStatus,
    )
  }

  if (effects.moraleDelta) {
    // Apply morale shift to colony (stronger on involved pawns)
    for (const p of pawns) {
      if (p.hp <= 0) continue
      const isInvolved = p.id === pawnA?.id || p.id === pawnB?.id
      const delta = isInvolved ? effects.moraleDelta : Math.round(effects.moraleDelta * 0.5)
      p.morale = Math.max(5, Math.min(100, p.morale + delta))
    }
  }

  if (effects.memoryLabel) {
    const targets = [pawnA, pawnB].filter((x): x is Pawn => Boolean(x))
    const list = targets.length > 0 ? targets : pawns.slice(0, 2)
    for (const t of list) {
      addPawnMemory(t, {
        day,
        label: effects.memoryLabel,
        moodDelta: effects.memoryMoodDelta ?? 6,
        remainingHours: effects.memoryHours ?? 36,
        maxHours: effects.memoryHours ?? 36,
        tag: 'event',
      })
    }
  }

  // Handle recruitment outcomes
  if (effects.recruitSurvivor) {
    if (effects.recruitSurvivor === 'asher' && !pawns.some((p) => p.heroId === 'asher')) {
      pawns.push(createAsherPawn(day))
      recruitedCount += 1
    } else if (effects.recruitSurvivor === 'vetted') {
      pawns.push(createRescuedSurvivor(pawns.length, { day, risky: false }))
      recruitedCount += 1
    } else if (effects.recruitSurvivor === 'risky') {
      pawns.push(createRescuedSurvivor(pawns.length, { day, risky: true }))
      recruitedCount += 1
    } else if (effects.recruitSurvivor === 'family_pair') {
      const parent = createRescuedSurvivor(pawns.length, { day, risky: false })
      const child = createDependentChild(pawns.length + 1, day, [parent.id, parent.id])
      adjustRelationshipPair(parent, child, 85, 90, 'family')
      pawns.push(parent, child)
      recruitedCount += 2
    } else if (effects.recruitSurvivor === 'dependent_child' && pawnA && pawnB) {
      const child = createDependentChild(pawns.length, day, [pawnA.id, pawnB.id])
      adjustRelationshipPair(pawnA, child, 90, 95, 'family')
      adjustRelationshipPair(pawnB, child, 90, 95, 'family')
      pawnA.familyProgressDays = 0
      pawnB.familyProgressDays = 0
      pawns.push(child)
      recruitedCount += 1
    }
  }

  const involvedPawnNames = [event.pawnAName, event.pawnBName].filter(
    (n): n is string => Boolean(n),
  )

  const continuityEntry: ContinuityEntry = {
    id: `cont-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    day,
    timeStr,
    eventId: event.definitionId,
    title: event.title,
    choiceLabel: choice.resolvedLabel,
    outcomeSummary: choice.resolvedOutcome,
    involvedPawnNames,
  }

  return {
    pawns,
    resources,
    hordeThreat,
    continuityEntry,
    logText: `[STORY] ${event.title}: ${choice.resolvedOutcome}`,
    recruitedCount,
  }
}
