import { DANGER_META, POI_CATEGORY_META, RESOURCE_META } from '../data/constants'
import type {
  ActiveRaid,
  MapPoi,
  Pawn,
  RaidChoice,
  RaidEncounterState,
  ResourceBundle,
  ResourceKey,
} from '../types/game'
import { addPawnMemory, adjustRelationshipPair, computeSquadSynergy } from './relationships'

export function formatLootSummary(loot: Partial<ResourceBundle>): string {
  const entries = (Object.entries(loot) as Array<[ResourceKey, number]>).filter(
    ([, v]) => v > 0,
  )
  if (entries.length === 0) return 'no supplies'
  return entries.map(([k, v]) => `+${v} ${RESOURCE_META[k].short}`).join(', ')
}

export function createRaidEncounter(
  poi: MapPoi,
  squad: Pawn[],
  raid: ActiveRaid,
): RaidEncounterState {
  const dangerInfo = DANGER_META[poi.danger]
  const synergy = computeSquadSynergy(squad)
  let zombies =
    dangerInfo.zombiesMin +
    Math.floor(Math.random() * (dangerInfo.zombiesMax - dangerInfo.zombiesMin + 1))

  // Asher's Sharp-Eyed spots flanking stragglers early, reducing ambush count
  if (synergy.hasSharpEyed && zombies > 2) {
    zombies = Math.max(1, zombies - 2)
  }

  const stageTitle = `Stage 1/3 — Perimeter Approach (${poi.name})`
  const synergyNote = [
    synergy.hasTrustedPair ? 'High-trust pair synergy (+10% effectiveness).' : '',
    synergy.hasSharpEyed ? 'Sharp-Eyed spotted flanking dead early (-2 hostiles).' : '',
    synergy.hasProtectorAura ? 'Protector aura steadying squad morale.' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const narrative = `Squad reached ${poi.name} (${POI_CATEGORY_META[poi.category].label}). Recon estimates ~${zombies} hostiles around the entryways. Baseline noise risk is ${poi.noiseRisk}%.${synergyNote ? ` ${synergyNote}` : ''}`

  const encounter: RaidEncounterState = {
    stage: 1,
    maxStages: 3,
    title: stageTitle,
    narrative,
    zombieCount: zombies,
    noiseLevel: Math.round(poi.noiseRisk * 0.25),
    choices: [],
    log: [narrative],
    finished: false,
    retreated: false,
  }
  encounter.choices = buildStageChoices(encounter, poi, squad, raid)
  return encounter
}

export function buildStageChoices(
  enc: RaidEncounterState,
  poi: MapPoi,
  squad: Pawn[],
  raid: ActiveRaid,
): RaidChoice[] {
  const choices: RaidChoice[] = []
  const aliveSquad = squad.filter((p) => p.hp > 0)
  const wounded = aliveSquad.some((p) => p.hp < p.maxHp * 0.78)
  const ammoCost = Math.min(8, Math.max(3, Math.ceil(enc.zombieCount * 0.55)))

  if (enc.stage === 1) {
    choices.push({
      id: 'stealth',
      label: 'Silent Entry',
      detail: 'Slip past outer stragglers using Scavenge skill. Low noise, moderate loot.',
      kind: 'stealth',
      noiseDelta: 8,
    })
    choices.push({
      id: 'combat',
      label: `Suppress & Clear (-${ammoCost} Ammo)`,
      detail: 'Eliminate roaming dead with Combat skill before sweeping.',
      kind: 'combat',
      noiseDelta: 26,
      ammoCost,
      disabled: raid.ammoAllocated < ammoCost,
      disabledReason: raid.ammoAllocated < ammoCost ? 'Not enough squad ammo' : undefined,
    })
    choices.push({
      id: 'breach',
      label: 'Fast Breach',
      detail: 'Force entry quickly for maximum haul, spikes local noise.',
      kind: 'breach',
      noiseDelta: 34,
    })
  } else if (enc.stage === 2) {
    choices.push({
      id: 'stealth',
      label: 'Methodical Sweep',
      detail: 'Check back rooms carefully. Relies on Scavenge & Resourceful traits.',
      kind: 'stealth',
      noiseDelta: 10,
    })
    choices.push({
      id: 'breach',
      label: 'Crack Locked Caches',
      detail: 'Pry open heavy lockers & vaults for bonus loot. Loud.',
      kind: 'breach',
      noiseDelta: 30,
    })
    if (enc.zombieCount > 2) {
      choices.push({
        id: 'combat',
        label: `Hold Chokepoint (-${ammoCost} Ammo)`,
        detail: 'Thin the pack so extraction is safer.',
        kind: 'combat',
        noiseDelta: 24,
        ammoCost,
        disabled: raid.ammoAllocated < ammoCost,
        disabledReason: raid.ammoAllocated < ammoCost ? 'Out of squad ammo' : undefined,
      })
    }
    if (poi.hasTrappedSurvivor && !enc.rescuedSurvivorName) {
      choices.push({
        id: 'rescue',
        label: 'Rescue Trapped Survivor',
        detail: 'A survivor is barricaded inside! Pull them out to join your compound.',
        kind: 'rescue',
        noiseDelta: 22,
      })
    }
  } else {
    choices.push({
      id: 'stealth',
      label: 'Slip Out Alleyway',
      detail: 'Quiet extraction with current haul and bonus pocket items.',
      kind: 'stealth',
      noiseDelta: 6,
    })
    choices.push({
      id: 'breach',
      label: 'Final Grab & Dash',
      detail: 'Strip remaining shelves before sprinting out. High injury & noise risk.',
      kind: 'breach',
      noiseDelta: 28,
    })
    if (enc.zombieCount > 1) {
      choices.push({
        id: 'combat',
        label: `Covering Fire (-${ammoCost} Ammo)`,
        detail: 'Blast an exit lane cleanly to keep the squad unhurt.',
        kind: 'combat',
        noiseDelta: 26,
        ammoCost,
        disabled: raid.ammoAllocated < ammoCost,
        disabledReason: raid.ammoAllocated < ammoCost ? 'Out of squad ammo' : undefined,
      })
    }
  }

  if (wounded && raid.medkits > 0) {
    choices.push({
      id: 'medkit',
      label: `Apply Field Medkit (${raid.medkits} left)`,
      detail: 'Patch wounded squad members immediately without advancing danger.',
      kind: 'medkit',
      noiseDelta: 2,
    })
  }

  choices.push({
    id: 'retreat',
    label: 'Retreat & Extract Now',
    detail: 'Keep everything looted so far and fall back to the safehouse.',
    kind: 'retreat',
    noiseDelta: 5,
  })

  return choices
}

export interface RaidChoiceOutcome {
  encounter: RaidEncounterState
  updatedPawns: Pawn[]
  lootGained: Partial<ResourceBundle>
  remainingPoiLoot: Partial<ResourceBundle>
  ammoUsed: number
  medkitsUsed: number
  noiseAdded: number
  zombiesKilled: number
  rescuedSurvivor: boolean
}

function takeSliceOfLoot(
  pool: Partial<ResourceBundle>,
  fraction: number,
  bonusMult: number,
): { taken: Partial<ResourceBundle>; remaining: Partial<ResourceBundle> } {
  const taken: Partial<ResourceBundle> = {}
  const remaining: Partial<ResourceBundle> = { ...pool }

  for (const [k, rawVal] of Object.entries(pool) as Array<[ResourceKey, number]>) {
    if (!rawVal || rawVal <= 0) continue
    const baseTake = Math.max(1, Math.round(rawVal * fraction))
    const actualFromPool = Math.min(rawVal, baseTake)
    const finalTake = Math.max(1, Math.round(actualFromPool * bonusMult))
    taken[k] = (taken[k] || 0) + finalTake
    remaining[k] = Math.max(0, rawVal - actualFromPool)
  }

  return { taken, remaining }
}

export function resolveRaidChoice(
  choiceId: string,
  raid: ActiveRaid,
  poi: MapPoi,
  squad: Pawn[],
  day = 1,
): RaidChoiceOutcome {
  const enc = raid.encounter!
  const choice = enc.choices.find((c) => c.id === choiceId) || enc.choices[0]
  const pawns = squad.map((p) => ({
    ...p,
    relationships: { ...p.relationships },
    memories: [...p.memories],
  }))
  const active = pawns.filter((p) => p.hp > 0)
  const synergy = computeSquadSynergy(active)

  const avgScav =
    active.reduce((a, p) => a + p.skills.scavenge, 0) / Math.max(1, active.length)
  const avgCombat =
    active.reduce((a, p) => a + p.skills.combat, 0) / Math.max(1, active.length)
  const hasResourceful = active.some((p) => p.traits.includes('resourceful'))
  const hasMarksman = active.some((p) => p.traits.includes('marksman'))
  const hasFleetfoot = active.some((p) => p.traits.includes('fleetfoot'))
  const hasMedic = active.some((p) => p.traits.includes('medic'))
  const hasReckless = active.some((p) => p.traits.includes('reckless'))

  let remainingPool: Partial<ResourceBundle> = { ...poi.lootRemaining }
  let lootGained: Partial<ResourceBundle> = {}
  let ammoUsed = 0
  let medkitsUsed = 0
  let zombiesKilled = 0
  let rescuedSurvivor = false
  let someoneInjured = false
  let zombieCount = enc.zombieCount
  const noiseDelta = choice.noiseDelta + (hasReckless && choice.kind !== 'medkit' ? 5 : 0)
  let noiseLevel = Math.min(100, enc.noiseLevel + noiseDelta)
  const newLog = [...enc.log]

  if (choice.kind === 'medkit') {
    medkitsUsed = 1
    const healAmt = hasMedic ? 46 : 32
    for (const p of active) {
      if (p.hp < p.maxHp) {
        p.hp = Math.min(p.maxHp, p.hp + healAmt)
      }
    }
    // Field healing builds squad trust
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        adjustRelationshipPair(active[i], active[j], 4, 8)
      }
    }
    newLog.push(
      `Applied field medkit — patched wounded squad members (+${healAmt} HP, +Trust).`,
    )
    const nextEnc: RaidEncounterState = {
      ...enc,
      noiseLevel,
      log: newLog,
      choices: [],
    }
    nextEnc.choices = buildStageChoices(nextEnc, poi, pawns, {
      ...raid,
      medkits: Math.max(0, raid.medkits - 1),
    })
    return {
      encounter: nextEnc,
      updatedPawns: pawns,
      lootGained,
      remainingPoiLoot: remainingPool,
      ammoUsed,
      medkitsUsed,
      noiseAdded: noiseDelta,
      zombiesKilled,
      rescuedSurvivor,
    }
  }

  if (choice.kind === 'retreat') {
    const injuryRisk = zombieCount > 6 && !hasFleetfoot ? 0.35 : 0.1
    if (Math.random() < injuryRisk && active.length > 0) {
      const target = active[Math.floor(Math.random() * active.length)]
      const dmg =
        target.traits.includes('tough') || target.traits.includes('hardened') ? 8 : 14
      target.hp = Math.max(1, target.hp - dmg)
      someoneInjured = true
      newLog.push(
        `Fighting retreat! ${target.name} took a glancing scratch (-${dmg} HP) while breaking contact.`,
      )
      // Getting hurt during a chaotic retreat strains trust slightly
      for (const ally of active) {
        if (ally.id !== target.id) {
          adjustRelationshipPair(target, ally, -2, -6)
        }
      }
    } else {
      newLog.push('Squad broke contact cleanly and began extracting toward the safehouse.')
    }
    return {
      encounter: {
        ...enc,
        noiseLevel,
        log: newLog,
        finished: true,
        retreated: true,
        choices: [],
      },
      updatedPawns: pawns,
      lootGained,
      remainingPoiLoot: remainingPool,
      ammoUsed,
      medkitsUsed,
      noiseAdded: noiseDelta,
      zombiesKilled,
      rescuedSurvivor,
    }
  }

  const lootMult =
    (hasResourceful ? 1.25 : 1) *
    (0.9 + avgScav * 0.04) *
    (1 + synergy.effectivenessBonus)

  if (choice.kind === 'stealth') {
    const stealthRoll =
      avgScav * 0.09 +
      (hasFleetfoot ? 0.14 : 0) +
      (synergy.hasSharpEyed ? 0.15 : 0) +
      synergy.effectivenessBonus +
      Math.random() * 0.5
    const threshold = 0.48 + (noiseLevel / 100) * 0.32
    const slice = takeSliceOfLoot(remainingPool, 0.38, lootMult)
    lootGained = slice.taken
    remainingPool = slice.remaining

    if (stealthRoll >= threshold) {
      newLog.push(
        `Silent maneuver succeeded! Secured ${formatLootSummary(lootGained)} without alerting the pack.`,
      )
    } else {
      const extraZ = 2 + Math.floor(Math.random() * 3)
      zombieCount += extraZ
      const target = active[Math.floor(Math.random() * active.length)]
      if (target) {
        const dmg =
          target.traits.includes('tough') || target.traits.includes('hardened') ? 9 : 15
        target.hp = Math.max(1, target.hp - dmg)
        someoneInjured = true
        newLog.push(
          `Loose debris gave away your position (+${extraZ} hostiles). ${target.name} took -${dmg} HP but still grabbed ${formatLootSummary(lootGained)}.`,
        )
      }
    }
  } else if (choice.kind === 'combat') {
    ammoUsed = Math.min(raid.ammoAllocated, choice.ammoCost || 4)
    const killPower = Math.max(
      2,
      Math.round(
        (avgCombat * 0.9 + (hasMarksman ? 3 : 0) + Math.random() * 3) *
          (1 + synergy.effectivenessBonus),
      ),
    )
    zombiesKilled = Math.min(zombieCount, killPower)
    zombieCount = Math.max(0, zombieCount - zombiesKilled)
    const slice = takeSliceOfLoot(remainingPool, 0.42, lootMult)
    lootGained = slice.taken
    remainingPool = slice.remaining

    const hitChance = zombieCount > 4 ? 0.22 : 0.07
    if (Math.random() < hitChance && active.length > 0) {
      const target = active[Math.floor(Math.random() * active.length)]
      const dmg =
        target.traits.includes('tough') || target.traits.includes('hardened') ? 7 : 12
      target.hp = Math.max(1, target.hp - dmg)
      someoneInjured = true
      newLog.push(
        `Eliminated ${zombiesKilled} infected (-${ammoUsed} ammo). ${target.name} bruised (-${dmg} HP). Collected ${formatLootSummary(lootGained)}.`,
      )
    } else {
      newLog.push(
        `Clean fire discipline! Dropped ${zombiesKilled} infected (-${ammoUsed} ammo) and secured ${formatLootSummary(lootGained)}.`,
      )
    }
  } else if (choice.kind === 'breach') {
    const slice = takeSliceOfLoot(remainingPool, 0.58, lootMult * 1.15)
    lootGained = slice.taken
    remainingPool = slice.remaining
    const drawn = 2 + Math.floor(Math.random() * 4)
    zombieCount += drawn

    const dmgRoll = Math.random()
    if (dmgRoll < 0.44 && active.length > 0) {
      const target = active[Math.floor(Math.random() * active.length)]
      const dmg =
        target.traits.includes('tough') || target.traits.includes('hardened') ? 11 : 18
      target.hp = Math.max(1, target.hp - dmg)
      someoneInjured = true
      newLog.push(
        `Loud breach cracked rich caches (${formatLootSummary(lootGained)}), drawing +${drawn} hostiles! ${target.name} wounded (-${dmg} HP).`,
      )
    } else {
      newLog.push(
        `Forced entry paid off! Hauled ${formatLootSummary(lootGained)} before +${drawn} infected converged.`,
      )
    }
  } else if (choice.kind === 'rescue') {
    rescuedSurvivor = true
    zombieCount += 2
    newLog.push(
      'Broke open the barricaded stairwell and extracted a stranded survivor! They are armed and ready to join your compound.',
    )
  }

  // Fatigue, morale stability, and relationship updates
  for (const p of active) {
    p.fatigue = Math.min(100, p.fatigue + 7)
    if (
      !p.traits.includes('steadfast') &&
      !p.traits.includes('hardened') &&
      !synergy.hasProtectorAura &&
      !synergy.hasTrustedPair &&
      noiseLevel > 75
    ) {
      p.morale = Math.max(15, p.morale - 4)
    }
  }

  const nextStage = enc.stage + 1
  const isDone = nextStage > enc.maxStages

  // On raid completion, bond squadmates who survived together (or drop trust if left badly hurt)
  if (isDone && active.length >= 2) {
    const anyBadlyHurt = active.some((p) => p.hp < p.maxHp * 0.45)
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        if (anyBadlyHurt && someoneInjured) {
          adjustRelationshipPair(active[i], active[j], 2, -4)
        } else {
          adjustRelationshipPair(active[i], active[j], 7, 9)
        }
      }
    }
    for (const p of active) {
      addPawnMemory(p, {
        day,
        label: `Survived raid on ${poi.name} together`,
        moodDelta: anyBadlyHurt ? 0 : 6,
        remainingHours: 24,
        maxHours: 24,
        tag: 'bond',
      })
    }
  }

  const nextTitle = isDone
    ? `Raid Complete — ${poi.name}`
    : nextStage === 2
      ? `Stage 2/3 — Interior Sweep (${poi.name})`
      : `Stage 3/3 — Extraction (${poi.name})`
  const nextNarrative = isDone
    ? `Sweep concluded. Squad is hauling supplies back to the safehouse. Total noise footprint: ${noiseLevel}%.`
    : `Pushing deeper into ${poi.name}. ~${zombieCount} hostiles nearby, noise at ${noiseLevel}%.`

  const nextEnc: RaidEncounterState = {
    stage: Math.min(nextStage, enc.maxStages),
    maxStages: enc.maxStages,
    title: nextTitle,
    narrative: nextNarrative,
    zombieCount,
    noiseLevel,
    choices: [],
    log: newLog,
    finished: isDone,
    retreated: false,
    rescuedSurvivorName: rescuedSurvivor ? 'Stranded Survivor' : enc.rescuedSurvivorName,
  }

  if (!isDone) {
    nextEnc.choices = buildStageChoices(nextEnc, poi, pawns, {
      ...raid,
      ammoAllocated: Math.max(0, raid.ammoAllocated - ammoUsed),
      medkits: Math.max(0, raid.medkits - medkitsUsed),
    })
  }

  return {
    encounter: nextEnc,
    updatedPawns: pawns,
    lootGained,
    remainingPoiLoot: remainingPool,
    ammoUsed,
    medkitsUsed,
    noiseAdded: noiseDelta,
    zombiesKilled,
    rescuedSurvivor,
  }
}

export function pickAutoResolveChoice(enc: RaidEncounterState): string {
  const medkit = enc.choices.find((c) => c.kind === 'medkit' && !c.disabled)
  if (medkit) return medkit.id
  const rescue = enc.choices.find((c) => c.kind === 'rescue' && !c.disabled)
  if (rescue) return rescue.id
  if (enc.zombieCount >= 8) {
    const combat = enc.choices.find((c) => c.kind === 'combat' && !c.disabled)
    if (combat) return combat.id
  }
  const stealth = enc.choices.find((c) => c.kind === 'stealth' && !c.disabled)
  if (stealth) return stealth.id
  return enc.choices[0]?.id ?? 'retreat'
}
