import { Heart, Send, Sparkles, Terminal, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  executeRpgCommand,
  getMcPawn,
  resolveRpgSceneChoice,
  type ActiveRpgScene,
  type RpgMessage,
  type RpgQuickSuggestion,
} from '../lib/rpgCommandEngine'
import { useGameStore } from '../store/useGameStore'

const INITIAL_FEED: RpgMessage[] = [
  {
    id: 'rpg-intro-1',
    tone: 'system',
    text: 'DEAD SECTOR // SMART TEXT-RPG TERMINAL — PLAYING AS MC: ASHER VANCE',
  },
  {
    id: 'rpg-intro-2',
    tone: 'narrative',
    text: 'The hand-crank radio hums beside the camp stove. You act as Asher (MC)—type natural actions to date, flirt, gift treasured keepsakes, equip firearms, sweep non-POI houses/woods, or build defenses. Social scenes open interactive A / B / C choices!',
  },
  {
    id: 'rpg-intro-3',
    tone: 'system',
    text: 'Try: "Asher asks Elena on a date", "give Elena brass locket", "bag", "Asher scouts non poi houses for supplies", "talk to Nadia", or "help".',
  },
]

export function TextRpgPanel() {
  const activeRaid = useGameStore((s) => s.activeRaid)
  const pawns = useGameStore((s) => s.pawns)
  const inventory = useGameStore((s) => s.inventory)
  const [messages, setMessages] = useState<RpgMessage[]>(INITIAL_FEED)
  const [input, setInput] = useState('')
  const [history, setHistory] = useState<string[]>([])
  const [historyIdx, setHistoryIdx] = useState(-1)
  const [lastPawnId, setLastPawnId] = useState<string | null>(null)
  const [dynamicChips, setDynamicChips] = useState<RpgQuickSuggestion[]>([])
  const [activeScene, setActiveScene] = useState<ActiveRpgScene | null>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, activeScene])

  const applyResult = (result: ReturnType<typeof executeRpgCommand>) => {
    setMessages((prev) => [...prev, ...result.messages].slice(-120))
    if (result.focusPawnId !== undefined) {
      setLastPawnId(result.focusPawnId)
    }
    if (result.activeScene !== undefined) {
      setActiveScene(result.activeScene)
    }
    setDynamicChips(result.suggestions || [])
  }

  const runCommand = (cmd: string) => {
    const trimmed = cmd.trim()
    if (!trimmed) return
    const result = executeRpgCommand(trimmed, { lastPawnId, activeScene })
    applyResult(result)
    setHistory((prev) => [trimmed, ...prev.filter((x) => x !== trimmed)].slice(0, 25))
    setHistoryIdx(-1)
    setInput('')
  }

  const handleSceneChoice = (key: 'A' | 'B' | 'C') => {
    if (!activeScene) return
    const result = resolveRpgSceneChoice(key, activeScene, true)
    applyResult(result)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    runCommand(input)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp' && history.length > 0) {
      e.preventDefault()
      const nextIdx = Math.min(history.length - 1, historyIdx + 1)
      setHistoryIdx(nextIdx)
      setInput(history[nextIdx])
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      const nextIdx = historyIdx - 1
      if (nextIdx < 0) {
        setHistoryIdx(-1)
        setInput('')
      } else {
        setHistoryIdx(nextIdx)
        setInput(history[nextIdx])
      }
    }
  }

  const mcPawn = getMcPawn(pawns)
  const focusedPawn = lastPawnId ? pawns.find((p) => p.id === lastPawnId) : null
  const firstNpc =
    pawns.find((p) => !p.isPlayerMc && !p.isDependent && p.status !== 'on_raid') ||
    pawns.find((p) => !p.isDependent)
  const firstNpcCallsign = firstNpc?.callsign ?? 'Elena'
  const hasLocket = inventory.some((i) => i.specId === 'brass_locket')

  const raidInContact =
    activeRaid?.phase === 'encounter' &&
    activeRaid.encounter &&
    !activeRaid.encounter.finished

  const baseActions: RpgQuickSuggestion[] = [
    {
      label: `Date: ${firstNpcCallsign}`,
      cmd: `${mcPawn?.callsign.toLowerCase() ?? 'asher'} asks ${firstNpcCallsign.toLowerCase()} on a date`,
      accent: 'amber',
    },
    { label: 'Hunt: Sledge', cmd: 'search for sledgehammer', accent: 'amber' },
    { label: '2D Wave', cmd: 'last stand', accent: 'crimson' },
    { label: `Gear Bag (${inventory.length})`, cmd: 'bag', accent: 'amber' },
    ...(hasLocket
      ? [
          {
            label: `Gift Locket → ${firstNpcCallsign}`,
            cmd: `give ${firstNpcCallsign.toLowerCase()} brass locket`,
            accent: 'olive' as const,
          },
        ]
      : []),
    {
      label: 'Sweep Houses',
      cmd: `${mcPawn?.callsign.toLowerCase() ?? 'asher'} scouts non poi houses for supplies`,
      accent: 'olive',
    },
    { label: 'Forage Woods', cmd: 'forage woodland for timber', accent: 'olive' },
    { label: 'Forage Fields', cmd: 'forage fields for food', accent: 'olive' },
    { label: 'Scout POIs', cmd: 'scout', accent: 'blue' },
    { label: 'Relationships', cmd: 'relationships', accent: 'blue' },
    { label: `Talk: ${firstNpcCallsign}`, cmd: `talk ${firstNpcCallsign.toLowerCase()}`, accent: 'blue' },
    { label: 'Look', cmd: 'look', accent: 'slate' },
    { label: 'Help', cmd: 'help', accent: 'slate' },
  ]

  const quickActions: RpgQuickSuggestion[] =
    raidInContact && activeRaid.encounter
      ? activeRaid.encounter.choices.map((c, idx) => ({
          label: `[${idx + 1}] ${c.label}`,
          cmd: String(idx + 1),
          accent: c.kind === 'retreat' ? 'crimson' : 'amber',
        }))
      : dynamicChips.length > 0
        ? [
            ...dynamicChips,
            ...baseActions.filter((b) => !dynamicChips.some((d) => d.cmd === b.cmd)).slice(0, 5),
          ]
        : baseActions

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#0a0d10]">
      {/* Terminal Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#222c36] bg-[#10151b] px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Terminal className="h-4 w-4 shrink-0 text-[#d49a3a]" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="font-tactical truncate text-xs font-bold tracking-wider text-[#eef3f7]">
                TEXT-RPG TERMINAL
              </h2>
              {mcPawn && (
                <span className="font-tactical inline-flex items-center rounded border border-[#6f8c4a]/60 bg-[#1c2b17] px-1.5 py-0.5 text-[9px] font-bold text-[#c2ee8e]">
                  MC: {mcPawn.callsign}
                </span>
              )}
              {focusedPawn && focusedPawn.id !== mcPawn?.id && (
                <span className="font-tactical hidden items-center gap-1 rounded bg-[#1c2630] px-1.5 py-0.5 text-[10px] text-[#a7d7f5] sm:inline-flex">
                  <Sparkles className="h-2.5 w-2.5 text-[#d49a3a]" />
                  With: {focusedPawn.callsign}
                </span>
              )}
            </div>
            <p className="truncate text-[10px] text-[#8493a1]">
              {raidInContact
                ? `LIVE RAID CONTACT AT ${activeRaid.poiName} — Choose action below`
                : activeScene
                  ? `INTERACTIVE CHOICE ACTIVE — Tap A / B / C or type the letter`
                  : 'Play as Asher (MC) · Dates, A/B/C choices, treasured gifts, AOE sweeps & raids'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setMessages(INITIAL_FEED)
            setDynamicChips([])
            setLastPawnId(null)
            setActiveScene(null)
          }}
          className="font-tactical shrink-0 rounded border border-[#28333e] bg-[#141a21] px-2 py-1 text-[10px] text-[#8c9aa6] hover:text-white"
        >
          Clear
        </button>
      </div>

      {/* Scrollable RPG Narrative Feed */}
      <div
        id="text-rpg-feed"
        className="font-tactical flex-1 space-y-2 overflow-y-auto p-3.5 text-xs leading-relaxed"
      >
        {messages.map((msg) => {
          const style =
            msg.tone === 'command'
              ? 'text-[#f3c66c] font-bold pt-1'
              : msg.tone === 'dialogue'
                ? 'border-l-2 border-[#6ba8cf] bg-[#101a22] px-2.5 py-1.5 text-[#c7e6fa] italic'
                : msg.tone === 'success'
                  ? 'border-l-2 border-[#7da852] bg-[#121c12] px-2.5 py-1.5 text-[#b9e68c]'
                  : msg.tone === 'warning'
                    ? 'border-l-2 border-[#c23636] bg-[#211111] px-2.5 py-1.5 text-[#f7a1a1]'
                    : msg.tone === 'system'
                      ? 'text-[#8ea0b0] whitespace-pre-wrap'
                      : 'text-[#dfe5ea] whitespace-pre-wrap'
          return (
            <div key={msg.id} className={`rounded-r ${style}`}>
              {msg.timeLabel && msg.tone === 'command' && (
                <span className="mr-2 text-[10px] font-normal text-[#6d7c8a]">
                  [{msg.timeLabel}]
                </span>
              )}
              <span>{msg.text}</span>
            </div>
          )
        })}
        <div ref={bottomRef} />
      </div>

      {/* Interactive Branching A / B / C Choice Panel */}
      {activeScene && (
        <div
          id="rpg-scene-choices"
          className="shrink-0 border-t border-[#d49a3a]/45 bg-[#12161d] px-3 py-2.5 shadow-lg"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#f3c66c]">
                <Heart className="h-3.5 w-3.5 text-[#e6985e]" />
                {activeScene.title}
              </div>
              <p className="text-[11px] text-[#9aa8b5]">{activeScene.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => setActiveScene(null)}
              aria-label="Skip choice"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#2b3744] bg-[#171e26] text-[#8c9aa6] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-2 space-y-1.5">
            {activeScene.choices.map((ch) => (
              <button
                key={ch.key}
                id={`rpg-choice-${ch.key}`}
                type="button"
                onClick={() => handleSceneChoice(ch.key)}
                className="flex w-full items-start gap-2.5 rounded-lg border border-[#3a4857] bg-[#182029] px-3 py-2 text-left transition hover:border-[#d49a3a] hover:bg-[#232018] active:scale-[0.99]"
              >
                <span className="font-tactical mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#d49a3a] text-xs font-extrabold text-[#101419]">
                  {ch.key}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[#eef3f7]">{ch.label}</div>
                  <div className="font-tactical text-[10px] text-[#98a8b8]">{ch.preview}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Context-Aware Quick-Action RPG Chips & Command Input */}
      <div className="shrink-0 border-t border-[#1e2730] bg-[#0e1318] px-2.5 py-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {quickActions.map((act) => {
            const cls =
              act.accent === 'crimson'
                ? 'border-[#b83232]/60 bg-[#241212] text-[#f59c9c] hover:bg-[#331818]'
                : act.accent === 'amber'
                  ? 'border-[#d49a3a]/60 bg-[#241d11] text-[#f3c66c] hover:bg-[#332817]'
                  : act.accent === 'olive'
                    ? 'border-[#6f8c4a]/60 bg-[#172215] text-[#b4e07e] hover:bg-[#20301d]'
                    : act.accent === 'blue'
                      ? 'border-[#5a829c]/60 bg-[#13212c] text-[#a7d7f5] hover:bg-[#1b2f3f]'
                      : 'border-[#2c3844] bg-[#151c24] text-[#cfd8e0] hover:bg-[#1e2833]'
            return (
              <button
                key={`${act.label}-${act.cmd}`}
                type="button"
                onClick={() => runCommand(act.cmd)}
                className={`font-tactical min-h-8 shrink-0 rounded-md border px-2.5 py-1 text-[11px] font-bold transition active:scale-95 ${cls}`}
              >
                {act.label}
              </button>
            )
          })}
        </div>

        {/* Command Input Bar */}
        <form onSubmit={handleSubmit} className="mt-2 flex gap-2">
          <div className="surface-inset flex min-h-10 flex-1 items-center rounded-lg px-2.5 focus-within:border-[#d49a3a]">
            <span className="font-tactical mr-2 text-xs font-bold text-[#d49a3a]">&gt;</span>
            <input
              id="text-rpg-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                activeScene
                  ? 'Type A, B, or C (or tap a choice above)...'
                  : 'Try "Asher asks Elena on a date", "give Elena brass locket", "bag"...'
              }
              className="font-tactical w-full bg-transparent text-xs text-[#eef3f7] placeholder:text-[#5c6a77] focus:outline-none"
            />
          </div>
          <button
            id="text-rpg-send-btn"
            type="submit"
            className="flex min-h-10 items-center gap-1.5 rounded-lg bg-[#d49a3a] px-3.5 text-xs font-bold text-[#101419] transition hover:bg-[#e5ab4b] active:scale-95"
          >
            <Send className="h-3.5 w-3.5" />
            Run
          </button>
        </form>
      </div>
    </div>
  )
}
