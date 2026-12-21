import {
  Crosshair,
  Flame,
  Moon,
  Pause,
  Play,
  Sun,
  Sunrise,
  Sunset,
} from 'lucide-react'
import { RESOURCE_META } from '../data/constants'
import { formatGameTime, getDayPhase } from '../lib/simulation'
import { useGameStore } from '../store/useGameStore'
import type { ResourceKey, SimSpeed } from '../types/game'

const HUD_RESOURCES: ResourceKey[] = [
  'food',
  'water',
  'meds',
  'bandages',
  'ammo',
  'scrap',
  'wood',
  'nails',
  'fuel',
]

export function TopHud() {
  const day = useGameStore((s) => s.day)
  const minuteOfDay = useGameStore((s) => s.minuteOfDay)
  const simSpeed = useGameStore((s) => s.simSpeed)
  const resources = useGameStore((s) => s.resources)
  const horde = useGameStore((s) => s.horde)
  const setSimSpeed = useGameStore((s) => s.setSimSpeed)
  const setWaveModalOpen = useGameStore((s) => s.setWaveModalOpen)

  const phase = getDayPhase(minuteOfDay)
  const PhaseIcon =
    phase === 'DAWN'
      ? Sunrise
      : phase === 'DAY'
        ? Sun
        : phase === 'DUSK'
          ? Sunset
          : Moon

  const speeds: Array<{ val: SimSpeed; label: string }> = [
    { val: 0, label: '||' },
    { val: 1, label: '1x' },
    { val: 2, label: '2x' },
    { val: 3, label: '3x' },
  ]

  return (
    <header className="pt-safe cnc-header relative z-30 shrink-0 px-2.5 pb-1.5">
      {/* Row 1: Brand/Clock, Threat Gauge, 2D Last Stand Wave Launch, Sim Speed */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="hidden items-center gap-1.5 sm:flex">
            <span className="cnc-led h-2 w-2 rounded-full bg-[#779c4c] text-[#779c4c]" />
            <h1 className="font-tactical text-xs font-extrabold tracking-widest text-[#e5b34f]">
              DEAD SECTOR
            </h1>
          </div>
          <div className="surface-inset flex items-center gap-1.5 rounded-md px-2 py-1">
            <PhaseIcon
              className={`h-3.5 w-3.5 ${
                phase === 'NIGHT'
                  ? 'text-[#7ba2d1]'
                  : phase === 'DAY'
                    ? 'text-[#e5b34f]'
                    : 'text-[#d97b48]'
              }`}
            />
            <span className="font-tactical text-[11px] font-bold text-[#e6edf3]">
              D{day} · {formatGameTime(minuteOfDay)}
            </span>
          </div>

          {/* Threat Bar */}
          <div className="surface-inset flex items-center gap-1.5 rounded-md px-2 py-1">
            <Flame
              className={`h-3.5 w-3.5 ${
                horde.active || horde.incoming || horde.threat >= 75
                  ? 'animate-pulse text-[#e04242]'
                  : 'text-[#c97a3a]'
              }`}
            />
            <div className="hidden w-12 sm:block sm:w-14">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1e262e]">
                <div
                  className="h-full transition-all"
                  style={{
                    width: `${Math.min(100, Math.round(horde.threat))}%`,
                    backgroundColor:
                      horde.active || horde.incoming || horde.threat >= 75
                        ? '#d93838'
                        : horde.threat >= 45
                          ? '#d49a3a'
                          : '#6f8c4a',
                  }}
                />
              </div>
            </div>
            <span className="font-tactical text-[10px] font-bold text-[#c7d1db]">
              {horde.active
                ? 'BREACH'
                : horde.incoming
                  ? `ETA ${Math.ceil(horde.etaMinutes)}m`
                  : `${Math.round(horde.threat)}%`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* 2D Last Stand Wave Defense & Looting Launch Button */}
          <button
            id="open-last-stand-btn"
            type="button"
            onClick={() =>
              setWaveModalOpen(true, horde.active || horde.incoming ? 'horde' : 'loot_run')
            }
            className={`font-tactical flex h-7 items-center gap-1 rounded-md border px-2 text-[10px] font-extrabold tracking-wide transition active:scale-95 ${
              horde.active || horde.incoming
                ? 'animate-pulse border-[#e04242] bg-[#3b1212] text-[#ffb0b0]'
                : 'border-[#d49a3a]/70 bg-[#292011] text-[#f5cb75] hover:bg-[#382b16]'
            }`}
          >
            <Crosshair className="h-3 w-3" />
            <span>{horde.active || horde.incoming ? 'DEFEND!' : '2D WAVE'}</span>
          </button>

          {/* Speed Controls */}
          <div className="flex items-center gap-0.5 rounded-md border border-[#242f3a] bg-[#0b0e12] p-0.5">
            {speeds.map((sp) => {
              const active = simSpeed === sp.val
              return (
                <button
                  key={sp.val}
                  type="button"
                  aria-label={sp.val === 0 ? 'Pause simulation' : `Set speed ${sp.label}`}
                  onClick={() => setSimSpeed(sp.val)}
                  className={`font-tactical flex h-7 min-w-6.5 items-center justify-center rounded px-1.5 text-[11px] font-bold transition ${
                    active
                      ? sp.val === 0
                        ? 'bg-[#c23636] text-white'
                        : 'bg-[#d49a3a] text-[#101419]'
                      : 'text-[#8c9aa6] hover:text-white'
                  }`}
                >
                  {sp.val === 0 ? (
                    <Pause className="h-3 w-3" />
                  ) : sp.val === 1 && !active ? (
                    <Play className="h-3 w-3" />
                  ) : (
                    sp.label
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Row 2: Compact Resource Stockpile Ribbon */}
      <div className="mt-1.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {HUD_RESOURCES.map((key) => (
          <div
            key={key}
            className="flex shrink-0 items-center gap-1 rounded border border-[#202932] bg-[#13181f] px-2 py-0.5"
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: RESOURCE_META[key].color }}
            />
            <span className="font-tactical text-[10px] text-[#83919e]">
              {RESOURCE_META[key].short}
            </span>
            <span className="font-tactical text-[11px] font-bold text-[#e6edf3]">
              {Math.floor(resources[key])}
            </span>
          </div>
        ))}
      </div>
    </header>
  )
}
