import type { Pawn } from '../../types/game'

export interface HeroPresetMeta {
  id: string
  name: string
  callsign: string
  title: string
  summary: string
  backstoryTags: string[]
  traits: Pawn['traits']
  skills: Pawn['skills']
  weapon: Pawn['weapon']
}

export const ASHER_PRESET: HeroPresetMeta = {
  id: 'asher',
  name: 'Asher Vance',
  callsign: 'Asher',
  title: 'Nomad Vanguard',
  summary:
    'Former search-and-rescue recon veteran who crossed three dead states on foot. Sharp-eyed, hardened against loss, and fiercely protective of his people.',
  backstoryTags: ['veteran', 'nomad', 'protective'],
  traits: ['hardened', 'sharp_eyed', 'protector'],
  skills: {
    scavenge: 8,
    combat: 9,
    build: 7,
    medical: 5,
    farm: 4,
  },
  weapon: 'rifle',
}

export const HERO_PRESETS: HeroPresetMeta[] = [ASHER_PRESET]

export function createAsherPawn(day = 1): Pawn {
  return {
    id: 'hero-asher',
    name: ASHER_PRESET.name,
    callsign: ASHER_PRESET.callsign,
    hp: 130,
    maxHp: 130,
    hunger: 12,
    fatigue: 10,
    morale: 86,
    skills: { ...ASHER_PRESET.skills },
    traits: [...ASHER_PRESET.traits],
    weapon: ASHER_PRESET.weapon,
    jobs: {
      scavenge: true,
      farm: false,
      cook: false,
      build: true,
      guard: true,
      craft: true,
      heal: true,
    },
    status: 'guarding',
    currentTaskLabel: 'Scanning perimeter',
    x: 6.5,
    y: 17.5,
    targetX: 6.5,
    targetY: 17.5,
    workProgress: 0,
    attackCooldown: 0,
    color: '#e5a93c',
    age: 34,
    isHero: true,
    isPlayerMc: true,
    heroId: 'asher',
    backstoryTags: [...ASHER_PRESET.backstoryTags],
    desiredItemIds: ['recon_binoculars', 'bourbon_flask', 'patrol_carbine'],
    familyGrowthAllowed: false,
    relationships: {},
    memories: [
      {
        id: 'mem-asher-origin',
        day,
        label: 'Swore to keep this shelter standing',
        moodDelta: 6,
        remainingHours: 72,
        maxHours: 72,
        tag: 'hope',
      },
    ],
  }
}
