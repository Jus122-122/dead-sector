import { ITEM_CATALOG } from '../data/items'
import type { InventoryItem, ItemSpec, MapPoi, Pawn, StructureType } from '../types/game'

/**
 * Standard Levenshtein edit distance for fuzzy name/command matching
 * (so "Elaine" / "Elane" -> "Elena", "Ashir" -> "Asher", "Devin" -> "Devon", etc.).
 */
export function editDistance(a: string, b: string): number {
  const s = a.toLowerCase()
  const t = b.toLowerCase()
  if (s === t) return 0
  if (s.length === 0) return t.length
  if (t.length === 0) return s.length

  const prev = new Array<number>(t.length + 1)
  const curr = new Array<number>(t.length + 1)
  for (let j = 0; j <= t.length; j++) prev[j] = j

  for (let i = 1; i <= s.length; i++) {
    curr[0] = i
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
    }
    for (let j = 0; j <= t.length; j++) prev[j] = curr[j]
  }
  return prev[t.length]
}

function tokenSimilarity(queryToken: string, candidateToken: string): number {
  const q = queryToken.toLowerCase().replace(/[^a-z0-9]/g, '')
  const c = candidateToken.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (!q || !c) return 0
  if (q === c) return 1
  if (c.startsWith(q) && q.length >= 3) return 0.92
  if (q.startsWith(c) && c.length >= 3) return 0.88
  const dist = editDistance(q, c)
  const maxLen = Math.max(q.length, c.length)
  if (maxLen <= 3 && dist > 1) return 0
  const score = 1 - dist / maxLen
  // Boost same-first-letter phonetic closeness (e.g., "Elaine" / "Elane" vs "Elena")
  const sameInitial = q[0] === c[0] ? 0.12 : 0
  return Math.min(0.99, score + sameInitial)
}

const STOP_WORDS = new Set([
  'with',
  'to',
  'at',
  'on',
  'the',
  'a',
  'an',
  'my',
  'myself',
  'our',
  'and',
  'or',
  'for',
  'about',
  'into',
  'from',
  'of',
  'in',
  'up',
  'out',
  'now',
  'please',
  'can',
  'i',
  'me',
  'go',
  'do',
  'try',
  'let',
  'lets',
  'make',
  'some',
  'take',
  'takes',
  'flirt',
  'flirts',
  'kiss',
  'hug',
  'cuddle',
  'date',
  'romance',
  'compliment',
  'charm',
  'comfort',
  'talk',
  'talks',
  'chat',
  'speak',
  'ask',
  'asks',
  'asked',
  'askes',
  'give',
  'gives',
  'gift',
  'gifts',
  'hand',
  'offer',
  'equip',
  'equips',
  'wield',
  'share',
  'train',
  'spar',
  'fight',
  'argue',
  'heal',
  'patch',
  'bandage',
  'raid',
  'loot',
  'scavenge',
  'scout',
  'scouts',
  'sweep',
  'sweeps',
  'forage',
  'send',
  'build',
  'craft',
  'cook',
  'check',
  'who',
  'is',
  'how',
  'are',
  'her',
  'him',
  'them',
  'she',
  'he',
  'bag',
  'gear',
  'item',
  'items',
  'brass',
  'locket',
  'coffee',
  'espresso',
  'shotgun',
  'rifle',
  'pistol',
  'revolver',
  'carbine',
  'guitar',
  'camera',
  'polaroid',
  'flask',
  'bourbon',
  'candle',
  'cedar',
  'watch',
  'music',
  'box',
  'toolkit',
  'socket',
  'surgical',
  'binoculars',
  'lockpick',
  'halligan',
  'sketchbook',
  'houses',
  'house',
  'fields',
  'field',
  'woodland',
  'woods',
  'supplies',
  'supply',
  'poi',
  'non',
  'dont',
])

export interface PawnMatchResult {
  pawn: Pawn
  confidence: number
  matchedToken: string
  fuzzyCorrected: boolean
}

/**
 * Extracts all pawn references from a natural-language sentence using fuzzy name & callsign matching.
 * Supports pronouns ("her", "him", "them") via `lastPawnId`.
 */
export function findPawnsInText(
  text: string,
  pawns: Pawn[],
  lastPawnId?: string | null,
): PawnMatchResult[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w))

  const matches: Array<PawnMatchResult & { order: number }> = []
  const usedIds = new Set<string>()

  for (let wIdx = 0; wIdx < words.length; wIdx++) {
    const word = words[wIdx]
    let best: { pawn: Pawn; score: number; exact: boolean } | null = null

    for (const pawn of pawns) {
      if (usedIds.has(pawn.id)) continue
      const nameParts = [
        ...pawn.name.toLowerCase().replace(/"/g, '').split(/\s+/),
        pawn.callsign.toLowerCase(),
      ].filter((x) => x.length >= 2)

      for (const part of nameParts) {
        const score = tokenSimilarity(word, part)
        if (score >= 0.62 && (!best || score > best.score)) {
          best = { pawn, score, exact: word === part }
        }
      }
    }

    if (best) {
      usedIds.add(best.pawn.id)
      matches.push({
        pawn: best.pawn,
        confidence: best.score,
        matchedToken: word,
        fuzzyCorrected: !best.exact && best.score < 0.92,
        order: wIdx,
      })
    }
  }

  // Handle pronoun reference if no explicit name was given
  if (matches.length === 0 && lastPawnId && /\b(her|him|them|she|he)\b/i.test(text)) {
    const remembered = pawns.find((p) => p.id === lastPawnId)
    if (remembered) {
      matches.push({
        pawn: remembered,
        confidence: 0.9,
        matchedToken: 'pronoun',
        fuzzyCorrected: false,
        order: 0,
      })
    }
  }

  return matches.sort((a, b) => a.order - b.order)
}

/**
 * Matches a special Footlocker InventoryItem (gun, tool, or treasured keepsake) mentioned in text.
 */
export function findInventoryItemInText(
  text: string,
  inventory: InventoryItem[],
): { item: InventoryItem; spec: ItemSpec } | null {
  if (inventory.length === 0) return null
  const lower = text.toLowerCase()
  const words = lower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3)

  let best: { item: InventoryItem; spec: ItemSpec; score: number } | null = null

  for (const item of inventory) {
    const spec = ITEM_CATALOG[item.specId]
    if (!spec) continue
    const nameLower = spec.name.toLowerCase()
    if (lower.includes(nameLower)) {
      return { item, spec }
    }

    const keywords = [
      ...nameLower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/),
      ...spec.id.split('_'),
      ...spec.tags,
    ].filter((k) => k.length >= 3 && k !== 'the' && k !== 'and')

    let itemScore = 0
    for (const w of words) {
      for (const kw of keywords) {
        if (w === kw) {
          itemScore += kw.length >= 5 ? 1.5 : 1.0
        } else if (tokenSimilarity(w, kw) >= 0.78) {
          itemScore += 0.85
        }
      }
    }

    if (itemScore >= 0.85 && (!best || itemScore > best.score)) {
      best = { item, spec, score: itemScore }
    }
  }

  return best ? { item: best.item, spec: best.spec } : null
}

export function findStructureInText(text: string): StructureType | null {
  const patterns: Array<{ re: RegExp; structure: StructureType }> = [
    { re: /double\s*bed|dbl\s*bed|partner\s*bed|big\s*bed/i, structure: 'double_bed' },
    { re: /\bwall\b|fortif|reinforced/i, structure: 'reinforced_wall' },
    { re: /barricade|fence|spike/i, structure: 'wood_barricade' },
    { re: /door|gate|hatch/i, structure: 'steel_door' },
    { re: /tower|watchtower|lookout/i, structure: 'watchtower' },
    { re: /planter|farm|garden|crop|grow/i, structure: 'planter' },
    { re: /rain|water\s*collector|barrel|cistern/i, structure: 'rain_collector' },
    { re: /\bbed\b|cot|bunk/i, structure: 'bed' },
    { re: /bench|workbench|workshop/i, structure: 'workbench' },
    { re: /stove|campfire|firepit/i, structure: 'campfire' },
    { re: /stockpile|storage|crate/i, structure: 'stockpile' },
  ]
  for (const p of patterns) {
    if (p.re.test(text)) return p.structure
  }
  return null
}

export function findPoiInText(
  text: string,
  pois: Array<{ poi: MapPoi; dist: number }>,
): { poi: MapPoi; dist: number } | null {
  const lower = text.toLowerCase()
  const numMatch = lower.match(/#?(\d+)/)
  if (numMatch) {
    const idx = parseInt(numMatch[1], 10)
    if (idx >= 1 && idx <= pois.length) return pois[idx - 1]
  }

  const catAliases: Array<{ re: RegExp; cat: MapPoi['category'] }> = [
    { re: /med|pharm|hosp|clinic|doctor|antibiotic/i, cat: 'MEDICAL' },
    { re: /food|grocer|market|mart|bakery|supermarket|ration/i, cat: 'FOOD' },
    { re: /hard|tool|scrap|lumber|auto|repair|warehouse|industr/i, cat: 'HARDWARE' },
    { re: /arm|gun|ammo|police|sheriff|fire\s*station|military/i, cat: 'ARMORY' },
    { re: /fuel|gas|diesel|maverik|chevron|shell|station/i, cat: 'FUEL' },
    { re: /house|home|apt|apartment|resid/i, cat: 'RESIDENTIAL' },
    { re: /shop|store|comm|mall/i, cat: 'COMMERCIAL' },
  ]

  // Direct name substring match first
  for (const item of pois) {
    const nameTokens = item.poi.name.toLowerCase().split(/\s+/).filter((t) => t.length >= 4)
    if (nameTokens.some((tok) => lower.includes(tok))) {
      return item
    }
  }

  for (const alias of catAliases) {
    if (alias.re.test(lower)) {
      const hit = pois.find((x) => x.poi.category === alias.cat)
      if (hit) return hit
    }
  }
  return null
}

export type RpgIntent =
  | 'help'
  | 'inventory'
  | 'equip'
  | 'search_item'
  | 'wave_mode'
  | 'look'
  | 'area_sweep'
  | 'scout'
  | 'raid'
  | 'date'
  | 'flirt'
  | 'embrace'
  | 'talk'
  | 'comfort'
  | 'gift'
  | 'train'
  | 'argue'
  | 'inspect_pawn'
  | 'relationships'
  | 'build'
  | 'craft'
  | 'cook'
  | 'heal'
  | 'rest'
  | 'story'
  | 'horde'
  | 'campfire_fun'
  | 'unknown'

export function classifyRpgIntent(text: string): RpgIntent {
  const lower = text.trim().toLowerCase()

  if (/^(help|\?|commands?)\b/.test(lower)) return 'help'
  if (
    /\b(last\s*stand|2d\s*wave|wave\s*mode|defend\s+barricade|start\s+wave|loot\s*wave|hold\s+the\s+barricade)\b/.test(
      lower,
    )
  ) {
    return 'wave_mode'
  }
  if (
    /^(bag|gear|footlocker|items?|keepsakes?|loot\s*bag|weapons?)\b/.test(lower) ||
    /\b(check|show|open|view|my)\s+(bag|gear|footlocker|items?|keepsakes?|inventory)\b/.test(lower)
  ) {
    return 'inventory'
  }
  if (/\b(equip|equips|wield|arm\s+with)\b/.test(lower)) return 'equip'

  // DIRECT ITEM SEARCH ("search for sledgehammer", "find fire axe", "hunt for katana", "look for generator")
  if (
    /\b(search\w*\s+for|find|hunt\w*\s+for|look\w*\s+for|track\s+down|scavenge\s+for)\b/.test(
      lower,
    ) &&
    !/\b(houses?|homes?|fields?|woods?|woodland|forest|timber|supplies|neighborhood|non[\s-]?poi)\b/.test(
      lower,
    )
  ) {
    return 'search_item'
  }

  // AOE Non-POI Houses, Fields, & Woodland Forage (checked BEFORE plain look/scout/raid!)
  if (
    /\b(forage|comb|aoe|woodland|woods|forest|grove|fields?|meadow|non[\s-]?poi|don'?t\s+poi|unmarked|small\s+houses?|neighborhood|suburb|backyard)\b/.test(
      lower,
    ) ||
    (/\b(scout|scouts|search|look\s+in|sweep|check|loot|scavenge)\b/.test(lower) &&
      /\b(houses?|homes?|fields?|woods?|woodland|forest|timber|supplies|neighborhood)\b/.test(lower))
  ) {
    return 'area_sweep'
  }
  if (/^(look(\s+around)?|l|status|inv|inventory|surroundings|where am i|check camp)\b/.test(lower)) {
    return 'look'
  }
  // DATE intent checked BEFORE flirt & talk (catches "Asher askes Elane on date", "ask Elena on a date", "date with Elena")
  if (
    /\b(on\s+a?\s*date|date\s+night|date\s+with|ask\w*\s+\S+\s+(out|on\s+a?\s*date)|take\w*\s+\S+\s+on\s+a?\s*date|go\s+on\s+a?\s*date)\b/.test(
      lower,
    )
  ) {
    return 'date'
  }
  if (/\b(flirt|hit on|charm|compliment|wink|sweet talk|romance|ask out|kiss|seduce)\b/.test(lower)) {
    return 'flirt'
  }
  if (/\b(embrace|cuddle|hold hand|hug|sleep together|share bed|spend the night|spend night|stay the night|lovin|intima)\b/.test(lower)) {
    return 'embrace'
  }
  if (/\b(comfort|cheer up|console|apologize|sorry|make peace|reassure|encourage)\b/.test(lower)) {
    return 'comfort'
  }
  if (
    /\b(give|gives|gift|gifts|hand|offer|present|bring)\b/.test(lower) &&
    /\b(food|water|ration|med|bandage|coffee|espresso|tea|ammo|snack|drink|locket|brass|camera|polaroid|guitar|flask|bourbon|candle|cedar|sketchbook|music|box|watch|toolkit|socket|surgical|binoculars|lockpick|revolver|sidearm|shotgun|rifle|carbine|halligan|keepsake|gift|present|item|gun|tool)\b/.test(
      lower,
    )
  ) {
    return 'gift'
  }
  if (/\b(scout|scouts|scan|pois?|nearby|search area|look outside|binoculars|recon)\b/.test(lower)) {
    return 'scout'
  }
  if (/\b(spar|train|drill|practice|shoot with|exercise|workout)\b/.test(lower)) {
    return 'train'
  }
  if (/\b(argue|yell|insult|confront|scold|berate|fight with)\b/.test(lower)) {
    return 'argue'
  }
  if (/\b(relations?|bonds?|who likes|couples?|partners?|friends?|rivals?|memories)\b/.test(lower)) {
    return 'relationships'
  }
  if (/\b(who is|inspect|check on|how is|about)\b/.test(lower)) {
    return 'inspect_pawn'
  }
  if (/\b(talk|chat|speak|ask|greet|say hi|hello|hey|hang out)\b/.test(lower)) {
    return 'talk'
  }
  if (/\b(raid|loot|scavenge|expedition|send .* to|dispatch|sweep)\b/.test(lower)) {
    return 'raid'
  }
  if (/\b(build|construct|place|fortify|erect|put up|install)\b/.test(lower)) {
    return 'build'
  }
  if (/\b(craft|make ammo|make bullets|reload|make bandage|forge)\b/.test(lower)) {
    return 'craft'
  }
  if (/\b(cook|meal|dinner|breakfast|lunch|stew|eat|feed)\b/.test(lower)) {
    return 'cook'
  }
  if (/\b(heal|patch|bandage|treat|medicate|doctor)\b/.test(lower)) {
    return 'heal'
  }
  if (/\b(rest|sleep|nap|wait|pass time|turn in)\b/.test(lower)) {
    return 'rest'
  }
  if (/\b(story|event|narrative|radio signal|drama)\b/.test(lower)) {
    return 'story'
  }
  if (/\b(horde|siren|alarm|defend|defense|walls?|zombies?|breach)\b/.test(lower)) {
    return 'horde'
  }
  if (/\b(joke|sing|music|guitar|laugh|storytime|toast|drink|fire|relax|pray|journal)\b/.test(lower)) {
    return 'campfire_fun'
  }
  return 'unknown'
}
