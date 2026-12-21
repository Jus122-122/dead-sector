import {
  COMPOUND_SIZE,
  POI_CATEGORY_META,
  RELATIONSHIP_META,
  RESOURCE_META,
  STRUCTURE_SPECS,
  TRAIT_META,
} from '../data/constants'
import { ITEM_CATALOG, findBestItemSpec } from '../data/items'
import { useGameStore } from '../store/useGameStore'
import type { MapPoi, Pawn, ResourceKey, StructureType } from '../types/game'
import {
  addPawnMemory,
  adjustRelationshipPair,
  evaluatePrivateShelterRoom,
  findPartnerOf,
  getActiveMemoryMoodBonus,
} from './relationships'
import {
  classifyRpgIntent,
  findInventoryItemInText,
  findPawnsInText,
  findPoiInText,
  findStructureInText,
} from './rpgNlu'
import { ensureSectorTerrain } from './sectorTerrain'
import { formatGameTime, getDayPhase } from './simulation'

export interface RpgMessage {
  id: string
  tone: 'command' | 'narrative' | 'dialogue' | 'success' | 'warning' | 'system'
  text: string
  timeLabel?: string
}

export interface RpgQuickSuggestion {
  label: string
  cmd: string
  accent: 'slate' | 'amber' | 'crimson' | 'olive' | 'blue'
}

export interface RpgSceneChoice {
  key: 'A' | 'B' | 'C'
  label: string
  preview: string
  actionId: string
}

export interface ActiveRpgScene {
  id: string
  title: string
  subtitle: string
  actorPawnId: string
  targetPawnId: string
  kind: 'date' | 'flirt' | 'talk' | 'gift' | 'spar'
  choices: RpgSceneChoice[]
}

export interface RpgCommandResult {
  messages: RpgMessage[]
  focusPawnId?: string | null
  suggestions?: RpgQuickSuggestion[]
  activeScene?: ActiveRpgScene | null
}

function mkMsg(tone: RpgMessage['tone'], text: string, timeLabel?: string): RpgMessage {
  return {
    id: `rpg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tone,
    text,
    timeLabel,
  }
}

export function getMcPawn(pawns: Pawn[]): Pawn | null {
  return (
    pawns.find((p) => (p.isPlayerMc || p.heroId === 'asher') && p.hp > 0) ||
    pawns.find((p) => p.isHero && p.hp > 0) ||
    pawns.find((p) => !p.isDependent && p.hp > 0) ||
    null
  )
}

function getPronouns(pawn: Pawn): { sub: string; obj: string; pos: string } {
  const first = pawn.name.toLowerCase().split(/\s+/)[0]
  if (['elena', 'nadia', 'clara', 'maya', 'hana', 'tessa', 'sara', 'vera', 'lena'].includes(first)) {
    return { sub: 'she', obj: 'her', pos: 'her' }
  }
  if (['asher', 'marcus', 'devon', 'eli', 'caleb', 'jonah', 'omar', 'owen', 'noah'].includes(first)) {
    return { sub: 'he', obj: 'him', pos: 'his' }
  }
  return { sub: 'they', obj: 'them', pos: 'their' }
}

function getSortedPois(): Array<{ poi: MapPoi; dist: number }> {
  const s = useGameStore.getState()
  const sector = s.sectors.find((x) => x.id === s.activeSectorId) || s.sectors[0]
  const safeB = sector.buildings.find((b) => b.id === sector.safehouseBuildingId)
  const sx = safeB ? safeB.center[0] : 0
  const sy = safeB ? safeB.center[1] : 0

  return sector.pois
    .filter((p) => p.buildingId !== sector.safehouseBuildingId && p.status !== 'CLEARED')
    .map((poi) => ({
      poi,
      dist: Math.round(Math.hypot(poi.x - sx, poi.y - sy)),
    }))
    .sort((a, b) => a.dist - b.dist)
}

function findOpenCompoundTile(structure: StructureType): { x: number; y: number } | null {
  const s = useGameStore.getState()
  const isDefense =
    structure === 'reinforced_wall' ||
    structure === 'wood_barricade' ||
    structure === 'watchtower' ||
    structure === 'steel_door'
  const isIndoor =
    structure === 'bed' ||
    structure === 'double_bed' ||
    structure === 'workbench' ||
    structure === 'campfire'

  const candidates = s.compoundGrid.filter((t) => {
    if (t.structure !== 'none' || t.blueprint) return false
    if (isIndoor) return t.ground === 'wood_floor'
    if (isDefense) {
      const ring = t.x === 4 || t.x === 19 || t.y === 4 || t.y === 19
      return ring && t.x >= 4 && t.x <= 19 && t.y >= 4 && t.y <= 19
    }
    return t.ground === 'concrete' || t.ground === 'grass'
  })

  if (candidates.length === 0) {
    const anyFree = s.compoundGrid.find(
      (t) =>
        t.structure === 'none' &&
        !t.blueprint &&
        t.x >= 3 &&
        t.x <= COMPOUND_SIZE - 4 &&
        t.y >= 3 &&
        t.y <= COMPOUND_SIZE - 4,
    )
    return anyFree ? { x: anyFree.x, y: anyFree.y } : null
  }
  const pick = candidates[Math.floor(Math.random() * candidates.length)]
  return { x: pick.x, y: pick.y }
}

/**
 * Picks the acting pawn for interpersonal RPG commands:
 * - Asher (MC / Player) is ALWAYS the default actor ("I", "me", or unattributed actions).
 * - If player named TWO pawns ("Asher asks Elena on a date" or "Devon talk to Nadia"), first is actor, second is target.
 * - If player named ONE pawn ("Flirt with Elaine" or "Ask Elena on a date"), actor is MC Asher and target is that pawn.
 */
function pickActorAndTarget(
  matchedPawns: Array<{ pawn: Pawn; fuzzyCorrected: boolean; matchedToken: string }>,
  allPawns: Pawn[],
  lastPawnId?: string | null,
): { actor: Pawn | null; target: Pawn | null; correctionNote?: string } {
  const onSiteAdults = allPawns.filter((p) => !p.isDependent && p.status !== 'on_raid' && p.hp > 0)
  const mc = getMcPawn(allPawns)

  if (matchedPawns.length >= 2) {
    const actor = matchedPawns[0].pawn
    const target = matchedPawns[1].pawn
    const notes = matchedPawns
      .filter((m) => m.fuzzyCorrected)
      .map((m) => `"${m.matchedToken}" → ${m.pawn.name}`)
    return {
      actor,
      target,
      correctionNote: notes.length > 0 ? `(Matched ${notes.join(', ')})` : undefined,
    }
  }

  if (matchedPawns.length === 1) {
    const picked = matchedPawns[0].pawn
    // If the player only typed their own MC name ("Asher"), target the last focused non-MC survivor
    if (mc && picked.id === mc.id) {
      const target =
        (lastPawnId ? onSiteAdults.find((p) => p.id === lastPawnId && p.id !== mc.id) : undefined) ||
        onSiteAdults.find((p) => p.id !== mc.id) ||
        null
      return {
        actor: mc,
        target,
        correctionNote: matchedPawns[0].fuzzyCorrected
          ? `(Matched "${matchedPawns[0].matchedToken}" → ${picked.name})`
          : undefined,
      }
    }

    const actor =
      (mc && mc.status !== 'on_raid' && mc.id !== picked.id ? mc : null) ||
      onSiteAdults.find((p) => p.id !== picked.id) ||
      null
    return {
      actor,
      target: picked,
      correctionNote: matchedPawns[0].fuzzyCorrected
        ? `(Matched "${matchedPawns[0].matchedToken}" → ${picked.name})`
        : undefined,
    }
  }

  const defaultActor = (mc && mc.status !== 'on_raid' ? mc : null) || onSiteAdults[0] || null
  const defaultTarget =
    (lastPawnId ? onSiteAdults.find((p) => p.id === lastPawnId && p.id !== defaultActor?.id) : undefined) ||
    onSiteAdults.find((p) => p.id !== defaultActor?.id) ||
    null
  return { actor: defaultActor, target: defaultTarget }
}

function buildDateScene(actor: Pawn, target: Pawn): {
  messages: RpgMessage[]
  scene: ActiveRpgScene
} {
  const store = useGameStore.getState()
  const pr = getPronouns(target)
  const hasCoffee = store.inventory.some((i) => i.specId === 'vintage_coffee')
  const hasCandle = store.inventory.some((i) => i.specId === 'cedar_candle')
  const hasGuitar = store.inventory.some((i) => i.specId === 'acoustic_guitar')
  const ambiance = hasCandle
    ? 'a flickering cedarwood candle illuminating the shelter rooftop'
    : hasCoffee
      ? 'two steaming mugs of dark-roast espresso on the rooftop parapet'
      : hasGuitar
        ? 'low acoustic chords drifting across the quiet courtyard'
        : 'a warm camp lantern tucked out of the wind overlooking Clearfield and Highway 193'

  useGameStore.setState((s) => {
    const nextPawns = s.pawns.map((p) => ({
      ...p,
      relationships: { ...p.relationships },
      memories: [...p.memories],
    }))
    const a = nextPawns.find((p) => p.id === actor.id)
    const b = nextPawns.find((p) => p.id === target.id)
    if (a && b) {
      adjustRelationshipPair(a, b, 9, 7)
      a.morale = Math.min(100, a.morale + 8)
      b.morale = Math.min(100, b.morale + 9)
      addPawnMemory(
        b,
        {
          day: s.day,
          label: `Went on a quiet date with ${a.callsign}`,
          moodDelta: 9,
          remainingHours: 36,
          maxHours: 36,
          tag: 'bond',
        },
        'bond',
      )
    }
    return { pawns: nextPawns }
  })

  const scene: ActiveRpgScene = {
    id: `scene-date-${Date.now()}`,
    title: `Evening Date with ${target.name}`,
    subtitle: `The date went wonderfully. Choose ${actor.callsign}'s next move (tap A/B/C or type A, B, C):`,
    actorPawnId: actor.id,
    targetPawnId: target.id,
    kind: 'date',
    choices: [
      {
        key: 'A',
        label: `Ask ${pr.obj} to stay the night.`,
        preview: 'Intimate invitation · Lover’s Embrace chance',
        actionId: 'date_stay_night',
      },
      {
        key: 'B',
        label: `Give ${pr.obj} a goodnight kiss and let ${pr.obj} go.`,
        preview: 'Sweet & respectful · Guaranteed +Trust & +Affinity',
        actionId: 'date_goodnight_kiss',
      },
      {
        key: 'C',
        label: `Give ${pr.obj} a goodnight kiss and ask ${pr.obj} to stay the night.`,
        preview: 'Bold romantic move · High chemistry Lover’s Embrace & Partner',
        actionId: 'date_kiss_and_stay',
      },
    ],
  }

  return {
    messages: [
      mkMsg(
        'narrative',
        `${actor.name} invites ${target.name} away from the duty board for an evening together beside ${ambiance}. For the first time since the outbreak, neither of you talks about ammo counts or breach patrols—just old stories, soft laughter, and lingering eye contact.`,
      ),
      mkMsg(
        'dialogue',
        `${target.name} leans closer as the evening winds down outside your quarters, smiling softly in the amber light. "I almost forgot what a real night like this felt like, ${actor.callsign}..."`,
      ),
      mkMsg(
        'success',
        `Date went great! (+9 Affinity, +7 Trust, +9 Morale). Choose your follow-up [A], [B], or [C] below:`,
      ),
    ],
    scene,
  }
}

function applyLoversEmbrace(
  actorId: string,
  targetId: string,
  affinityDelta: number,
  trustDelta: number,
  moraleBonus: number,
  memoryLabel: string,
  promotePartner: boolean,
): { isPrivateRoom: boolean; becamePartner: boolean } {
  const store = useGameStore.getState()
  const doubleBed = store.compoundGrid.find((t) => t.structure === 'double_bed' && t.hp > 0)
  const isPrivateRoom = doubleBed
    ? (() => {
        const r = evaluatePrivateShelterRoom(store.compoundGrid, doubleBed.x, doubleBed.y)
        return r.enclosed && r.otherBedsInRoom === 0
      })()
    : false
  const effectiveMorale = isPrivateRoom ? moraleBonus : Math.max(14, moraleBonus - 4)
  let becamePartner = false

  useGameStore.setState((s) => {
    const nextPawns = s.pawns.map((p) => ({
      ...p,
      relationships: { ...p.relationships },
      memories: [...p.memories],
    }))
    const a = nextPawns.find((p) => p.id === actorId)
    const b = nextPawns.find((p) => p.id === targetId)
    if (a && b) {
      const wasPartner = a.relationships[b.id]?.status === 'partner'
      const actorHasOtherPartner = Boolean(
        findPartnerOf(a, nextPawns) && findPartnerOf(a, nextPawns)?.id !== b.id,
      )
      const targetHasOtherPartner = Boolean(
        findPartnerOf(b, nextPawns) && findPartnerOf(b, nextPawns)?.id !== a.id,
      )
      const shouldPromote =
        promotePartner && !wasPartner && !actorHasOtherPartner && !targetHasOtherPartner
      adjustRelationshipPair(a, b, affinityDelta, trustDelta, shouldPromote ? 'partner' : undefined)
      if (shouldPromote) becamePartner = true
      a.lastEmbraceDay = s.day
      b.lastEmbraceDay = s.day
      for (const mate of [a, b]) {
        mate.morale = Math.min(100, mate.morale + effectiveMorale)
        mate.fatigue = Math.min(95, mate.fatigue + 4)
        mate.memories = mate.memories.map((m) =>
          (m.tag === 'grief' || m.tag === 'trauma') && m.remainingHours
            ? { ...m, remainingHours: Math.max(1, m.remainingHours - 20) }
            : m,
        )
        addPawnMemory(
          mate,
          {
            day: s.day,
            label: memoryLabel,
            moodDelta: effectiveMorale,
            remainingHours: 48,
            maxHours: 48,
            tag: 'lovers_embrace',
          },
          'lovers_embrace',
        )
      }
    }
    return { pawns: nextPawns }
  })

  return { isPrivateRoom, becamePartner }
}

export function resolveRpgSceneChoice(
  choiceKey: 'A' | 'B' | 'C',
  scene: ActiveRpgScene,
  includeEcho = true,
): RpgCommandResult {
  const store = useGameStore.getState()
  const timeLabel = `D${store.day} ${formatGameTime(store.minuteOfDay)}`
  const choice = scene.choices.find((c) => c.key === choiceKey)
  if (!choice) {
    return {
      messages: [mkMsg('warning', 'Choice not recognized. Pick A, B, or C.')],
      activeScene: scene,
    }
  }

  const out: RpgMessage[] = includeEcho
    ? [mkMsg('command', `> [${choice.key}] ${choice.label}`, timeLabel)]
    : []

  const actor = store.pawns.find((p) => p.id === scene.actorPawnId) || getMcPawn(store.pawns)
  const target = store.pawns.find((p) => p.id === scene.targetPawnId)
  if (!actor || !target) {
    out.push(mkMsg('warning', 'The moment passed as duties called everyone away.'))
    return { messages: out, activeScene: null }
  }

  const pr = getPronouns(target)
  const rel = target.relationships?.[actor.id] || { affinity: 15, trust: 30, status: 'stranger' as const }

  // ── DATE OUTCOMES ───────────────────────────────────────────────────────
  if (choice.actionId === 'date_stay_night') {
    const ready = rel.affinity >= 28 || target.morale >= 55 || rel.status === 'partner'
    if (ready) {
      const { isPrivateRoom, becamePartner } = applyLoversEmbrace(
        actor.id,
        target.id,
        16,
        12,
        20,
        `Lover's Embrace — Stayed the night with ${actor.callsign}`,
        true,
      )
      out.push(
        mkMsg(
          'dialogue',
          `${target.name} pauses for a heartbeat, searches ${actor.callsign}'s eyes, and slips ${pr.pos} hand into yours. "Yeah... I don't want to spend tonight alone." You step inside ${isPrivateRoom ? 'your private quarters' : 'the shelter room'} and pull the latch shut as the night fades softly outside.`,
        ),
      )
      out.push(
        mkMsg(
          'success',
          `${becamePartner ? `NEW PARTNERS! ${actor.name} & ${target.name} are now Partners! · ` : ''}Lover's Embrace active (+${isPrivateRoom ? 20 : 16} Morale for 48h, +16 Affinity, +12 Trust, Trauma/Grief eased).`,
        ),
      )
    } else {
      useGameStore.setState((s) => {
        const nextPawns = s.pawns.map((p) => ({ ...p, relationships: { ...p.relationships } }))
        const a = nextPawns.find((p) => p.id === actor.id)!
        const b = nextPawns.find((p) => p.id === target.id)!
        adjustRelationshipPair(a, b, 7, 6)
        b.morale = Math.min(100, b.morale + 6)
        return { pawns: nextPawns }
      })
      out.push(
        mkMsg(
          'dialogue',
          `${target.name} squeezes your fingers gently with a shy smile. "Give me a little more time, ${actor.callsign}—tonight meant a lot, I just don't want to rush it."`,
        ),
      )
      out.push(mkMsg('success', `Warm rain-check (+7 Affinity, +6 Trust, +6 Morale).`))
    }
    return {
      messages: out,
      focusPawnId: target.id,
      activeScene: null,
      suggestions: [
        { label: 'Relationships', cmd: 'relationships', accent: 'slate' },
        { label: 'Gear Bag', cmd: 'bag', accent: 'amber' },
        { label: 'Sweep Houses', cmd: `${actor.callsign.toLowerCase()} scouts non poi houses for supplies`, accent: 'olive' },
      ],
    }
  }

  if (choice.actionId === 'date_goodnight_kiss') {
    useGameStore.setState((s) => {
      const nextPawns = s.pawns.map((p) => ({
        ...p,
        relationships: { ...p.relationships },
        memories: [...p.memories],
      }))
      const a = nextPawns.find((p) => p.id === actor.id)!
      const b = nextPawns.find((p) => p.id === target.id)!
      adjustRelationshipPair(a, b, 14, 14)
      a.morale = Math.min(100, a.morale + 10)
      b.morale = Math.min(100, b.morale + 12)
      addPawnMemory(
        b,
        {
          day: s.day,
          label: `Sweet goodnight kiss from ${a.callsign}`,
          moodDelta: 12,
          remainingHours: 48,
          maxHours: 48,
          tag: 'bond',
        },
        'bond',
      )
      return { pawns: nextPawns }
    })
    out.push(
      mkMsg(
        'dialogue',
        `${actor.callsign} leans in and gives ${target.name} a lingering, gentle goodnight kiss by the doorway before stepping back with a soft smile. ${target.name} touches ${pr.pos} lips, beaming as ${pr.sub} heads down the hall. "Goodnight, ${actor.callsign}. Don't be a stranger tomorrow."`,
      ),
    )
    out.push(
      mkMsg(
        'success',
        `Sweet goodnight kiss! (+14 Affinity, +14 Trust, +12 Morale for ${target.callsign}, memory logged).`,
      ),
    )
    return {
      messages: out,
      focusPawnId: target.id,
      activeScene: null,
      suggestions: [
        { label: `Date ${target.callsign} Again`, cmd: `${actor.callsign.toLowerCase()} asks ${target.callsign.toLowerCase()} on a date`, accent: 'amber' },
        { label: 'Relationships', cmd: 'relationships', accent: 'blue' },
        { label: 'Gear Bag', cmd: 'bag', accent: 'slate' },
      ],
    }
  }

  if (choice.actionId === 'date_kiss_and_stay') {
    const highChem = rel.affinity >= 32 || target.morale >= 58 || rel.status === 'partner'
    if (highChem) {
      const { isPrivateRoom, becamePartner } = applyLoversEmbrace(
        actor.id,
        target.id,
        22,
        16,
        22,
        `Lover's Embrace — Goodnight kiss & quiet night with ${actor.callsign}`,
        true,
      )
      out.push(
        mkMsg(
          'dialogue',
          `${actor.callsign} pulls ${target.name} close for a slow, warm goodnight kiss, then murmurs softly against ${pr.pos} temple, asking ${pr.obj} to stay the night. ${target.name} smiles right into a second kiss and whispers, "I wasn't going anywhere tonight anyway." The door clicks quietly behind you both as the compound lantern dims.`,
        ),
      )
      out.push(
        mkMsg(
          'success',
          `${becamePartner ? `NEW PARTNERS! ${actor.name} & ${target.name} are now Partners! · ` : ''}Lover's Embrace triggered! (+${isPrivateRoom ? 22 : 18} Morale for 48h, +22 Affinity, +16 Trust, accelerated Trauma/Grief recovery).`,
        ),
      )
    } else {
      useGameStore.setState((s) => {
        const nextPawns = s.pawns.map((p) => ({
          ...p,
          relationships: { ...p.relationships },
          memories: [...p.memories],
        }))
        const a = nextPawns.find((p) => p.id === actor.id)!
        const b = nextPawns.find((p) => p.id === target.id)!
        adjustRelationshipPair(a, b, 16, 12)
        a.morale = Math.min(100, a.morale + 10)
        b.morale = Math.min(100, b.morale + 11)
        addPawnMemory(
          b,
          {
            day: s.day,
            label: `Passionate goodnight kiss with ${a.callsign}`,
            moodDelta: 12,
            remainingHours: 48,
            maxHours: 48,
            tag: 'bond',
          },
          'bond',
        )
        return { pawns: nextPawns }
      })
      out.push(
        mkMsg(
          'dialogue',
          `${target.name} kisses you back warmly, cheeks flushed in the lamplight, then laughs softly and catches your hand. "You're bold, ${actor.callsign}. Keep that kiss—tomorrow night, ask me again."`,
        ),
      )
      out.push(
        mkMsg(
          'success',
          `Strong romantic spark! (+16 Affinity, +12 Trust, +11 Morale). Try another date or a treasured gift!`,
        ),
      )
    }
    return {
      messages: out,
      focusPawnId: target.id,
      activeScene: null,
      suggestions: [
        { label: 'Relationships', cmd: 'relationships', accent: 'blue' },
        { label: 'Gear Bag', cmd: 'bag', accent: 'amber' },
        { label: 'Scout POIs', cmd: 'scout', accent: 'olive' },
      ],
    }
  }

  // ── FLIRT / GIFT FOLLOW-UP: CHAIN INTO DATE ─────────────────────────────
  if (choice.actionId === 'chain_date') {
    const built = buildDateScene(actor, target)
    return {
      messages: [...out, ...built.messages],
      focusPawnId: target.id,
      activeScene: built.scene,
    }
  }

  if (choice.actionId === 'flirt_gift_keepsake') {
    const desiredItem =
      store.inventory.find((it) => target.desiredItemIds?.includes(it.specId)) ||
      store.inventory.find((it) => ITEM_CATALOG[it.specId]?.category === 'keepsake')
    if (desiredItem) {
      const res = store.giftInventoryItem(desiredItem.uid, target.id, actor.id)
      out.push(
        mkMsg(
          'dialogue',
          res.isDesired
            ? `${target.name}'s breath catches as ${actor.callsign} presses the ${res.itemName} into ${pr.pos} palm. "Wait—you remembered I've been looking for one of these?! Thank you, ${actor.callsign}!"`
            : `${target.name} smiles warmly as ${actor.callsign} hands over the ${res.itemName}. "Thoughtful—and rare out here."`,
        ),
      )
      out.push(mkMsg('success', res.message))
    } else {
      useGameStore.setState((s) => {
        const nextPawns = s.pawns.map((p) => ({ ...p, relationships: { ...p.relationships } }))
        const a = nextPawns.find((p) => p.id === actor.id)!
        const b = nextPawns.find((p) => p.id === target.id)!
        adjustRelationshipPair(a, b, 6, 5)
        b.morale = Math.min(100, b.morale + 5)
        return { pawns: nextPawns }
      })
      out.push(
        mkMsg(
          'dialogue',
          `${actor.callsign} pours two tin cups of warm water by the stove for a quiet toast—no keepsakes left in the Footlocker right now, but ${target.name} appreciates the gesture (+6 Affinity, +5 Trust).`,
        ),
      )
    }
    return { messages: out, focusPawnId: target.id, activeScene: null }
  }

  if (choice.actionId === 'walk_watch') {
    useGameStore.setState((s) => {
      const nextPawns = s.pawns.map((p) => ({ ...p, relationships: { ...p.relationships } }))
      const a = nextPawns.find((p) => p.id === actor.id)!
      const b = nextPawns.find((p) => p.id === target.id)!
      adjustRelationshipPair(a, b, 6, 10)
      a.morale = Math.min(100, a.morale + 5)
      b.morale = Math.min(100, b.morale + 6)
      return { pawns: nextPawns }
    })
    out.push(
      mkMsg(
        'dialogue',
        `${actor.callsign} and ${target.name} walk the perimeter catwalk side by side, trading quiet observations across the darkened street. Having someone reliable at your back makes the night feel shorter.`,
      ),
    )
    out.push(mkMsg('success', `Shared perimeter watch (+6 Affinity, +10 Trust, +6 Morale).`))
    return { messages: out, focusPawnId: target.id, activeScene: null }
  }

  // ── TALK FOLLOW-UPS ─────────────────────────────────────────────────────
  if (choice.actionId === 'talk_wishes') {
    const wishes = (target.desiredItemIds || [])
      .map((id) => ITEM_CATALOG[id]?.name)
      .filter(Boolean)
    useGameStore.setState((s) => {
      const nextPawns = s.pawns.map((p) => ({ ...p, relationships: { ...p.relationships } }))
      const a = nextPawns.find((p) => p.id === actor.id)!
      const b = nextPawns.find((p) => p.id === target.id)!
      adjustRelationshipPair(a, b, 6, 7)
      return { pawns: nextPawns }
    })
    out.push(
      mkMsg(
        'dialogue',
        wishes.length > 0
          ? `${target.name} looks toward the fence line with a wistful smile. "Honestly? If you ever stumble across ${wishes.join(' or ')} out there in the houses, bring it back. Little pieces of normal life keep us human."`
          : `${target.name} shrugs lightly. "Just a quiet morning and a hot mug of anything warm."`,
      ),
    )
    out.push(mkMsg('success', `Learned ${target.callsign}'s treasured wishes (+6 Affinity, +7 Trust).`))
    return {
      messages: out,
      focusPawnId: target.id,
      activeScene: null,
      suggestions: [
        { label: 'Check Gear Bag', cmd: 'bag', accent: 'amber' },
        { label: `Date ${target.callsign}`, cmd: `${actor.callsign.toLowerCase()} asks ${target.callsign.toLowerCase()} on a date`, accent: 'amber' },
      ],
    }
  }

  if (choice.actionId === 'talk_tactics') {
    useGameStore.setState((s) => {
      const nextPawns = s.pawns.map((p) => ({ ...p, relationships: { ...p.relationships } }))
      const a = nextPawns.find((p) => p.id === actor.id)!
      const b = nextPawns.find((p) => p.id === target.id)!
      adjustRelationshipPair(a, b, 4, 10)
      b.morale = Math.min(100, b.morale + 5)
      return { pawns: nextPawns }
    })
    out.push(
      mkMsg(
        'dialogue',
        `${target.name} taps the sector map pinned to the wall. "Keep the sweeps quiet along the cul-de-sacs and we'll stay stocked on ammo and keepsakes without waking the highway hordes."`,
      ),
    )
    out.push(mkMsg('success', `Tactical sync with ${target.callsign} (+10 Trust, +4 Affinity, +5 Morale).`))
    return { messages: out, focusPawnId: target.id, activeScene: null }
  }

  // ── GIFT FOLLOW-UPS ─────────────────────────────────────────────────────
  if (choice.actionId === 'gift_embrace') {
    useGameStore.setState((s) => {
      const nextPawns = s.pawns.map((p) => ({ ...p, relationships: { ...p.relationships } }))
      const a = nextPawns.find((p) => p.id === actor.id)!
      const b = nextPawns.find((p) => p.id === target.id)!
      adjustRelationshipPair(a, b, 10, 8)
      a.morale = Math.min(100, a.morale + 6)
      b.morale = Math.min(100, b.morale + 8)
      return { pawns: nextPawns }
    })
    out.push(
      mkMsg(
        'dialogue',
        `${target.name} melts into ${actor.callsign}'s arms for a long, steady hug, resting ${pr.pos} chin on your shoulder. "Needed that more than I realized."`,
      ),
    )
    out.push(mkMsg('success', `Warm embrace (+10 Affinity, +8 Trust, +8 Morale).`))
    return { messages: out, focusPawnId: target.id, activeScene: null }
  }

  if (choice.actionId === 'gift_humble') {
    useGameStore.setState((s) => {
      const nextPawns = s.pawns.map((p) => ({ ...p, relationships: { ...p.relationships } }))
      const a = nextPawns.find((p) => p.id === actor.id)!
      const b = nextPawns.find((p) => p.id === target.id)!
      adjustRelationshipPair(a, b, 6, 10)
      return { pawns: nextPawns }
    })
    out.push(
      mkMsg(
        'dialogue',
        `${actor.callsign} gives an easy nod. "You pull more than your weight around here—you earned it." ${target.name} grins back with renewed respect.`,
      ),
    )
    out.push(mkMsg('success', `Deepened mutual respect (+6 Affinity, +10 Trust).`))
    return { messages: out, focusPawnId: target.id, activeScene: null }
  }

  // Fallback
  out.push(mkMsg('narrative', `You share a quiet nod with ${target.name} before returning to compound duties.`))
  return { messages: out, focusPawnId: target.id, activeScene: null }
}

export function executeRpgCommand(
  rawInput: string,
  context?: { lastPawnId?: string | null; activeScene?: ActiveRpgScene | null },
): RpgCommandResult {
  const input = rawInput.trim()
  if (!input) return { messages: [] }

  const store = useGameStore.getState()
  const timeLabel = `D${store.day} ${formatGameTime(store.minuteOfDay)}`
  const out: RpgMessage[] = [mkMsg('command', `> ${input}`, timeLabel)]
  const lower = input.toLowerCase()
  const sector =
    store.sectors.find((x) => x.id === store.activeSectorId) || store.sectors[0]

  // Priority 0: If an Interactive A/B/C Social Choice Scene is open, accept A/B/C (or 1/2/3 or Skip)
  if (context?.activeScene) {
    if (/^(skip|cancel|nevermind|back|pass)$/i.test(lower)) {
      out.push(mkMsg('system', 'Closed the interaction prompt.'))
      return { messages: out, activeScene: null }
    }
    const letterMatch = lower.match(/^(?:option\s+|choose\s+|pick\s+)?([abc123])\.?$/i)
    let matchedKey: 'A' | 'B' | 'C' | null = null
    if (letterMatch) {
      const ch = letterMatch[1].toUpperCase()
      matchedKey = ch === '1' ? 'A' : ch === '2' ? 'B' : ch === '3' ? 'C' : (ch as 'A' | 'B' | 'C')
    } else {
      const byText = context.activeScene.choices.find(
        (c) => lower.length >= 4 && c.label.toLowerCase().includes(lower),
      )
      if (byText) matchedKey = byText.key
    }
    if (matchedKey) {
      const res = resolveRpgSceneChoice(matchedKey, context.activeScene, false)
      return { ...res, messages: [...out, ...res.messages] }
    }
  }

  // Priority 1: If a Raid Encounter is live, allow resolving tactical choices right in text
  if (
    store.activeRaid?.phase === 'encounter' &&
    store.activeRaid.encounter &&
    !store.activeRaid.encounter.finished
  ) {
    const enc = store.activeRaid.encounter
    const num = parseInt(lower, 10)
    const matchedChoice =
      !Number.isNaN(num) && num >= 1 && num <= enc.choices.length
        ? enc.choices[num - 1]
        : enc.choices.find(
            (c) =>
              c.kind === lower ||
              c.label.toLowerCase().includes(lower) ||
              (lower === 'shoot' && c.kind === 'combat'),
          )

    if (matchedChoice && !matchedChoice.disabled) {
      store.chooseRaidOption(matchedChoice.id)
      const after = useGameStore.getState().activeRaid
      const latestLog = after?.encounter?.log.slice(-1)[0]
      out.push(
        mkMsg(
          after?.phase === 'returning' ? 'success' : 'narrative',
          latestLog || `Executed ${matchedChoice.label}.`,
        ),
      )
      if (after?.phase === 'encounter' && after.encounter) {
        const nextList = after.encounter.choices
          .map((c, idx) => `[${idx + 1}] ${c.label}${c.disabled ? ' (locked)' : ''}`)
          .join('  |  ')
        out.push(mkMsg('system', `Next options: ${nextList}`))
      }
      return { messages: out }
    }
  }

  const intent = classifyRpgIntent(input)
  const matchedPawns = findPawnsInText(input, store.pawns, context?.lastPawnId)
  const onSitePawns = store.pawns.filter((p) => p.status !== 'on_raid' && p.hp > 0)

  // HELP
  if (intent === 'help') {
    out.push(
      mkMsg(
        'system',
        [
          'SMART TEXT-RPG COMMANDS (You play as MC Asher Vance · Fuzzy names & A/B/C choices supported!):',
          '• Dates & Interactive Choices: "Asher asks Elena on a date", "flirt with Elena", "talk to Nadia" -> unlocks A / B / C follow-up choices!',
          '• Gear, Guns & Treasured Keepsakes: "bag" / "gear", "give Elena brass locket", "equip shotgun on Asher"',
          '• AOE Sweeps & Foraging: "Asher scouts non-POI houses for supplies", "forage fields", "search woodland for timber"',
          '• Scavenging & Base: "look", "scout", "raid 1", "build double bed", "cook dinner", "craft ammo", "heal Elena", "relationships", "story"',
        ].join('\n'),
      ),
    )
    return { messages: out, activeScene: null }
  }

  // INVENTORY / FOOTLOCKER BAG ("bag", "gear", "items")
  if (intent === 'inventory') {
    if (store.inventory.length === 0) {
      out.push(
        mkMsg(
          'narrative',
          'Your Footlocker has no special firearms, tools, or treasured keepsakes right now. Sweep neighborhood houses or raid POIs to recover rare finds!',
        ),
      )
      return {
        messages: out,
        activeScene: null,
        suggestions: [
          { label: 'Sweep Houses', cmd: 'asher scouts non poi houses for supplies', accent: 'amber' },
          { label: 'Scout POIs', cmd: 'scout', accent: 'blue' },
        ],
      }
    }

    const lines = store.inventory
      .map((it, idx) => {
        const spec = ITEM_CATALOG[it.specId]
        if (!spec) return null
        const wishers = store.pawns
          .filter((p) => p.desiredItemIds?.includes(spec.id))
          .map((p) => p.callsign)
        return `[${idx + 1}] ${spec.name} (${spec.category.toUpperCase()} · ${spec.rarity.toUpperCase()})${wishers.length > 0 ? ` ★ Desired by ${wishers.join(', ')}` : ''} — ${spec.description}`
      })
      .filter(Boolean)
      .join('\n')

    out.push(mkMsg('narrative', `Compound Footlocker (${store.inventory.length} special items):\n${lines}`))
    out.push(
      mkMsg(
        'system',
        'Try "give Elena brass locket", "give Nadia espresso", or "equip shotgun on Asher".',
      ),
    )

    const firstKeepsake = store.inventory.find((it) => ITEM_CATALOG[it.specId]?.category === 'keepsake')
    const firstWeapon = store.inventory.find((it) => ITEM_CATALOG[it.specId]?.weaponId)
    const chips: RpgQuickSuggestion[] = []
    if (firstKeepsake) {
      const sp = ITEM_CATALOG[firstKeepsake.specId]
      const wisher = store.pawns.find((p) => p.desiredItemIds?.includes(sp.id)) || store.pawns.find((p) => !p.isPlayerMc)
      if (wisher && sp) {
        chips.push({
          label: `Give ${wisher.callsign}: ${sp.name.split(' ').slice(-1)[0]}`,
          cmd: `give ${wisher.callsign.toLowerCase()} ${sp.name.toLowerCase()}`,
          accent: 'amber',
        })
      }
    }
    if (firstWeapon) {
      const sp = ITEM_CATALOG[firstWeapon.specId]
      if (sp) {
        chips.push({
          label: `Equip ${sp.name.split(' ').slice(-1)[0]}`,
          cmd: `equip ${sp.name.toLowerCase()} on asher`,
          accent: 'olive',
        })
      }
    }
    chips.push({ label: 'Date Elena', cmd: 'asher asks elena on a date', accent: 'blue' })
    return { messages: out, activeScene: null, suggestions: chips }
  }

  // EQUIP SPECIAL WEAPON FROM FOOTLOCKER ("equip shotgun on asher")
  if (intent === 'equip') {
    const found = findInventoryItemInText(input, store.inventory)
    const target = matchedPawns[0]?.pawn || getMcPawn(store.pawns)
    if (!found) {
      out.push(mkMsg('warning', 'Which weapon from your Footlocker? Type "bag" to see available firearms and gear.'))
      return { messages: out, activeScene: null }
    }
    if (!target) {
      out.push(mkMsg('warning', 'No eligible survivor found to equip that gear.'))
      return { messages: out, activeScene: null }
    }
    const res = store.equipInventoryItem(found.item.uid, target.id)
    out.push(mkMsg(res.ok ? 'success' : 'warning', res.message))
    return { messages: out, focusPawnId: target.id, activeScene: null }
  }

  // 2D LAST STAND WAVE DEFENSE & LOOT MODE ("last stand", "2d wave", "defend barricade")
  if (intent === 'wave_mode') {
    const mode = /loot/i.test(lower) ? 'loot_run' : store.horde.active || store.horde.incoming ? 'horde' : 'loot_run'
    store.setWaveModalOpen(true, mode)
    out.push(
      mkMsg(
        'success',
        `Launching THE LAST STAND 2D Barricade ${mode === 'horde' ? 'Horde Defense' : 'Street Loot Wave'}! Aim with mouse/touch to defend Highway 193 and loot street caches.`,
      ),
    )
    return { messages: out, activeScene: null }
  }

  // DIRECT ITEM SEARCH ("search for sledgehammer", "find fire axe", "hunt for katana")
  if (intent === 'search_item') {
    const spec = findBestItemSpec(input)
    if (!spec) {
      out.push(
        mkMsg(
          'warning',
          'Which specific item are you hunting for? Try "search for sledgehammer", "find fire axe", "hunt for mosin", "find generator", "search for katana", "find spiffo", or open Ops → Direct Item Search to browse all 44 DayZ/PZ items.',
        ),
      )
      return {
        messages: out,
        activeScene: null,
        suggestions: [
          { label: 'Hunt: Sledgehammer', cmd: 'search for sledgehammer', accent: 'amber' },
          { label: 'Hunt: Fire Axe', cmd: 'search for fire axe', accent: 'amber' },
          { label: 'Hunt: Mosin Rifle', cmd: 'search for mosin', accent: 'crimson' },
          { label: 'Hunt: Generator', cmd: 'search for generator', accent: 'olive' },
        ],
      }
    }

    const namedIds = matchedPawns
      .map((m) => m.pawn)
      .filter((p) => !p.isDependent && p.hp > 18 && p.status !== 'on_raid')
      .map((p) => p.id)

    const res = store.searchForSpecificItem(spec.id, namedIds.length > 0 ? namedIds : undefined)
    if (!res.ok) {
      out.push(mkMsg('warning', res.error || 'Could not launch targeted item search.'))
      return { messages: out, activeScene: null }
    }

    out.push(
      mkMsg(
        'narrative',
        `${(res.squadNames || []).join(' & ')} checked intel (${spec.spawnHint || 'sector caches'}) and swept ${res.locationName} looking specifically for ${spec.name}.`,
      ),
    )
    out.push(mkMsg(res.foundExact ? 'success' : 'system', res.message))
    return {
      messages: out,
      activeScene: null,
      suggestions: [
        { label: 'Check Gear Bag', cmd: 'bag', accent: 'amber' },
        { label: `Hunt ${spec.name.split(' ').slice(-1)[0]} Again`, cmd: `search for ${spec.name.toLowerCase()}`, accent: 'olive' },
        { label: '2D Last Stand Wave', cmd: 'last stand', accent: 'crimson' },
      ],
    }
  }

  // AOE AREA SWEEP: Non-POI small houses, open fields, or woodland groves!
  if (intent === 'area_sweep') {
    const preferredKind: 'houses' | 'field' | 'woodland' =
      /\b(wood|woods|woodland|forest|trees|timber|grove)\b/i.test(lower)
        ? 'woodland'
        : /\b(field|fields|meadow|farm|park|grass|open)\b/i.test(lower)
          ? 'field'
          : 'houses'

    const safeB = sector.buildings.find((b) => b.id === sector.safehouseBuildingId)
    const sx = safeB ? safeB.center[0] : 0
    const sy = safeB ? safeB.center[1] : 0
    const swept = sector.sweptZones || []

    let targetCoord: { x: number; y: number } | null = null

    if (preferredKind === 'woodland' || preferredKind === 'field') {
      const patches = ensureSectorTerrain(sector)
        .filter((p) =>
          preferredKind === 'woodland'
            ? p.kind === 'woodland'
            : p.kind === 'field' || p.kind === 'park',
        )
        .filter(
          (p) => !swept.some((z) => Math.hypot(z.x - p.x, z.y - p.y) < 175),
        )
        .sort((a, b) => Math.hypot(a.x - sx, a.y - sy) - Math.hypot(b.x - sx, b.y - sy))

      if (patches.length > 0) {
        targetCoord = { x: patches[0].x, y: patches[0].y }
      }
    } else {
      // Find closest unswept cluster of non-POI small houses
      const poiIds = new Set(sector.pois.map((p) => p.buildingId))
      if (sector.safehouseBuildingId) poiIds.add(sector.safehouseBuildingId)
      const nonPoiHouses = sector.buildings
        .filter((b) => !poiIds.has(b.id))
        .filter(
          (b) => !swept.some((z) => Math.hypot(z.x - b.center[0], z.y - b.center[1]) < 185),
        )
        .sort(
          (a, b) =>
            Math.hypot(a.center[0] - sx, a.center[1] - sy) -
            Math.hypot(b.center[0] - sx, b.center[1] - sy),
        )

      if (nonPoiHouses.length > 0) {
        targetCoord = { x: nonPoiHouses[0].center[0], y: nonPoiHouses[0].center[1] }
      }
    }

    if (!targetCoord) {
      out.push(
        mkMsg(
          'warning',
          `All nearby ${preferredKind === 'houses' ? 'non-POI house blocks' : preferredKind + ' zones'} in ${sector.name} have already been combed! Try sweeping a different terrain type or open the Map's AOE Sweep tool.`,
        ),
      )
      return {
        messages: out,
        suggestions: [
          { label: 'Forage Fields', cmd: 'forage fields for supplies', accent: 'olive' },
          { label: 'Forage Woods', cmd: 'forage woodland for timber', accent: 'olive' },
          { label: 'Scout POIs', cmd: 'scout', accent: 'amber' },
        ],
      }
    }

    const namedIds = matchedPawns
      .map((m) => m.pawn)
      .filter((p) => !p.isDependent && p.hp > 18 && p.status !== 'on_raid')
      .map((p) => p.id)

    const res = store.sweepAoeArea({
      x: targetCoord.x,
      y: targetCoord.y,
      radius: 230,
      pawnIds: namedIds.length > 0 ? namedIds : undefined,
      preferredKind,
    })

    if (!res.ok) {
      out.push(mkMsg('warning', res.error || 'Could not complete area sweep.'))
      return { messages: out }
    }

    const lootStr = (Object.entries(res.loot || {}) as Array<[ResourceKey, number]>)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `+${v} ${RESOURCE_META[k].short}`)
      .join(', ')
    const squadStr = (res.squadNames || []).join(' & ')

    const sceneLine =
      res.kind === 'houses'
        ? `${squadStr} slipped backyard-to-backyard across ${res.houseCount} unmarked small houses (${res.label}), prying pantry doors and garages without triggering major street packs.`
        : res.kind === 'woodland'
          ? `${squadStr} worked quietly beneath the canopy of ${res.label}, hauling deadfall timber, wild herbs, and forage before dusk.`
          : `${squadStr} combed the tall grass and fence lines across ${res.label}, gathering wild seeds, stray supplies, and clean rainwater.`

    const foundSpec = res.foundItem ? ITEM_CATALOG[res.foundItem.specId] : undefined
    out.push(mkMsg('narrative', sceneLine))
    out.push(
      mkMsg(
        'success',
        `AOE Sweep complete (marked on Overworld Map): ${lootStr}${foundSpec ? ` + SPECIAL FIND: ${foundSpec.name} (${foundSpec.rarity.toUpperCase()} ${foundSpec.category})!` : ''} (+${res.noiseAdded}% threat).${res.injuryNote ? ` ${res.injuryNote}` : ''}`,
      ),
    )
    return {
      messages: out,
      focusPawnId: matchedPawns[0]?.pawn.id ?? null,
      activeScene: null,
      suggestions: [
        { label: 'Check Gear Bag', cmd: 'bag', accent: 'amber' },
        { label: 'Sweep More Houses', cmd: 'sweep non poi houses for supplies', accent: 'amber' },
        { label: 'Forage Fields', cmd: 'forage fields for food', accent: 'olive' },
        { label: 'Forage Woods', cmd: 'forage woodland for timber', accent: 'olive' },
      ],
    }
  }

  // LOOK / STATUS
  if (intent === 'look') {
    const phase = getDayPhase(store.minuteOfDay)
    const phaseDesc =
      phase === 'NIGHT'
        ? 'Pitch night blankets the streets beyond your floodlit walls.'
        : phase === 'DUSK'
          ? 'Long amber shadows stretch across the asphalt as dusk settles in.'
          : phase === 'DAWN'
            ? 'Cool grey dawn mist clings to the rooftops along the avenue.'
            : 'Pale daylight cuts across the silent rooftops and broken storefronts.'

    const crewLines = onSitePawns
      .map(
        (p) =>
          `  • ${p.name}${p.isPlayerMc ? ' [MC · YOU]' : ''}${p.isHero ? ' [HERO]' : p.isDependent ? ' [CHILD]' : ''}: ${p.currentTaskLabel} (HP ${Math.round(p.hp)}/${p.maxHp}, Morale ${Math.round(p.morale)}%)`,
      )
      .join('\n')

    const resSummary = (['food', 'water', 'ammo', 'meds', 'scrap', 'wood', 'nails'] as ResourceKey[])
      .map((k) => `${RESOURCE_META[k].short} ${Math.floor(store.resources[k])}`)
      .join(' · ')

    out.push(
      mkMsg(
        'narrative',
        `${phaseDesc} Your compound holds firm in ${sector.name} (${sector.pois.filter((p) => p.status !== 'CLEARED').length} active POIs nearby). Horde pressure sits at ${Math.round(store.horde.threat)}%. Footlocker holds ${store.inventory.length} special item(s) — type "bag" to inspect.`,
      ),
    )
    out.push(mkMsg('system', `Stockpile: ${resSummary}\nCrew on site (${onSitePawns.length}):\n${crewLines}`))
    if (store.activeRaid) {
      out.push(
        mkMsg(
          'warning',
          `Active Raid: ${store.activeRaid.poiName} (${store.activeRaid.phase.toUpperCase()} ${Math.round(store.activeRaid.progress * 100)}%).`,
        ),
      )
    }
    return { messages: out, activeScene: null }
  }

  // RELATIONSHIPS OVERVIEW
  if (intent === 'relationships') {
    const lines: string[] = []
    const seen = new Set<string>()
    for (const a of store.pawns) {
      for (const [bId, rel] of Object.entries(a.relationships || {})) {
        const key = [a.id, bId].sort().join(':')
        if (seen.has(key)) continue
        seen.add(key)
        const b = store.pawns.find((x) => x.id === bId)
        if (!b) continue
        if (rel.status !== 'stranger' || rel.affinity >= 25 || rel.affinity <= -10) {
          lines.push(
            `• ${a.callsign}${a.isPlayerMc ? ' (MC)' : ''} ↔ ${b.callsign}${b.isPlayerMc ? ' (MC)' : ''}: ${RELATIONSHIP_META[rel.status].label.toUpperCase()} (Affinity ${rel.affinity >= 0 ? `+${rel.affinity}` : rel.affinity}, Trust ${rel.trust})`,
          )
        }
      }
    }
    out.push(
      mkMsg(
        'narrative',
        lines.length > 0
          ? `Colony Bonds & Dynamics:\n${lines.join('\n')}`
          : 'Everyone is still getting to know each other. Talk, date, gift keepsakes, or run raids together to build bonds.',
      ),
    )
    return { messages: out, activeScene: null }
  }

  // INSPECT PAWN ("who is elena", "check on elaine")
  if (intent === 'inspect_pawn') {
    const target = matchedPawns[0]?.pawn || onSitePawns[0]
    if (!target) {
      out.push(mkMsg('warning', 'No survivors found to inspect.'))
      return { messages: out }
    }
    if (matchedPawns[0]?.fuzzyCorrected) {
      out.push(mkMsg('system', `(Matched "${matchedPawns[0].matchedToken}" → ${target.name})`))
    }
    const partner = findPartnerOf(target, store.pawns)
    const memBonus = getActiveMemoryMoodBonus(target)
    const memList =
      target.memories.length > 0
        ? target.memories.slice(0, 3).map((m) => `${m.label} (${m.moodDelta >= 0 ? '+' : ''}${m.moodDelta})`).join('; ')
        : 'None'
    const wishes = (target.desiredItemIds || [])
      .map((id) => ITEM_CATALOG[id]?.name)
      .filter(Boolean)
    const needs: string[] = []
    if (target.hp < target.maxHp * 0.8) needs.push('needs medical care')
    if (target.hunger > 55) needs.push('getting hungry')
    if (target.fatigue > 60) needs.push('needs rest')
    if (target.morale < 55) needs.push('morale is low')

    out.push(
      mkMsg(
        'narrative',
        `${target.name} ("${target.callsign}", Age ${target.age})${target.isPlayerMc ? ' — MC (YOU)' : ''}${target.isHero ? ' · HERO' : target.isDependent ? ' — DEPENDENT' : ''}\nStatus: ${target.currentTaskLabel} · HP ${Math.round(target.hp)}/${target.maxHp} · Morale ${Math.round(target.morale)}%${memBonus !== 0 ? ` (${memBonus > 0 ? '+' : ''}${memBonus} from memories)` : ''}\nTraits: ${target.traits.map((t) => TRAIT_META[t].label).join(', ')}\nPartner: ${partner ? partner.name : 'Unpartnered'}\nWishes For: ${wishes.length > 0 ? wishes.join(', ') : 'None'}\nRecent Memories: ${memList}\nAssessment: ${needs.length > 0 ? needs.join(', ') : 'Steady and ready.'}`,
      ),
    )
    return {
      messages: out,
      focusPawnId: target.id,
      activeScene: null,
      suggestions: [
        { label: `Date ${target.callsign}`, cmd: `asher asks ${target.callsign.toLowerCase()} on a date`, accent: 'amber' },
        { label: `Talk to ${target.callsign}`, cmd: `talk ${target.callsign}`, accent: 'blue' },
        { label: 'Gear Bag', cmd: 'bag', accent: 'olive' },
        { label: 'Relationships', cmd: 'relationships', accent: 'slate' },
      ],
    }
  }

  // DATE SCENE ("Asher asks Elane on a date", "ask Elena on a date")
  if (intent === 'date') {
    const { actor, target, correctionNote } = pickActorAndTarget(
      matchedPawns,
      store.pawns,
      context?.lastPawnId,
    )
    if (correctionNote) out.push(mkMsg('system', correctionNote))
    if (!target) {
      out.push(
        mkMsg(
          'warning',
          `Who would you like to ask on a date? Survivors here: ${onSitePawns.filter((p) => !p.isPlayerMc && !p.isDependent).map((p) => p.name).join(', ')}.`,
        ),
      )
      return { messages: out, activeScene: null }
    }
    if (target.status === 'on_raid') {
      out.push(mkMsg('warning', `${target.name} is currently out on a raid! Wait until they return.`))
      return { messages: out, focusPawnId: target.id, activeScene: null }
    }
    if (target.isDependent || !actor || actor.id === target.id) {
      out.push(mkMsg('warning', `Pick an available adult survivor to invite on a date.`))
      return { messages: out, activeScene: null }
    }
    const targetPartner = findPartnerOf(target, store.pawns)
    if (targetPartner && targetPartner.id !== actor.id) {
      out.push(
        mkMsg(
          'dialogue',
          `${target.name} smiles gently and touches ${actor.callsign}'s arm. "That's sweet, ${actor.callsign}, really—but I'm committed to ${targetPartner.callsign}."`,
        ),
      )
      return { messages: out, focusPawnId: target.id, activeScene: null }
    }
    const built = buildDateScene(actor, target)
    return {
      messages: [...out, ...built.messages],
      focusPawnId: target.id,
      activeScene: built.scene,
    }
  }

  // FLIRT / ROMANCE & EMBRACE / INTIMACY (Stateful Social Reasoning + A/B/C follow-ups!)
  if (intent === 'flirt' || intent === 'embrace') {
    const { actor, target, correctionNote } = pickActorAndTarget(
      matchedPawns,
      store.pawns,
      context?.lastPawnId,
    )
    if (correctionNote) out.push(mkMsg('system', correctionNote))

    if (!target) {
      out.push(
        mkMsg(
          'warning',
          `Who are you trying to reach? Survivors here: ${onSitePawns.map((p) => p.name).join(', ')}.`,
        ),
      )
      return { messages: out }
    }

    if (target.status === 'on_raid') {
      out.push(
        mkMsg('warning', `${target.name} is currently out on a raid! Wait until the squad returns to the safehouse.`),
      )
      return { messages: out, focusPawnId: target.id }
    }

    if (target.isDependent) {
      out.push(
        mkMsg(
          'dialogue',
          `${target.name} beams as you ruffle their hair and offer a reassuring smile. "We're gonna be okay behind these walls, right?"`,
        ),
      )
      out.push(mkMsg('success', `Reassured ${target.name} (+5 Morale).`))
      return { messages: out, focusPawnId: target.id }
    }

    if (!actor || actor.id === target.id) {
      out.push(mkMsg('warning', `Nobody else is on site right now to share a moment with ${target.name}.`))
      return { messages: out, focusPawnId: target.id }
    }

    const existingRel = target.relationships?.[actor.id] || {
      affinity: 10,
      trust: 25,
      status: 'stranger' as const,
    }
    const targetPartner = findPartnerOf(target, store.pawns)
    const actorPartner = findPartnerOf(actor, store.pawns)
    const arePartners = targetPartner?.id === actor.id
    const pr = getPronouns(target)

    // Case A: Already Partners!
    if (arePartners) {
      const doubleBed = store.compoundGrid.find((t) => t.structure === 'double_bed' && t.hp > 0)
      const isPrivateRoom = doubleBed
        ? (() => {
            const r = evaluatePrivateShelterRoom(store.compoundGrid, doubleBed.x, doubleBed.y)
            return r.enclosed && r.otherBedsInRoom === 0
          })()
        : false

      const triggerEmbrace =
        intent === 'embrace' &&
        Boolean(doubleBed) &&
        target.hp > target.maxHp * 0.45 &&
        actor.hp > actor.maxHp * 0.45 &&
        target.hunger < 75 &&
        actor.hunger < 75

      useGameStore.setState((s) => {
        const nextPawns = s.pawns.map((p) => ({
          ...p,
          relationships: { ...p.relationships },
          memories: [...p.memories],
        }))
        const a = nextPawns.find((p) => p.id === actor.id)!
        const b = nextPawns.find((p) => p.id === target.id)!
        adjustRelationshipPair(a, b, triggerEmbrace ? 8 : 7, triggerEmbrace ? 6 : 4)
        const moodGain = triggerEmbrace ? (isPrivateRoom ? 20 : 12) : 7
        a.morale = Math.min(100, a.morale + moodGain)
        b.morale = Math.min(100, b.morale + moodGain)

        if (triggerEmbrace) {
          a.lastEmbraceDay = s.day
          b.lastEmbraceDay = s.day
          for (const mate of [a, b]) {
            mate.memories = mate.memories.map((m) =>
              (m.tag === 'grief' || m.tag === 'trauma') && m.remainingHours
                ? { ...m, remainingHours: Math.max(1, m.remainingHours - 18) }
                : m,
            )
            addPawnMemory(
              mate,
              {
                day: s.day,
                label: isPrivateRoom
                  ? "Lover's Embrace — Shared a quiet night together"
                  : "Lover's Embrace (Shared room)",
                moodDelta: moodGain,
                remainingHours: 48,
                maxHours: 48,
                tag: 'lovers_embrace',
              },
              'lovers_embrace',
            )
          }
        } else {
          addPawnMemory(
            b,
            {
              day: s.day,
              label: `Shared warm banter with ${a.callsign}`,
              moodDelta: 6,
              remainingHours: 24,
              maxHours: 24,
              tag: 'bond',
            },
            'bond',
          )
        }
        return { pawns: nextPawns }
      })

      if (triggerEmbrace) {
        out.push(
          mkMsg(
            'dialogue',
            `${actor.callsign} and ${target.callsign} slip into ${isPrivateRoom ? 'their private enclosed quarters' : 'the shared bunkroom'} and pull the latch shut, finding a rare, quiet refuge together while the rain drums outside.`,
          ),
        )
        out.push(
          mkMsg(
            'success',
            `Lover's Embrace triggered! Both ${actor.callsign} & ${target.callsign} gained +${isPrivateRoom ? 20 : 12} Morale (48h), +8 Affinity, +6 Trust, and accelerated Trauma/Grief recovery.`,
          ),
        )
        return { messages: out, focusPawnId: target.id, activeScene: null }
      }

      out.push(
        mkMsg(
          'dialogue',
          `${target.name} catches ${actor.callsign}'s gaze across the compound and smiles softly, brushing fingers together. "Careful—keep looking at me like that and I'll forget my watch rotation."`,
        ),
      )
      out.push(
        mkMsg(
          'success',
          `Warm chemistry between partners ${actor.callsign} & ${target.callsign} (+7 Affinity, +4 Trust, +7 Morale).`,
        ),
      )
      const scene: ActiveRpgScene = {
        id: `scene-partner-flirt-${Date.now()}`,
        title: `Quiet Moment with Partner ${target.name}`,
        subtitle: `Choose ${actor.callsign}'s next move:`,
        actorPawnId: actor.id,
        targetPawnId: target.id,
        kind: 'flirt',
        choices: [
          {
            key: 'A',
            label: `Invite ${pr.obj} on a rooftop date tonight.`,
            preview: 'Romantic evening with A/B/C ending',
            actionId: 'chain_date',
          },
          {
            key: 'B',
            label: `Give ${pr.obj} a goodnight kiss and ask ${pr.obj} to stay the night.`,
            preview: "Lover's Embrace (+20 Morale, 48h)",
            actionId: 'date_kiss_and_stay',
          },
          {
            key: 'C',
            label: 'Walk the next perimeter watch together.',
            preview: '+10 Trust · +6 Affinity',
            actionId: 'walk_watch',
          },
        ],
      }
      return { messages: out, focusPawnId: target.id, activeScene: scene }
    }

    // Case B: Target is already partnered with SOMEONE ELSE (realistic relationship logic!)
    if (targetPartner && targetPartner.id !== actor.id) {
      out.push(
        mkMsg(
          'dialogue',
          `${actor.callsign} leans in with a wry grin, testing the waters with ${target.name}. ${target.callsign} chuckles and gently shakes ${pr.pos} head, glancing toward ${targetPartner.callsign}. "Flattering—seriously—but my heart's already spoken for here. Don't start drama inside the fence."`,
        ),
      )
      useGameStore.setState((s) => {
        const nextPawns = s.pawns.map((p) => ({
          ...p,
          relationships: { ...p.relationships },
        }))
        const a = nextPawns.find((p) => p.id === actor.id)!
        const b = nextPawns.find((p) => p.id === target.id)!
        adjustRelationshipPair(a, b, 2, -1)
        return { pawns: nextPawns }
      })
      out.push(
        mkMsg(
          'system',
          `Logic note: ${target.name} is partnered with ${targetPartner.name}.`,
        ),
      )
      return {
        messages: out,
        focusPawnId: target.id,
        activeScene: null,
        suggestions: [
          { label: `Talk to ${target.callsign}`, cmd: `talk ${target.callsign}`, accent: 'blue' },
          { label: 'Relationships', cmd: 'relationships', accent: 'slate' },
        ],
      }
    }

    // Case C: Unpartnered Target — Evaluate genuine chemistry roll based on mood, hunger, trust & traits!
    const moodFactor = (target.morale - 50) * 0.008
    const hungerPenalty = target.hunger > 65 ? -0.25 : 0
    const trustFactor = (existingRel.trust + existingRel.affinity) * 0.004
    const traitMod = target.traits.includes('paranoid')
      ? -0.1
      : target.traits.includes('steadfast')
        ? 0.08
        : 0
    const successScore = 0.55 + moodFactor + hungerPenalty + trustFactor + traitMod + Math.random() * 0.25

    let becamePartner = false
    let becameFriend = false

    useGameStore.setState((s) => {
      const nextPawns = s.pawns.map((p) => ({
        ...p,
        relationships: { ...p.relationships },
        memories: [...p.memories],
      }))
      const a = nextPawns.find((p) => p.id === actor.id)!
      const b = nextPawns.find((p) => p.id === target.id)!
      if (successScore >= 0.62) {
        const beforeStatus = b.relationships[a.id]?.status || 'stranger'
        const newAff = (b.relationships[a.id]?.affinity ?? 10) + 14
        const newTrust = (b.relationships[a.id]?.trust ?? 25) + 8
        const promotePartner = !actorPartner && newAff >= 60 && newTrust >= 50
        adjustRelationshipPair(a, b, 14, 8, promotePartner ? 'partner' : undefined)
        if (promotePartner) becamePartner = true
        else if (beforeStatus === 'stranger' && b.relationships[a.id]?.status === 'friend') {
          becameFriend = true
        }
        a.morale = Math.min(100, a.morale + 6)
        b.morale = Math.min(100, b.morale + 7)
        addPawnMemory(
          b,
          {
            day: s.day,
            label: promotePartner
              ? `Fell for ${a.callsign} behind the shelter walls`
              : `Flirted playfully with ${a.callsign}`,
            moodDelta: promotePartner ? 14 : 7,
            remainingHours: promotePartner ? 48 : 24,
            maxHours: promotePartner ? 48 : 24,
            tag: 'bond',
          },
          'bond',
        )
      } else {
        adjustRelationshipPair(a, b, 3, 1)
      }
      return { pawns: nextPawns }
    })

    if (successScore >= 0.62) {
      out.push(
        mkMsg(
          'dialogue',
          becamePartner
            ? `${target.name} stops mid-sentence, a genuine smile breaking through weeks of survival grit, and pulls ${actor.callsign} close. "You know what? If the world's ending anyway, I'd rather face it with you."`
            : `${target.name} laughs softly as ${actor.callsign} trades a charming line by the lantern light. "Didn't expect smooth talk in the middle of a zombie apocalypse—keep going."`,
        ),
      )
      out.push(
        mkMsg(
          'success',
          becamePartner
            ? `NEW PARTNERS! ${actor.name} & ${target.name} are now Partners (+14 Affinity, +8 Trust, +14 Morale).`
            : becameFriend
              ? `Sparks flew! ${actor.callsign} & ${target.callsign} became Friends (+14 Affinity, +8 Trust).`
              : `${target.callsign} responded warmly (+14 Affinity, +8 Trust, +7 Morale). Choose your next move [A / B / C] below:`,
        ),
      )

      const flirtScene: ActiveRpgScene = {
        id: `scene-flirt-${Date.now()}`,
        title: `Chemistry with ${target.name}`,
        subtitle: `The banter landed well. How does ${actor.callsign} follow up?`,
        actorPawnId: actor.id,
        targetPawnId: target.id,
        kind: 'flirt',
        choices: [
          {
            key: 'A',
            label: `Ask ${pr.obj} on a date tonight.`,
            preview: 'Starts a Date scene with romantic A/B/C choices',
            actionId: 'chain_date',
          },
          {
            key: 'B',
            label: `Offer ${pr.obj} a keepsake from your Footlocker.`,
            preview: 'Auto-picks a desired keepsake for massive bond boost',
            actionId: 'flirt_gift_keepsake',
          },
          {
            key: 'C',
            label: 'Walk the next perimeter watch together.',
            preview: '+10 Trust · +6 Affinity · +6 Morale',
            actionId: 'walk_watch',
          },
        ],
      }
      return { messages: out, focusPawnId: target.id, activeScene: flirtScene }
    }

    const reason =
      target.hunger > 65
        ? 'they are too hungry to focus'
        : target.morale < 50
          ? 'stress is weighing heavily on them'
          : 'they are still guarded and need more trust first'
    out.push(
      mkMsg(
        'dialogue',
        `${target.name} offers a tired half-smile at ${actor.callsign}. "Nice try, really... maybe once we've got full bellies and a quiet night."`,
      ),
    )
    out.push(
      mkMsg(
        'system',
        `Guarded reaction (${reason}). Gained +3 Affinity. Try gifting a treasured keepsake or asking them on a quiet date!`,
      ),
    )

    return {
      messages: out,
      focusPawnId: target.id,
      activeScene: null,
      suggestions: [
        { label: `Date ${target.callsign}`, cmd: `asher asks ${target.callsign.toLowerCase()} on a date`, accent: 'amber' },
        { label: `Give ${target.callsign} Food`, cmd: `give ${target.callsign} food`, accent: 'olive' },
        { label: 'Gear Bag', cmd: 'bag', accent: 'blue' },
      ],
    }
  }

  // GIFT / SHARE SUPPLIES OR TREASURED FOOTLOCKER ITEMS ("give elena brass locket", "give elena food")
  if (intent === 'gift') {
    const { actor, target, correctionNote } = pickActorAndTarget(
      matchedPawns,
      store.pawns,
      context?.lastPawnId,
    )
    if (correctionNote) out.push(mkMsg('system', correctionNote))
    if (!target || target.status === 'on_raid') {
      out.push(
        mkMsg(
          'warning',
          'Specify an on-site survivor to gift to (e.g. "give elena brass locket" or "give nadia food").',
        ),
      )
      return { messages: out, activeScene: null }
    }

    // Priority 1: Check if they are gifting a special Footlocker item (gun, tool, or treasured keepsake)
    const matchedItem = findInventoryItemInText(input, store.inventory)
    if (matchedItem) {
      const res = store.giftInventoryItem(matchedItem.item.uid, target.id, actor?.id)
      if (!res.ok) {
        out.push(mkMsg('warning', res.message))
        return { messages: out, focusPawnId: target.id, activeScene: null }
      }
      const pr = getPronouns(target)
      out.push(
        mkMsg(
          'dialogue',
          res.isDesired
            ? `${target.name}'s eyes widen as ${res.giverName} hands over the ${res.itemName}. "No way... you actually found one for me?! I've been wishing for this since week one. Thank you, ${actor?.callsign ?? 'Asher'}!"`
            : `${target.name} turns the ${res.itemName} over in ${pr.pos} hands with a warm smile. "You really want me to have this? Means more than you know."`,
        ),
      )
      out.push(
        mkMsg(
          'success',
          `${res.isDesired ? '★ TREASURED WISH FULFILLED! ' : ''}Gifted ${res.itemName} to ${target.name} (+${res.affinityDelta} Affinity, +${res.trustDelta} Trust, +${res.moraleDelta} Morale).`,
        ),
      )
      if (!target.isDependent && actor && actor.id !== target.id) {
        const giftScene: ActiveRpgScene = {
          id: `scene-gift-${Date.now()}`,
          title: `Gifted ${res.itemName} to ${target.name}`,
          subtitle: `${target.callsign} is beaming. Choose ${actor.callsign}'s follow-up:`,
          actorPawnId: actor.id,
          targetPawnId: target.id,
          kind: 'gift',
          choices: [
            {
              key: 'A',
              label: `Pull ${pr.obj} into a warm embrace.`,
              preview: '+10 Affinity · +8 Trust · +8 Morale',
              actionId: 'gift_embrace',
            },
            {
              key: 'B',
              label: `Ask ${pr.obj} on a date tonight.`,
              preview: 'Starts a Date scene with A/B/C romantic endings',
              actionId: 'chain_date',
            },
            {
              key: 'C',
              label: `Smile and tell ${pr.obj} they earned it.`,
              preview: '+10 Trust · +6 Affinity',
              actionId: 'gift_humble',
            },
          ],
        }
        return { messages: out, focusPawnId: target.id, activeScene: giftScene }
      }
      return { messages: out, focusPawnId: target.id, activeScene: null }
    }

    // Fallback: Basic Stockpile Resource Gift
    const resKey: ResourceKey = /water|drink|tea|coffee/i.test(lower)
      ? 'water'
      : /med|pill/i.test(lower)
        ? 'meds'
        : /band/i.test(lower)
          ? 'bandages'
          : /ammo|bullet/i.test(lower)
            ? 'ammo'
            : 'food'

    if (store.resources[resKey] < 1) {
      out.push(mkMsg('warning', `You don't have any ${RESOURCE_META[resKey].label} in the stockpile to share.`))
      return { messages: out, focusPawnId: target.id, activeScene: null }
    }

    useGameStore.setState((s) => {
      const nextPawns = s.pawns.map((p) => ({
        ...p,
        relationships: { ...p.relationships },
        memories: [...p.memories],
      }))
      const b = nextPawns.find((p) => p.id === target.id)!
      const a = actor ? nextPawns.find((p) => p.id === actor.id) : undefined
      b.morale = Math.min(100, b.morale + 10)
      if (resKey === 'food' || resKey === 'water') {
        b.hunger = Math.max(0, b.hunger - 30)
      }
      if (a && a.id !== b.id) {
        adjustRelationshipPair(a, b, 12, 10)
      }
      addPawnMemory(
        b,
        {
          day: s.day,
          label: `Gifted ${RESOURCE_META[resKey].label} when it mattered`,
          moodDelta: 8,
          remainingHours: 36,
          maxHours: 36,
          tag: 'bond',
        },
        'bond',
      )
      return {
        resources: { ...s.resources, [resKey]: Math.max(0, s.resources[resKey] - 1) },
        pawns: nextPawns,
      }
    })

    out.push(
      mkMsg(
        'dialogue',
        `${target.name} accepts the ${RESOURCE_META[resKey].label.toLowerCase()} with genuine gratitude. "You didn't have to spare this. I won't forget it."`,
      ),
    )
    out.push(
      mkMsg(
        'success',
        `Shared -1 ${RESOURCE_META[resKey].short} with ${target.callsign} (+10 Morale, +12 Affinity, +10 Trust).`,
      ),
    )
    return {
      messages: out,
      focusPawnId: target.id,
      activeScene: null,
      suggestions: [
        { label: `Date ${target.callsign}`, cmd: `asher asks ${target.callsign.toLowerCase()} on a date`, accent: 'amber' },
        { label: `Talk to ${target.callsign}`, cmd: `talk ${target.callsign}`, accent: 'blue' },
        { label: 'Gear Bag', cmd: 'bag', accent: 'slate' },
      ],
    }
  }

  // COMFORT / CHEER UP / MEDIATE
  if (intent === 'comfort') {
    const { actor, target, correctionNote } = pickActorAndTarget(
      matchedPawns,
      store.pawns,
      context?.lastPawnId,
    )
    if (correctionNote) out.push(mkMsg('system', correctionNote))
    const chosen = target || onSitePawns.sort((a, b) => a.morale - b.morale)[0]
    if (!chosen) {
      out.push(mkMsg('warning', 'No survivors on site right now.'))
      return { messages: out }
    }
    useGameStore.setState((s) => {
      const nextPawns = s.pawns.map((p) => ({
        ...p,
        relationships: { ...p.relationships },
        memories: [...p.memories],
      }))
      const b = nextPawns.find((p) => p.id === chosen.id)!
      const a = actor ? nextPawns.find((p) => p.id === actor.id) : undefined
      b.morale = Math.min(100, b.morale + 11)
      b.memories = b.memories.map((m) =>
        (m.tag === 'grief' || m.tag === 'trauma' || m.tag === 'disturbed_sleep') && m.remainingHours
          ? { ...m, remainingHours: Math.max(1, m.remainingHours - 20) }
          : m,
      )
      if (a && a.id !== b.id) {
        adjustRelationshipPair(a, b, 10, 10)
      }
      return { pawns: nextPawns }
    })
    out.push(
      mkMsg(
        'dialogue',
        `${chosen.name} lets out a long breath as ${actor?.callsign ?? 'Asher'} sits beside them by the stove. "Thanks... sometimes it helps just hearing someone say we're going to make it."`,
      ),
    )
    out.push(
      mkMsg(
        'success',
        `Comforted ${chosen.callsign} (+11 Morale, +10 Affinity/Trust, reduced Grief/Trauma duration).`,
      ),
    )
    return { messages: out, focusPawnId: chosen.id, activeScene: null }
  }

  // TRAIN / SPAR
  if (intent === 'train') {
    const { actor, target, correctionNote } = pickActorAndTarget(
      matchedPawns,
      store.pawns,
      context?.lastPawnId,
    )
    if (correctionNote) out.push(mkMsg('system', correctionNote))
    const partner = target || onSitePawns.find((p) => !p.isDependent && p.id !== actor?.id)
    if (!partner || partner.isDependent) {
      out.push(mkMsg('warning', 'Pick an adult survivor on site to spar or train with (e.g. "spar with nadia").'))
      return { messages: out }
    }
    useGameStore.setState((s) => {
      const nextPawns = s.pawns.map((p) => ({
        ...p,
        skills: { ...p.skills },
        relationships: { ...p.relationships },
      }))
      const b = nextPawns.find((p) => p.id === partner.id)!
      const a = actor && actor.id !== b.id ? nextPawns.find((p) => p.id === actor.id) : undefined
      b.fatigue = Math.min(95, b.fatigue + 9)
      b.morale = Math.min(100, b.morale + 5)
      if (b.skills.combat < 10 && Math.random() < 0.45) {
        b.skills.combat += 1
      }
      if (a) {
        a.fatigue = Math.min(95, a.fatigue + 9)
        adjustRelationshipPair(a, b, 5, 9)
      }
      return { pawns: nextPawns }
    })
    out.push(
      mkMsg(
        'dialogue',
        `${partner.name} blocks a wooden training baton and grins through the sweat. "Faster footwork next round, ${actor?.callsign ?? 'Asher'}—if runners breach the alley, reflexes keep us breathing."`,
      ),
    )
    out.push(
      mkMsg('success', `Ran tactical drills with ${partner.callsign} (+9 Trust, +5 Affinity, +5 Morale, Combat sharpened!).`),
    )
    return { messages: out, focusPawnId: partner.id, activeScene: null }
  }

  // ARGUE / CONFRONT
  if (intent === 'argue') {
    const { actor, target, correctionNote } = pickActorAndTarget(
      matchedPawns,
      store.pawns,
      context?.lastPawnId,
    )
    if (correctionNote) out.push(mkMsg('system', correctionNote))
    if (!target || !actor || target.id === actor.id) {
      out.push(mkMsg('warning', 'Specify who is clashing (e.g. "argue with devon").'))
      return { messages: out }
    }
    useGameStore.setState((s) => {
      const nextPawns = s.pawns.map((p) => ({
        ...p,
        relationships: { ...p.relationships },
      }))
      const a = nextPawns.find((p) => p.id === actor.id)!
      const b = nextPawns.find((p) => p.id === target.id)!
      adjustRelationshipPair(a, b, -14, -6)
      b.morale = Math.max(10, b.morale - 6)
      return { pawns: nextPawns }
    })
    out.push(
      mkMsg(
        'dialogue',
        `Tempers snap near the stockpile. ${target.name} glares back at ${actor.callsign}. "If you think you can do my watch better, grab a rifle and stand in the rain yourself!"`,
      ),
    )
    out.push(mkMsg('warning', `Friction spiked between ${actor.callsign} & ${target.callsign} (-14 Affinity, -6 Trust).`))
    return {
      messages: out,
      focusPawnId: target.id,
      activeScene: null,
      suggestions: [
        { label: `Apologize to ${target.callsign}`, cmd: `apologize to ${target.callsign}`, accent: 'olive' },
        { label: 'Relationships', cmd: 'relationships', accent: 'slate' },
      ],
    }
  }

  // TALK (offers interactive A/B/C follow-up!)
  if (intent === 'talk') {
    const { actor, target, correctionNote } = pickActorAndTarget(
      matchedPawns,
      store.pawns,
      context?.lastPawnId,
    )
    if (correctionNote) out.push(mkMsg('system', correctionNote))
    if (!target || target.status === 'on_raid') {
      out.push(
        mkMsg(
          'warning',
          `Who would you like to talk to? Present: ${onSitePawns.map((p) => p.name).join(', ')}.`,
        ),
      )
      return { messages: out }
    }

    useGameStore.setState((s) => {
      const nextPawns = s.pawns.map((p) => ({
        ...p,
        relationships: { ...p.relationships },
        memories: [...p.memories],
      }))
      const tp = nextPawns.find((p) => p.id === target.id)
      const bp = actor && actor.id !== target.id ? nextPawns.find((p) => p.id === actor.id) : undefined
      if (tp) {
        tp.morale = Math.min(100, tp.morale + 5)
        addPawnMemory(
          tp,
          {
            day: s.day,
            label: 'Had a grounding heart-to-heart talk',
            moodDelta: 5,
            remainingHours: 18,
            maxHours: 18,
            tag: 'bond',
          },
          'bond',
        )
        if (bp) adjustRelationshipPair(tp, bp, 5, 5)
      }
      return { pawns: nextPawns }
    })

    const partner = findPartnerOf(target, store.pawns)
    let line = ''
    if (target.heroId === 'asher') {
      line = `"Sightlines down Highway 193 look quiet for now," Asher murmurs, checking his rifle bolt. "Keep the walls patched and the ammo dry—I've got everyone's six."`
    } else if (target.isDependent) {
      line = `${target.name} looks up from a charcoal sketch of the shelter walls and grins. "Are we safe tonight? I drew the watchtower!"`
    } else if (partner) {
      line = `${target.name} exhales over a warm tin mug. "Having ${partner.callsign} under the same roof keeps me sane out here. Just say the word when we're ready to sweep the next block."`
    } else if (target.traits.includes('handy')) {
      line = `${target.name} wipes grease from their knuckles. "Give me scrap and nails and I'll turn this yard into a fortress."`
    } else if (target.traits.includes('medic')) {
      line = `${target.name} inventories the bandage roll. "Keep your people from doing anything reckless—our antibiotics won't last forever."`
    } else {
      line = `${target.name} checks the barricade latch and nods warmly at ${actor?.callsign ?? 'you'}. "Still breathing, still standing. What's on your mind?"`
    }

    out.push(mkMsg('dialogue', line))
    out.push(
      mkMsg(
        'success',
        `${target.callsign} gained +5 Morale${actor && actor.id !== target.id ? ` and bonded with ${actor.callsign} (+5 Affinity/Trust)` : ''}.`,
      ),
    )

    if (!target.isDependent && actor && actor.id !== target.id) {
      const pr = getPronouns(target)
      const talkScene: ActiveRpgScene = {
        id: `scene-talk-${Date.now()}`,
        title: `Conversation with ${target.name}`,
        subtitle: `Keep the conversation going — pick [A], [B], or [C]:`,
        actorPawnId: actor.id,
        targetPawnId: target.id,
        kind: 'talk',
        choices: [
          {
            key: 'A',
            label: `Ask what ${pr.sub} misses most from before the fall.`,
            preview: 'Reveals their desired keepsakes & +7 Trust',
            actionId: 'talk_wishes',
          },
          {
            key: 'B',
            label: `Ask ${pr.obj} on a date tonight.`,
            preview: 'Starts a Date scene with romantic A/B/C options',
            actionId: 'chain_date',
          },
          {
            key: 'C',
            label: 'Plan perimeter defenses & supply sweeps.',
            preview: '+10 Trust · +5 Morale',
            actionId: 'talk_tactics',
          },
        ],
      }
      return { messages: out, focusPawnId: target.id, activeScene: talkScene }
    }

    return {
      messages: out,
      focusPawnId: target.id,
      activeScene: null,
    }
  }

  // SCOUT POIs
  if (intent === 'scout') {
    const list = getSortedPois().slice(0, 6)
    if (list.length === 0) {
      out.push(
        mkMsg(
          'warning',
          'Every marked POI in this sector has been picked clean! Import a new real-world sector to keep scavenging.',
        ),
      )
      return { messages: out }
    }
    const lines = list
      .map(
        ({ poi, dist }, idx) =>
          `[${idx + 1}] ${poi.name} (${POI_CATEGORY_META[poi.category].label}) — ${dist}m · Danger ${poi.danger}${poi.hasTrappedSurvivor ? ' · SOS SIGNAL!' : ''}`,
      )
      .join('\n')
    out.push(mkMsg('narrative', `Binocular recon from the roof spots ${list.length} closest targets:\n${lines}`))
    out.push(mkMsg('system', 'Try "raid 1", "send Asher and Elena to raid food", or tap a target below.'))
    return {
      messages: out,
      suggestions: list.slice(0, 4).map(({ poi }, idx) => ({
        label: `Raid #${idx + 1}: ${poi.name.slice(0, 14)}`,
        cmd: `raid ${idx + 1}`,
        accent: 'crimson' as const,
      })),
    }
  }

  // RAID (supports named squads AND natural POI categories!)
  if (intent === 'raid') {
    if (store.activeRaid) {
      out.push(
        mkMsg(
          'warning',
          `A squad is already deployed to ${store.activeRaid.poiName} (${store.activeRaid.phase}). Wait for extraction or resolve contact here.`,
        ),
      )
      return { messages: out }
    }
    const list = getSortedPois()
    if (list.length === 0) {
      out.push(mkMsg('warning', 'No unsearched POIs remain in this sector.'))
      return { messages: out }
    }

    const target = findPoiInText(input, list) || list[0]
    const namedSquad = matchedPawns
      .map((m) => m.pawn)
      .filter((p) => !p.isDependent && p.hp > 20 && p.status !== 'on_raid')
      .slice(0, 4)

    const ready =
      namedSquad.length > 0
        ? namedSquad
        : store.pawns
            .filter((p) => !p.isDependent && p.hp > 20 && p.status !== 'on_raid')
            .sort((a, b) => b.skills.scavenge + b.skills.combat - (a.skills.scavenge + a.skills.combat))
            .slice(0, 2)

    if (ready.length === 0) {
      out.push(mkMsg('warning', 'No healthy adult survivors are available for a raid right now.'))
      return { messages: out }
    }

    const res = store.dispatchRaid({
      poiId: target.poi.id,
      pawnIds: ready.map((p) => p.id),
      medkits: store.resources.meds > 0 ? 1 : 0,
      ammoAllocated: Math.min(12, Math.floor(store.resources.ammo)),
    })

    if (!res.ok) {
      out.push(mkMsg('warning', res.error || 'Could not launch raid.'))
    } else {
      out.push(
        mkMsg(
          'success',
          `Dispatched ${ready.map((p) => p.name).join(' & ')} toward ${target.poi.name} (${target.dist}m, Danger: ${target.poi.danger}).`,
        ),
      )
    }
    return { messages: out }
  }

  // BUILD
  if (intent === 'build') {
    const struct = findStructureInText(input)
    if (!struct) {
      out.push(
        mkMsg(
          'warning',
          'Specify what to build: wall, barricade, door, tower, planter, water collector, bed, double bed, workbench, stove, or stockpile.',
        ),
      )
      return { messages: out }
    }
    const spot = findOpenCompoundTile(struct)
    if (!spot) {
      out.push(mkMsg('warning', 'No suitable open tile found on the 24×24 compound grid.'))
      return { messages: out }
    }
    const res = store.placeBlueprint(spot.x, spot.y, struct)
    if (!res.ok) {
      out.push(mkMsg('warning', `Cannot build ${STRUCTURE_SPECS[struct].label}: ${res.error}`))
    } else {
      out.push(
        mkMsg(
          'success',
          `Staked ${STRUCTURE_SPECS[struct].label} blueprint at compound tile (${spot.x}, ${spot.y}). Builders are heading over!`,
        ),
      )
    }
    return { messages: out }
  }

  // CRAFT
  if (intent === 'craft') {
    const hasBench = store.compoundGrid.some((t) => t.structure === 'workbench' && t.hp > 0)
    if (!hasBench) {
      out.push(mkMsg('warning', 'You need a working Workbench inside the compound to craft gear.'))
      return { messages: out }
    }
    if (/band|med|cloth/i.test(lower)) {
      if (store.resources.wood < 1 || store.resources.water < 1) {
        out.push(mkMsg('warning', 'Need 1 Wood & 1 Water to boil cloth and craft bandages.'))
        return { messages: out }
      }
      useGameStore.setState((s) => ({
        resources: {
          ...s.resources,
          wood: s.resources.wood - 1,
          water: s.resources.water - 1,
          bandages: s.resources.bandages + 3,
        },
      }))
      out.push(mkMsg('success', 'Boiled clean cloth at the workbench: crafted +3 Bandages (-1 Wood, -1 Water).'))
      return { messages: out }
    }
    if (store.resources.scrap < 3) {
      out.push(mkMsg('warning', 'Need 3 Scrap Metal to hand-load ammunition at the workbench.'))
      return { messages: out }
    }
    useGameStore.setState((s) => ({
      resources: {
        ...s.resources,
        scrap: s.resources.scrap - 3,
        ammo: s.resources.ammo + 6,
      },
    }))
    out.push(mkMsg('success', 'Hand-loaded brass casings at the workbench: crafted +6 Ammo (-3 Scrap).'))
    return { messages: out }
  }

  // COOK
  if (intent === 'cook') {
    if (store.resources.food < 2 || store.resources.wood < 1) {
      out.push(mkMsg('warning', 'Need at least 2 Food and 1 Wood to cook a hot camp meal.'))
      return { messages: out }
    }
    useGameStore.setState((s) => ({
      resources: {
        ...s.resources,
        food: s.resources.food - 2,
        wood: s.resources.wood - 1,
      },
      pawns: s.pawns.map((p) =>
        p.status !== 'on_raid' && p.hp > 0
          ? {
              ...p,
              hunger: Math.max(0, p.hunger - 26),
              morale: Math.min(100, p.morale + 9),
            }
          : p,
      ),
    }))
    out.push(
      mkMsg(
        'success',
        'A warm stew simmers over the camp stove (-2 Food, -1 Wood). On-site survivors restored -26 Hunger and +9 Morale.',
      ),
    )
    return { messages: out }
  }

  // HEAL (supports naming a specific survivor!)
  if (intent === 'heal') {
    const namedTarget = matchedPawns[0]?.pawn
    const wounded =
      namedTarget && namedTarget.status !== 'on_raid' && namedTarget.hp < namedTarget.maxHp
        ? namedTarget
        : store.pawns
            .filter((p) => p.status !== 'on_raid' && p.hp < p.maxHp)
            .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0]
    if (!wounded) {
      out.push(mkMsg('narrative', 'Everyone inside the compound is already patched up and at full health.'))
      return { messages: out }
    }
    const useMed = wounded.hp <= 0 || (store.resources.bandages <= 0 && store.resources.meds > 0)
    if (!useMed && store.resources.bandages <= 0) {
      out.push(mkMsg('warning', 'No Bandages or Meds left in the stockpile! Raid a Medical POI or craft bandages.'))
      return { messages: out }
    }
    const healAmt = useMed ? 45 : 28
    useGameStore.setState((s) => ({
      resources: {
        ...s.resources,
        meds: useMed ? Math.max(0, s.resources.meds - 1) : s.resources.meds,
        bandages: !useMed ? Math.max(0, s.resources.bandages - 1) : s.resources.bandages,
      },
      pawns: s.pawns.map((p) =>
        p.id === wounded.id
          ? {
              ...p,
              hp: Math.min(p.maxHp, p.hp + healAmt),
              status: p.status === 'downed' ? 'idle' : p.status,
            }
          : p,
      ),
    }))
    out.push(
      mkMsg(
        'success',
        `Treated ${wounded.name} with ${useMed ? 'field antibiotics (-1 Meds)' : 'clean dressing (-1 Bandage)'} for +${healAmt} HP.`,
      ),
    )
    return { messages: out, focusPawnId: wounded.id }
  }

  // REST / PASS TIME
  if (intent === 'rest') {
    useGameStore.setState((s) => {
      let nextMin = s.minuteOfDay + 120
      let nextDay = s.day
      if (nextMin >= 1440) {
        nextMin -= 1440
        nextDay += 1
      }
      return {
        day: nextDay,
        minuteOfDay: nextMin,
        pawns: s.pawns.map((p) =>
          p.status !== 'on_raid' && p.hp > 0
            ? {
                ...p,
                fatigue: Math.max(0, p.fatigue - 28),
                hp: Math.min(p.maxHp, p.hp + 8),
              }
            : p,
        ),
      }
    })
    out.push(
      mkMsg(
        'narrative',
        'Two quiet hours pass inside the compound. On-site survivors caught their breath (-28 Fatigue, +8 HP).',
      ),
    )
    return { messages: out }
  }

  // STORY
  if (intent === 'story') {
    const triggered = store.triggerNarrativeEventNow()
    if (triggered) {
      const ev = useGameStore.getState().storyteller.activeEvent
      out.push(mkMsg('narrative', `Incoming story beat: "${ev?.title}" — opening tactical decision card.`))
    } else {
      out.push(mkMsg('system', 'Radio static hums quietly. No new narrative event ready right now.'))
    }
    return { messages: out }
  }

  // HORDE
  if (intent === 'horde') {
    if (/test|siren|alarm|trigger/i.test(lower)) {
      store.triggerHordeNow()
      out.push(
        mkMsg(
          'warning',
          'Perimeter siren sounded! Infected are migrating toward your walls—switch to Compound to watch the defense!',
        ),
      )
    } else {
      const walls = store.compoundGrid.filter(
        (t) => t.structure === 'reinforced_wall' || t.structure === 'wood_barricade',
      ).length
      const guards = store.pawns.filter((p) => !p.isDependent && p.jobs.guard && p.hp > 0).length
      out.push(
        mkMsg(
          'narrative',
          `Horde pressure is at ${Math.round(store.horde.threat)}%. Perimeter holds ${walls} walls/barricades with ${guards} assigned guards (${Math.floor(store.resources.ammo)} ammo). Type "horde test" to sound the siren.`,
        ),
      )
    }
    return { messages: out }
  }

  // CAMPFIRE MORALE MOMENT ("sing", "joke", "laugh", "relax", "journal")
  if (intent === 'campfire_fun') {
    useGameStore.setState((s) => ({
      pawns: s.pawns.map((p) =>
        p.status !== 'on_raid' && p.hp > 0 ? { ...p, morale: Math.min(100, p.morale + 5) } : p,
      ),
    }))
    out.push(
      mkMsg(
        'dialogue',
        'For a few golden minutes around the camp stove, the dead outside fade into the background as quiet laughter and low humming warm the shelter.',
      ),
    )
    out.push(mkMsg('success', 'Camp spirits lifted (+5 Morale across on-site crew).'))
    return { messages: out }
  }

  // SMART CONTEXTUAL FALLBACK: If they mentioned a survivor name, respond in-character instead of failing!
  if (matchedPawns.length > 0) {
    const target = matchedPawns[0].pawn
    if (matchedPawns[0].fuzzyCorrected) {
      out.push(mkMsg('system', `(Matched "${matchedPawns[0].matchedToken}" → ${target.name})`))
    }
    out.push(
      mkMsg(
        'dialogue',
        `${target.name} turns from ${target.currentTaskLabel.toLowerCase()} and listens attentively. "Got a specific plan for me? We can talk, spar, share supplies, or gear up for a run."`,
      ),
    )
    return {
      messages: out,
      focusPawnId: target.id,
      suggestions: [
        { label: `Talk to ${target.callsign}`, cmd: `talk ${target.callsign}`, accent: 'blue' },
        { label: `Flirt w/ ${target.callsign}`, cmd: `flirt with ${target.callsign}`, accent: 'amber' },
        { label: `Spar w/ ${target.callsign}`, cmd: `spar with ${target.callsign}`, accent: 'crimson' },
        { label: `Inspect ${target.callsign}`, cmd: `check on ${target.callsign}`, accent: 'slate' },
      ],
    }
  }

  // Helpful, grounded guidance rather than a brittle error
  out.push(
    mkMsg(
      'system',
      `You pause by the compound table weighing "${input}". Try natural actions like "flirt with Elena", "talk to Asher", "give Nadia food", "send Asher to raid food", "build double bed", "cook dinner", or "help".`,
    ),
  )
  return {
    messages: out,
    suggestions: [
      { label: 'Look Around', cmd: 'look', accent: 'slate' },
      { label: 'Flirt w/ Elena', cmd: 'flirt with elena', accent: 'amber' },
      { label: 'Scout POIs', cmd: 'scout', accent: 'blue' },
      { label: 'Relationships', cmd: 'relationships', accent: 'olive' },
    ],
  }
}
