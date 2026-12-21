import { Home, Map, Radio, Terminal, Users } from 'lucide-react'
import { useGameStore } from '../store/useGameStore'
import type { ActiveTab } from '../types/game'

export function BottomNav() {
  const activeTab = useGameStore((s) => s.activeTab)
  const setActiveTab = useGameStore((s) => s.setActiveTab)
  const activeRaid = useGameStore((s) => s.activeRaid)
  const horde = useGameStore((s) => s.horde)
  const pawns = useGameStore((s) => s.pawns)

  const items: Array<{
    id: ActiveTab
    label: string
    icon: typeof Map
    badge?: string
    badgeTone?: 'amber' | 'crimson' | 'olive'
  }> = [
    {
      id: 'map',
      label: 'Map',
      icon: Map,
      badge: activeRaid ? 'OP' : undefined,
      badgeTone: 'amber',
    },
    {
      id: 'compound',
      label: 'Compound',
      icon: Home,
      badge: horde.active ? '!' : horde.incoming ? 'ETA' : undefined,
      badgeTone: 'crimson',
    },
    {
      id: 'rpg',
      label: 'RPG',
      icon: Terminal,
    },
    {
      id: 'survivors',
      label: 'Crew',
      icon: Users,
      badge: String(pawns.length),
      badgeTone: 'olive',
    },
    {
      id: 'ops',
      label: 'Ops',
      icon: Radio,
    },
  ]

  return (
    <nav
      aria-label="Primary navigation"
      className="pb-safe cnc-nav relative z-30 shrink-0 px-1.5 pt-1.5"
    >
      <div className="mx-auto grid max-w-xl grid-cols-5 gap-1">
        {items.map((item) => {
          const Icon = item.icon
          const active = activeTab === item.id
          return (
            <button
              key={item.id}
              id={`nav-${item.id}`}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`relative flex min-h-12 flex-col items-center justify-center rounded-lg transition active:scale-[0.97] ${
                active
                  ? 'bg-[#1d252e] text-[#f0ba59]'
                  : 'text-[#8493a1] hover:bg-[#151b22] hover:text-[#cfd8e0]'
              }`}
            >
              <Icon className="h-4.5 w-4.5" />
              <span className="mt-0.5 text-[10px] font-semibold tracking-wide">
                {item.label}
              </span>
              {item.badge && (
                <span
                  className={`font-tactical absolute top-1 right-1.5 rounded px-1 py-0.2 text-[9px] font-bold ${
                    item.badgeTone === 'crimson'
                      ? 'animate-pulse bg-[#c23636] text-white'
                      : item.badgeTone === 'amber'
                        ? 'bg-[#d49a3a] text-[#111519]'
                        : 'bg-[#2a3826] text-[#a7d176]'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
