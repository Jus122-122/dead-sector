import {
  Backpack,
  BookOpen,
  Compass,
  Crosshair,
  Database,
  Download,
  ExternalLink,
  Gift,
  Globe,
  HeartPulse,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Upload,
  Wrench,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { CHILD_GROWTH_RATES, RESOURCE_META } from '../data/constants'
import { ALL_ITEM_SPECS, ITEM_CATALOG, searchCatalogItems } from '../data/items'
import { APP_ID, APP_VERSION, APP_VERSION_CODE } from '../data/version'
import {
  checkForAppUpdate,
  getSavedUpdateSource,
  saveUpdateSource,
  type UpdateCheckResult,
} from '../lib/updater'
import { useGameStore } from '../store/useGameStore'
import type { ChildGrowthRate, ResourceKey } from '../types/game'

export function OpsPanel() {
  const resources = useGameStore((s) => s.resources)
  const inventory = useGameStore((s) => s.inventory)
  const pawns = useGameStore((s) => s.pawns)
  const logs = useGameStore((s) => s.logs)
  const continuityLog = useGameStore((s) => s.storyteller.continuityLog)
  const settings = useGameStore((s) => s.settings)
  const stats = useGameStore((s) => s.stats)
  const sectors = useGameStore((s) => s.sectors)
  const lastSavedAt = useGameStore((s) => s.lastSavedAt)
  const horde = useGameStore((s) => s.horde)
  const persistNow = useGameStore((s) => s.persistNow)
  const exportBackupJson = useGameStore((s) => s.exportBackupJson)
  const importBackupJson = useGameStore((s) => s.importBackupJson)
  const setImporterOpen = useGameStore((s) => s.setImporterOpen)
  const setNewGameModalOpen = useGameStore((s) => s.setNewGameModalOpen)
  const setWaveModalOpen = useGameStore((s) => s.setWaveModalOpen)
  const triggerHordeNow = useGameStore((s) => s.triggerHordeNow)
  const triggerNarrativeEventNow = useGameStore((s) => s.triggerNarrativeEventNow)
  const equipInventoryItem = useGameStore((s) => s.equipInventoryItem)
  const giftInventoryItem = useGameStore((s) => s.giftInventoryItem)
  const searchForSpecificItem = useGameStore((s) => s.searchForSpecificItem)
  const updateSettings = useGameStore((s) => s.updateSettings)
  const setActiveTab = useGameStore((s) => s.setActiveTab)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [targetPawnByItem, setTargetPawnByItem] = useState<Record<string, string>>({})
  const [itemSearchQuery, setItemSearchQuery] = useState('')
  const [catalogExpanded, setCatalogExpanded] = useState(false)
  const [updateSource, setUpdateSource] = useState(getSavedUpdateSource)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null)

  const matchedCatalog = useMemo(() => searchCatalogItems(itemSearchQuery), [itemSearchQuery])
  const ownedSpecIds = useMemo(() => new Set(inventory.map((i) => i.specId)), [inventory])

  const defaultRecipient =
    pawns.find((p) => !p.isPlayerMc && !p.isDependent)?.id || pawns[0]?.id || ''

  const handleManualSave = async () => {
    await persistNow()
    setStatusMsg('Saved full colony state, continuity history & sectors to local IndexedDB.')
  }

  const handleExport = () => {
    const json = exportBackupJson()
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `dead-sector-backup-day${useGameStore.getState().day}.json`
    a.click()
    URL.revokeObjectURL(url)
    setStatusMsg('Exported offline JSON save backup.')
  }

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    const res = await importBackupJson(text)
    setStatusMsg(res.message)
    e.target.value = ''
  }

  const handleTriggerStory = () => {
    const ok = triggerNarrativeEventNow()
    if (!ok) {
      setStatusMsg('No eligible narrative events available right now.')
    }
  }

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true)
    const res = await checkForAppUpdate(updateSource)
    setUpdateResult(res)
    setCheckingUpdate(false)
  }

  return (
    <div className="h-full w-full overflow-y-auto bg-[#0d1013] p-3 sm:p-4">
      <div className="mx-auto max-w-4xl space-y-4">
        {/* Campaign Telemetry & Offline Storage */}
        <section className="surface-panel rounded-xl p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#eef3f7]">
                Operations & Offline Storage
              </h2>
              <p className="text-[11px] text-[#8c9aa6]">
                100% local PWA / Android APK — zero accounts, zero servers, zero telemetry.
              </p>
            </div>
            <div className="font-tactical flex items-center gap-1.5 rounded bg-[#152116] px-2.5 py-1 text-[10px] font-bold text-[#9fd174]">
              <Database className="h-3.5 w-3.5" />
              {lastSavedAt
                ? `SAVED ${new Date(lastSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : 'INDEXEDDB READY'}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StatBox label="Raids Completed" value={String(stats.raidsCompleted)} />
            <StatBox label="Infected Cleared" value={String(stats.zombiesEliminated)} />
            <StatBox label="Structures Built" value={String(stats.structuresBuilt)} />
            <StatBox label="Cached Sectors" value={String(sectors.length)} />
          </div>

          {/* Action Buttons */}
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
            <button
              type="button"
              onClick={handleManualSave}
              className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[#6f8c4a]/60 bg-[#1a2617] px-3 text-xs font-semibold text-[#b2de83] hover:bg-[#23331f]"
            >
              <Save className="h-3.5 w-3.5" /> Save Now
            </button>
            <button
              id="export-json-btn"
              type="button"
              onClick={handleExport}
              className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[#344352] bg-[#161e26] px-3 text-xs font-semibold text-[#d7e1ea] hover:bg-[#1f2a36]"
            >
              <Download className="h-3.5 w-3.5 text-[#d49a3a]" /> Export JSON
            </button>
            <button
              id="import-json-btn"
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[#344352] bg-[#161e26] px-3 text-xs font-semibold text-[#d7e1ea] hover:bg-[#1f2a36]"
            >
              <Upload className="h-3.5 w-3.5 text-[#5fa3c7]" /> Import JSON
            </button>
            <button
              type="button"
              onClick={() => setImporterOpen(true)}
              className="flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[#d49a3a]/60 bg-[#261f12] px-3 text-xs font-semibold text-[#f3c66c] hover:bg-[#332917]"
            >
              <Globe className="h-3.5 w-3.5" /> Import Map
            </button>
            <button
              type="button"
              onClick={() => setWaveModalOpen(true, 'loot_run')}
              className="col-span-2 flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[#c23636]/70 bg-[#2a1313] px-3 text-xs font-bold text-[#ffb0b0] hover:bg-[#3b1919] sm:col-span-1"
            >
              <Crosshair className="h-3.5 w-3.5" /> 2D Wave
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />

          {statusMsg && (
            <div
              id="ops-status-banner"
              className="font-tactical mt-2.5 rounded-lg border border-[#6f8c4a]/50 bg-[#152116] px-3 py-1.5 text-[11px] text-[#b4e07e]"
            >
              {statusMsg}
            </div>
          )}
        </section>

        {/* Android APK Update System (GitHub Releases / Custom Manifest) */}
        <section id="ops-apk-updater-section" className="surface-panel rounded-xl p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#9cd4f5]">
                <Smartphone className="h-3.5 w-3.5 text-[#5fa3c7]" /> Android APK & Self-Update System
              </h3>
              <p className="mt-0.5 text-[11px] text-[#8c9aa6]">
                On-demand check against GitHub Releases (or a custom <code className="text-[#9cd4f5]">latest.json</code>). Same signing key upgrades in-place without losing IndexedDB saves.
              </p>
            </div>
            <span className="font-tactical rounded border border-[#324557] bg-[#101922] px-2.5 py-1 text-[10px] font-bold text-[#a7d7f5]">
              v{APP_VERSION} · BUILD {APP_VERSION_CODE} · {APP_ID}
            </span>
          </div>

          <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
            <div className="surface-inset flex min-h-10 flex-1 items-center gap-2 rounded-lg px-3 focus-within:border-[#5fa3c7]">
              <Globe className="h-3.5 w-3.5 shrink-0 text-[#7c8e9e]" />
              <input
                id="ops-update-source-input"
                type="text"
                value={updateSource}
                onChange={(e) => {
                  setUpdateSource(e.target.value)
                  saveUpdateSource(e.target.value)
                }}
                placeholder='GitHub repo (e.g. "yourname/dead-sector") or https://.../latest.json'
                className="font-tactical w-full bg-transparent text-xs text-[#eef3f7] placeholder:text-[#5d6c7a] focus:outline-none"
              />
            </div>
            <button
              id="ops-check-updates-btn"
              type="button"
              disabled={checkingUpdate}
              onClick={handleCheckUpdates}
              className="font-tactical flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#5fa3c7]/70 bg-[#142533] px-3.5 text-xs font-bold text-[#a7dcfa] hover:bg-[#1b3347] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
              {checkingUpdate ? 'Checking...' : 'Check for Updates'}
            </button>
          </div>

          {updateResult && (
            <div
              id="ops-update-result"
              className={`mt-2.5 rounded-lg border p-3 text-xs ${
                updateResult.status === 'update_available'
                  ? 'border-[#d49a3a]/70 bg-[#241d11] text-[#f5d593]'
                  : updateResult.status === 'up_to_date'
                    ? 'border-[#6f8c4a]/60 bg-[#142114] text-[#b4e882]'
                    : 'border-[#3d4c5b] bg-[#12181f] text-[#b8c4cf]'
              }`}
            >
              <div className="font-bold">{updateResult.message}</div>
              {updateResult.changelog && (
                <p className="font-tactical mt-1.5 whitespace-pre-wrap text-[11px] text-[#dce4ec]">
                  {updateResult.changelog}
                </p>
              )}
              {updateResult.status === 'update_available' && updateResult.apkUrl && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <a
                    href={updateResult.apkUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-tactical inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#d49a3a] px-3.5 text-xs font-extrabold text-[#101419] hover:bg-[#e5ad4e]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download v{updateResult.latestVersion} APK
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <button
                    type="button"
                    onClick={handleExport}
                    className="font-tactical inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#445463] bg-[#161e26] px-3 text-xs font-bold text-[#d7e1ea]"
                  >
                    <Save className="h-3.5 w-3.5 text-[#a7d176]" />
                    Backup Save JSON First
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Direct Item Search & DayZ/Project Zomboid Targeted Scavenge Tracker */}
        <section id="ops-item-search-section" className="surface-panel rounded-xl p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#f0ba59]">
                <Search className="h-3.5 w-3.5" /> Direct Item Search & Loot Index ({ALL_ITEM_SPECS.length} DayZ / PZ Items)
              </h3>
              <p className="mt-0.5 text-[11px] text-[#8c9aa6]">
                Search any firearm, melee weapon, survival tool, medical kit, or keepsake (e.g. <code className="text-[#f0ba59]">sledgehammer</code>, <code className="text-[#f0ba59]">katana</code>, <code className="text-[#f0ba59]">mosin</code>, <code className="text-[#f0ba59]">generator</code>, <code className="text-[#f0ba59]">spiffo</code>) and launch a targeted hunt!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCatalogExpanded((v) => !v)}
              className="font-tactical rounded border border-[#2f3d4a] bg-[#161e26] px-2.5 py-1 text-[10px] font-bold text-[#c7d3de] hover:text-white"
            >
              {catalogExpanded ? 'Hide Full Index' : `Browse All ${ALL_ITEM_SPECS.length}`}
            </button>
          </div>

          <div className="surface-inset mt-2.5 flex min-h-10 items-center gap-2 rounded-lg px-3 focus-within:border-[#d49a3a]">
            <Search className="h-4 w-4 shrink-0 text-[#8c9aa6]" />
            <input
              id="ops-direct-item-search"
              type="text"
              value={itemSearchQuery}
              onChange={(e) => setItemSearchQuery(e.target.value)}
              placeholder='Search item directly: "sledgehammer", "fire axe", "mosin", "blood bag", "spiffo"...'
              className="font-tactical w-full bg-transparent text-xs text-[#eef3f7] placeholder:text-[#5d6c7a] focus:outline-none"
            />
            {itemSearchQuery && (
              <button
                type="button"
                onClick={() => setItemSearchQuery('')}
                className="font-tactical text-[10px] text-[#8c9aa6] hover:text-white"
              >
                Clear
              </button>
            )}
          </div>

          {(itemSearchQuery.trim().length > 0 || catalogExpanded) && (
            <div className="mt-2.5 grid max-h-72 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {matchedCatalog.map((spec) => {
                const owned = ownedSpecIds.has(spec.id)
                return (
                  <div
                    key={spec.id}
                    className="surface-inset flex items-center justify-between gap-2 rounded-lg p-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-[#eef3f7]">{spec.name}</span>
                        <span className="font-tactical rounded bg-[#1b242d] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#f0ba59]">
                          {spec.rarity}
                        </span>
                        {owned && (
                          <span className="font-tactical rounded bg-[#1d2e18] px-1.5 py-0.5 text-[9px] font-bold text-[#b4e882]">
                            IN BAG
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[10px] text-[#8ea0b0]">
                        {spec.spawnHint || spec.description}
                      </p>
                    </div>
                    <button
                      id={`hunt-item-${spec.id}`}
                      type="button"
                      onClick={() => {
                        const res = searchForSpecificItem(spec.id)
                        setStatusMsg(res.message)
                      }}
                      className="font-tactical shrink-0 rounded-md bg-[#d49a3a] px-2.5 py-1.5 text-[10px] font-extrabold text-[#101419] hover:bg-[#e5ad4e] active:scale-95"
                    >
                      HUNT
                    </button>
                  </div>
                )
              })}
              {matchedCatalog.length === 0 && (
                <p className="col-span-2 text-xs text-[#738391]">
                  No items matched &ldquo;{itemSearchQuery}&rdquo;. Try keywords like gun, axe, medical, generator, or keepsake.
                </p>
              )}
            </div>
          )}
        </section>

        {/* Gear, Firearms & Treasured Items Footlocker */}
        <section id="ops-footlocker-section" className="surface-panel rounded-xl p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#f0ba59]">
                <Backpack className="h-3.5 w-3.5" /> Gear, Firearms & Treasured Keepsakes ({inventory.length})
              </h3>
              <p className="mt-0.5 text-[11px] text-[#8c9aa6]">
                Recovered from raids, 2D Last Stand waves & targeted hunts. Equip weapons or gift items to boost bonds & skills.
              </p>
            </div>
          </div>

          {inventory.length > 0 ? (
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {inventory.map((item) => {
                const spec = ITEM_CATALOG[item.specId]
                if (!spec) return null
                const wishers = pawns.filter((p) => p.desiredItemIds?.includes(spec.id))
                const selectedTargetId =
                  targetPawnByItem[item.uid] ||
                  wishers[0]?.id ||
                  defaultRecipient
                const rarityStyle =
                  spec.rarity === 'treasured'
                    ? 'border-[#d49a3a]/60 bg-[#2c2110] text-[#f5cb75]'
                    : spec.rarity === 'rare'
                      ? 'border-[#5fa3c7]/60 bg-[#132533] text-[#95d2f2]'
                      : spec.rarity === 'uncommon'
                        ? 'border-[#6f8c4a]/60 bg-[#192616] text-[#b5e085]'
                        : 'border-[#33404d] bg-[#182028] text-[#aebbc7]'

                return (
                  <div
                    key={item.uid}
                    className="surface-inset flex flex-col justify-between gap-2 rounded-lg p-2.5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {spec.category === 'weapon' ? (
                            <Crosshair className="h-3.5 w-3.5 shrink-0 text-[#f0ba59]" />
                          ) : spec.category === 'medical' ? (
                            <HeartPulse className="h-3.5 w-3.5 shrink-0 text-[#ff8787]" />
                          ) : spec.category === 'tool' || spec.category === 'gear' ? (
                            <Wrench className="h-3.5 w-3.5 shrink-0 text-[#86c1e3]" />
                          ) : (
                            <Gift className="h-3.5 w-3.5 shrink-0 text-[#e6985e]" />
                          )}
                          <span className="text-xs font-bold text-[#eef3f7]">{spec.name}</span>
                        </div>
                        <span
                          className={`font-tactical shrink-0 rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${rarityStyle}`}
                        >
                          {spec.rarity}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-[#9aa8b5]">
                        {spec.description}
                      </p>
                      <div className="font-tactical mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] text-[#738391]">
                        <span>Found Day {item.foundDay}{item.foundLocation ? ` · ${item.foundLocation}` : ''}</span>
                        {wishers.length > 0 && (
                          <span className="font-bold text-[#f0ba59]">
                            ★ Desired by {wishers.map((w) => w.callsign).join(', ')}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 border-t border-[#222c36] pt-2">
                      <select
                        aria-label={`Target survivor for ${spec.name}`}
                        value={selectedTargetId}
                        onChange={(e) =>
                          setTargetPawnByItem((prev) => ({
                            ...prev,
                            [item.uid]: e.target.value,
                          }))
                        }
                        className="min-w-0 flex-1 rounded border border-[#2c3844] bg-[#0e1318] px-2 py-1 text-[11px] text-[#dde5ec]"
                      >
                        {pawns.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}{p.desiredItemIds?.includes(spec.id) ? ' ★' : ''}
                          </option>
                        ))}
                      </select>
                      {spec.weaponId && (
                        <button
                          type="button"
                          onClick={() => {
                            const res = equipInventoryItem(item.uid, selectedTargetId)
                            setStatusMsg(res.message)
                          }}
                          className="font-tactical rounded bg-[#d49a3a] px-2.5 py-1 text-[10px] font-bold text-[#111519] hover:bg-[#e5ad4e]"
                        >
                          EQUIP
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const res = giftInventoryItem(item.uid, selectedTargetId)
                          setStatusMsg(res.message)
                        }}
                        className="font-tactical rounded border border-[#6f8c4a]/70 bg-[#1c2b18] px-2.5 py-1 text-[10px] font-bold text-[#bce88c] hover:bg-[#263a20]"
                      >
                        GIFT
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="mt-2 text-xs text-[#6d7c8a]">
              Footlocker empty. Run POI raids, 2D Last Stand waves, or use Direct Item Search above to hunt for gear!
            </p>
          )}
        </section>

        {/* Storyteller & Dependent Growth Settings */}
        <section className="surface-panel rounded-xl p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#f0ba59]">
                <Sparkles className="h-3.5 w-3.5" /> Storyteller & Colony Growth
              </h3>
              <p className="mt-0.5 text-[11px] text-[#8c9aa6]">
                Configure how quickly dependent children mature and pull narrative beats anytime.
              </p>
            </div>
            <button
              id="trigger-story-event-btn"
              type="button"
              onClick={handleTriggerStory}
              className="flex min-h-9 items-center gap-1.5 rounded-lg border border-[#d49a3a]/60 bg-[#261f12] px-3 text-xs font-semibold text-[#f3c66c] hover:bg-[#332917]"
            >
              <BookOpen className="h-3.5 w-3.5" /> Trigger Story Event
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#242e38] bg-[#11161c] px-3 py-2">
            <div>
              <div className="text-xs font-semibold text-[#e6edf3]">
                Child & Family Growth Pace
              </div>
              <div className="text-[10px] text-[#8c9aa6]">
                {CHILD_GROWTH_RATES[settings.childGrowthRate].description}
              </div>
            </div>
            <div className="flex gap-1">
              {(Object.keys(CHILD_GROWTH_RATES) as ChildGrowthRate[]).map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => updateSettings({ childGrowthRate: rate })}
                  className={`font-tactical rounded px-2.5 py-1 text-[10px] font-bold ${
                    settings.childGrowthRate === rate
                      ? 'bg-[#6f8c4a] text-[#0d120a]'
                      : 'bg-[#1a222b] text-[#98a6b3]'
                  }`}
                >
                  {CHILD_GROWTH_RATES[rate].label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Compound Continuity Log (Story History) */}
        <section className="surface-panel rounded-xl p-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#9aa8b5]">
              <BookOpen className="h-3.5 w-3.5 text-[#d49a3a]" /> Compound Continuity Log ({continuityLog.length})
            </h3>
          </div>
          {continuityLog.length > 0 ? (
            <div className="mt-2.5 max-h-60 space-y-2 overflow-y-auto pr-1">
              {continuityLog.map((entry) => (
                <div
                  key={entry.id}
                  className="surface-inset rounded-lg px-3 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-bold text-[#eef3f7]">{entry.title}</span>
                    <span className="font-tactical text-[10px] text-[#7c8b99]">
                      Day {entry.day} · {entry.timeStr}
                    </span>
                  </div>
                  <div className="font-tactical mt-0.5 text-[10px] text-[#d49a3a]">
                    Decision: {entry.choiceLabel}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#b8c4cf]">
                    {entry.outcomeSummary}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-[#6d7c8a]">
              No story milestones logged yet. Narrative beats unfold automatically or via Trigger Story Event above.
            </p>
          )}
        </section>

        {/* Full Resource Stockpile */}
        <section className="surface-panel rounded-xl p-3.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#9aa8b5]">
            Compound Stockpile Manifest
          </h3>
          <div className="mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {(Object.keys(RESOURCE_META) as ResourceKey[]).map((key) => (
              <div key={key} className="surface-inset rounded-lg px-2.5 py-2">
                <div className="flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: RESOURCE_META[key].color }}
                  />
                  <span className="truncate text-[10px] text-[#8c9aa6]">
                    {RESOURCE_META[key].label}
                  </span>
                </div>
                <div className="font-tactical mt-0.5 text-sm font-bold text-[#eef3f7]">
                  {Math.floor(resources[key])}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Tactical Radio Log */}
        <section className="surface-panel rounded-xl p-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#9aa8b5]">
              Tactical Radio Log
            </h3>
            {!horde.active && !horde.incoming && (
              <button
                type="button"
                onClick={() => {
                  triggerHordeNow()
                  setActiveTab('compound')
                }}
                className="flex items-center gap-1 rounded border border-[#b83232]/60 bg-[#241111] px-2.5 py-1 text-[10px] font-bold text-[#f39c9c]"
              >
                <ShieldAlert className="h-3 w-3" /> Simulate Horde Attack
              </button>
            )}
          </div>
          <div className="mt-2.5 max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {logs.map((entry) => {
              const badgeColor =
                entry.category === 'horde'
                  ? 'text-[#ff7d7d]'
                  : entry.category === 'raid'
                    ? 'text-[#f0ba59]'
                    : entry.category === 'narrative'
                      ? 'text-[#e6985e]'
                      : entry.category === 'compound'
                        ? 'text-[#9bd173]'
                        : 'text-[#7eb4d6]'
              return (
                <div
                  key={entry.id}
                  className="surface-inset flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-xs"
                >
                  <span className="font-tactical shrink-0 text-[10px] text-[#6d7c8a]">
                    D{entry.day} {entry.timeStr}
                  </span>
                  <span
                    className={`font-tactical shrink-0 text-[10px] font-bold uppercase ${badgeColor}`}
                  >
                    [{entry.category}]
                  </span>
                  <span className="text-[#cfd8e0]">{entry.text}</span>
                </div>
              )
            })}
          </div>
        </section>

        {/* New Campaign / Hero Founder Setup */}
        <section className="surface-panel flex flex-wrap items-center justify-between gap-2 rounded-xl p-3.5">
          <div>
            <div className="text-xs font-bold text-[#e6edf3]">
              New Campaign Setup (Hero Preset: Asher)
            </div>
            <div className="text-[11px] text-[#8c9aa6]">
              Start fresh with or without Hero founder Asher, configure child growth pace, or roll a new county map.
            </div>
          </div>
          <button
            id="open-new-game-btn"
            type="button"
            onClick={() => setNewGameModalOpen(true)}
            className="flex min-h-10 items-center gap-1.5 rounded-lg border border-[#d49a3a]/60 bg-[#261f12] px-3.5 text-xs font-bold text-[#f3c66c] hover:bg-[#332917]"
          >
            <Compass className="h-4 w-4" /> New Game Setup
          </button>
        </section>
      </div>
    </div>
  )
}

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="surface-inset rounded-lg px-3 py-2">
      <div className="text-[10px] uppercase text-[#7c8b99]">{label}</div>
      <div className="font-tactical mt-0.5 text-base font-bold text-[#eef3f7]">{value}</div>
    </div>
  )
}
