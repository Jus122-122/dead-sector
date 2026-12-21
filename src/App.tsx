import { useEffect } from 'react'
import { BottomNav } from './components/BottomNav'
import { CompoundView } from './components/CompoundView'
import { LastStandWaveModal } from './components/LastStandWaveModal'
import { NarrativeEventModal } from './components/NarrativeEventModal'
import { NewGameModal } from './components/NewGameModal'
import { OpsPanel } from './components/OpsPanel'
import { OverworldMap } from './components/OverworldMap'
import { PoiBriefingSheet } from './components/PoiBriefingSheet'
import { SectorImporterModal } from './components/SectorImporterModal'
import { SurvivorsPanel } from './components/SurvivorsPanel'
import { TacticalRaidModal } from './components/TacticalRaidModal'
import { TextRpgPanel } from './components/TextRpgPanel'
import { TopHud } from './components/TopHud'
import { useGameStore } from './store/useGameStore'

export function App() {
  const hydrated = useGameStore((s) => s.hydrated)
  const activeTab = useGameStore((s) => s.activeTab)
  const importerOpen = useGameStore((s) => s.importerOpen)
  const newGameModalOpen = useGameStore((s) => s.newGameModalOpen)
  const raidModalOpen = useGameStore((s) => s.raidModalOpen)
  const waveModalOpen = useGameStore((s) => s.waveModalOpen)
  const hasActiveStoryEvent = useGameStore((s) => Boolean(s.storyteller.activeEvent))
  const hydrateFromDb = useGameStore((s) => s.hydrateFromDb)
  const tick = useGameStore((s) => s.tick)
  const persistNow = useGameStore((s) => s.persistNow)

  // Hydrate offline IndexedDB state on boot
  useEffect(() => {
    void hydrateFromDb()
  }, [hydrateFromDb])

  // Real-time simulation loop (20Hz fixed tick)
  useEffect(() => {
    let last = performance.now()
    const id = window.setInterval(() => {
      const now = performance.now()
      const dt = Math.min(0.25, (now - last) / 1000)
      last = now
      tick(dt)
    }, 50)
    return () => window.clearInterval(id)
  }, [tick])

  // Periodic IndexedDB checkpoint every 25s
  useEffect(() => {
    const id = window.setInterval(() => {
      void persistNow()
    }, 25000)
    return () => window.clearInterval(id)
  }, [persistNow])

  // Escape key closes dismissible overlays cleanly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const s = useGameStore.getState()
      if (s.waveModalOpen) s.setWaveModalOpen(false)
      else if (s.importerOpen) s.setImporterOpen(false)
      else if (s.newGameModalOpen) s.setNewGameModalOpen(false)
      else if (s.raidModalOpen) s.setRaidModalOpen(false)
      else if (s.selectedPoiId || s.selectedBuildingId) s.selectPoi(null, null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  if (!hydrated) {
    return (
      <div className="flex h-dvh w-screen flex-col items-center justify-center bg-[#0d1013] text-[#dfe5ea]">
        <div className="font-tactical text-sm font-bold tracking-widest text-[#d49a3a]">
          DEAD SECTOR
        </div>
        <div className="mt-2 text-xs text-[#8c9aa6]">
          Loading offline IndexedDB sector cache...
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-[#0d1013] text-[#dfe5ea]">
      <TopHud />

      <main className="relative min-h-0 flex-1 overflow-hidden">
        {activeTab === 'map' && (
          <>
            <OverworldMap />
            <PoiBriefingSheet />
          </>
        )}
        {activeTab === 'compound' && <CompoundView />}
        {activeTab === 'rpg' && <TextRpgPanel />}
        {activeTab === 'survivors' && <SurvivorsPanel />}
        {activeTab === 'ops' && <OpsPanel />}
      </main>

      <BottomNav />

      {/* Render strictly one active modal at a time so actions/events never override an open menu */}
      {waveModalOpen ? (
        <LastStandWaveModal />
      ) : importerOpen ? (
        <SectorImporterModal />
      ) : newGameModalOpen ? (
        <NewGameModal />
      ) : raidModalOpen ? (
        <TacticalRaidModal />
      ) : hasActiveStoryEvent ? (
        <NarrativeEventModal />
      ) : null}
    </div>
  )
}

export default App
