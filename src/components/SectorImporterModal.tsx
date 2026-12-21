import {
  CheckCircle2,
  Compass,
  Download,
  Globe,
  Loader2,
  MapPin,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { downloadOsmSector, geocodeLocation, type GeocodeResult } from '../lib/osm'
import { generateProceduralSector } from '../lib/proceduralMap'
import { useGameStore } from '../store/useGameStore'

const PRESET_CITIES: Array<{ name: string; lat: number; lng: number }> = [
  { name: '935 E Hwy 193, Clearfield UT', lat: 41.10363, lng: -112.00828 },
  { name: 'Austin, TX', lat: 30.2672, lng: -97.7431 },
  { name: 'Portland, OR', lat: 45.5152, lng: -122.6784 },
  { name: 'Bristol, UK', lat: 51.4545, lng: -2.5879 },
]

export function SectorImporterModal() {
  const importerOpen = useGameStore((s) => s.importerOpen)
  const sectors = useGameStore((s) => s.sectors)
  const activeSectorId = useGameStore((s) => s.activeSectorId)
  const setImporterOpen = useGameStore((s) => s.setImporterOpen)
  const addAndActivateSector = useGameStore((s) => s.addAndActivateSector)
  const switchSector = useGameStore((s) => s.switchSector)
  const removeSector = useGameStore((s) => s.removeSector)

  const [query, setQuery] = useState('')
  const [lastSearchedQuery, setLastSearchedQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState<GeocodeResult[]>([])
  const [latInput, setLatInput] = useState('41.10363')
  const [lngInput, setLngInput] = useState('-112.00828')
  const [labelInput, setLabelInput] = useState('935 E Hwy 193, Clearfield UT')
  const [radiusMeters, setRadiusMeters] = useState(2000)
  const [downloading, setDownloading] = useState(false)
  const [progressText, setProgressText] = useState('')
  const [statusNotice, setStatusNotice] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  if (!importerOpen) return null

  const applyHit = (hit: GeocodeResult) => {
    setLatInput(hit.lat.toFixed(5))
    setLngInput(hit.lng.toFixed(5))
    setLabelInput(hit.shortName)
    setLastSearchedQuery(query.trim())
    setStatusNotice(`Locked coordinates for ${hit.shortName} (${hit.lat.toFixed(4)}, ${hit.lng.toFixed(4)})`)
  }

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = query.trim()
    if (!trimmed) return
    setSearching(true)
    setErrorMsg(null)
    setStatusNotice(null)
    try {
      const hits = await geocodeLocation(trimmed)
      setResults(hits)
      setLastSearchedQuery(trimmed)
      if (hits.length === 0) {
        setErrorMsg('No matching places found. Try a city name, ZIP/postal code, or street address.')
      } else {
        // Auto-fill the top match immediately so the user can download in one tap
        applyHit(hits[0])
      }
    } catch (err) {
      setErrorMsg(
        `${err instanceof Error ? err.message : 'Address lookup failed.'} You can still enter coordinates manually or generate a Procedural County below.`,
      )
    } finally {
      setSearching(false)
    }
  }

  const handleDownloadRealSector = async () => {
    setDownloading(true)
    setErrorMsg(null)
    setStatusNotice(null)

    let targetLat = parseFloat(latInput)
    let targetLng = parseFloat(lngInput)
    let targetLabel = labelInput.trim()

    try {
      // If user typed a new address/city without clicking Find first, resolve it automatically
      const trimmedQuery = query.trim()
      if (trimmedQuery && trimmedQuery !== lastSearchedQuery) {
        setProgressText(`Looking up "${trimmedQuery}"...`)
        const hits = await geocodeLocation(trimmedQuery)
        if (hits.length === 0) {
          setErrorMsg(
            `Could not locate "${trimmedQuery}". Try adding the city/state (e.g. "935 East Highway 193, Clearfield UT") or paste Lat/Lng directly.`,
          )
          return
        }
        const top = hits[0]
        targetLat = top.lat
        targetLng = top.lng
        targetLabel = top.shortName
        setLatInput(top.lat.toFixed(5))
        setLngInput(top.lng.toFixed(5))
        setLabelInput(top.shortName)
        setLastSearchedQuery(trimmedQuery)
        setResults(hits)
      }

      if (Number.isNaN(targetLat) || Number.isNaN(targetLng)) {
        setErrorMsg('Enter valid latitude and longitude coordinates.')
        return
      }

      setProgressText('Contacting OpenStreetMap Overpass mirror...')
      const sector = await downloadOsmSector({
        name: targetLabel || `${targetLat.toFixed(3)}, ${targetLng.toFixed(3)}`,
        lat: targetLat,
        lng: targetLng,
        radiusMeters,
        onProgress: setProgressText,
      })
      await addAndActivateSector(sector)
    } catch (err) {
      setErrorMsg(
        `${err instanceof Error ? err.message : 'Map download failed.'} You can play immediately with a Procedural County sector below.`,
      )
    } finally {
      setDownloading(false)
      setProgressText('')
    }
  }

  const handleGenerateProcedural = async () => {
    const sector = generateProceduralSector(Date.now())
    await addAndActivateSector(sector)
  }

  return (
    <div
      id="sector-importer-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget && !downloading) {
          setImporterOpen(false)
        }
      }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="surface-panel flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#25303b] bg-[#12171d] px-4 py-3">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-[#d49a3a]" />
            <div>
              <h2 className="text-sm font-bold text-[#eef3f7]">
                Sector Importer — Download Once, Play Offline
              </h2>
              <p className="text-[11px] text-[#8c9aa6]">
                Searches OpenStreetMap & caches real roads/buildings into IndexedDB
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close sector importer"
            onClick={() => setImporterOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1c242c] text-[#98a6b3] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {/* Address / City Search */}
          <form onSubmit={handleSearch} className="space-y-2">
            <label
              htmlFor="sector-address-input"
              className="text-[11px] font-semibold uppercase tracking-wider text-[#9aa8b5]"
            >
              1. Search Real-World City or Address
            </label>
            <div className="flex gap-2">
              <input
                id="sector-address-input"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g. Seattle WA, Camden London, Boise ID..."
                className="surface-inset min-h-10 flex-1 rounded-lg px-3 text-xs text-[#eef3f7] placeholder:text-[#5c6a77] focus:border-[#d49a3a] focus:outline-none"
              />
              <button
                id="sector-address-find-btn"
                type="submit"
                disabled={searching || downloading}
                className="flex min-h-10 items-center gap-1.5 rounded-lg bg-[#25313d] px-3.5 text-xs font-semibold text-[#e6edf3] hover:bg-[#314150] disabled:opacity-50"
              >
                {searching ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                Find
              </button>
            </div>

            {statusNotice && (
              <div className="font-tactical rounded border border-[#6f8c4a]/50 bg-[#152115] px-2.5 py-1.5 text-[11px] text-[#b4e07e]">
                {statusNotice}
              </div>
            )}

            {results.length > 0 && (
              <div className="space-y-1 rounded-lg border border-[#26313c] bg-[#0e1217] p-1.5">
                {results.map((hit, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      applyHit(hit)
                      setResults([])
                    }}
                    className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-xs text-[#cfd8e0] hover:bg-[#1a222b]"
                  >
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#d49a3a]" />
                    <span className="line-clamp-2">{hit.displayName}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Quick Presets */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {PRESET_CITIES.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => {
                    setLatInput(String(c.lat))
                    setLngInput(String(c.lng))
                    setLabelInput(c.name)
                    setQuery('')
                    setLastSearchedQuery('')
                    setStatusNotice(`Selected preset ${c.name}`)
                    setErrorMsg(null)
                  }}
                  className="font-tactical rounded border border-[#28333e] bg-[#141a21] px-2 py-1 text-[10px] text-[#9eb0c0] hover:border-[#d49a3a]/60 hover:text-white"
                >
                  {c.name}
                </button>
              ))}
            </div>
          </form>

          {/* Coordinates & Radius */}
          <div className="space-y-2 rounded-lg border border-[#25303b] bg-[#11161c] p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9aa8b5]">
              2. Target Coordinates & Sector Footprint
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="text-[10px] text-[#7c8b99]">Sector Label</span>
                <input
                  type="text"
                  value={labelInput}
                  onChange={(e) => setLabelInput(e.target.value)}
                  className="surface-inset mt-0.5 w-full rounded px-2 py-1.5 text-xs text-white"
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-[#7c8b99]">Latitude</span>
                <input
                  type="text"
                  value={latInput}
                  onChange={(e) => setLatInput(e.target.value)}
                  className="font-tactical surface-inset mt-0.5 w-full rounded px-2 py-1.5 text-xs text-white"
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-[#7c8b99]">Longitude</span>
                <input
                  type="text"
                  value={lngInput}
                  onChange={(e) => setLngInput(e.target.value)}
                  className="font-tactical surface-inset mt-0.5 w-full rounded px-2 py-1.5 text-xs text-white"
                />
              </label>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-[#8c9aa6]">Capture Grid Size:</span>
              <div className="flex gap-1.5">
                {[
                  { label: '2.5km', val: 1250 },
                  { label: '4km × 4km', val: 2000 },
                  { label: '6km × 6km', val: 3000 },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => setRadiusMeters(opt.val)}
                    className={`font-tactical rounded px-2.5 py-1 text-[11px] font-semibold ${
                      radiusMeters === opt.val
                        ? 'bg-[#d49a3a] text-[#111519]'
                        : 'bg-[#1c242d] text-[#9aa8b5]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              id="download-osm-sector-btn"
              type="button"
              disabled={downloading}
              onClick={handleDownloadRealSector}
              className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#d49a3a] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#111519] transition hover:bg-[#e3aa49] disabled:opacity-60"
            >
              {downloading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{progressText || 'Downloading OSM Geometry...'}</span>
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  <span>Download Real-World Sector & Cache Offline</span>
                </>
              )}
            </button>

            {errorMsg && (
              <p className="rounded bg-[#2b1414] px-2.5 py-2 text-xs text-[#f29191]">
                {errorMsg}
              </p>
            )}
          </div>

          {/* Offline Procedural Fallback */}
          <div className="flex flex-col gap-2 rounded-lg border border-[#2b3946] bg-[#121a21] p-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#c6dfef]">
                <Compass className="h-4 w-4 text-[#6ba8cf]" />
                100% Offline Procedural County Fallback
              </div>
              <p className="mt-0.5 text-[11px] text-[#8499ab]">
                No signal or Overpass busy? Generate a fresh playable county map locally.
              </p>
            </div>
            <button
              id="generate-procedural-sector-btn"
              type="button"
              onClick={handleGenerateProcedural}
              className="flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#5a829c] bg-[#1a2b38] px-3.5 text-xs font-semibold text-[#c9e6f7] hover:bg-[#233a4b]"
            >
              <Sparkles className="h-4 w-4" />
              Generate County
            </button>
          </div>

          {/* Cached IndexedDB Sectors */}
          <div>
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8c9aa6]">
              Cached Offline Sectors ({sectors.length})
            </div>
            <div className="space-y-1.5">
              {sectors.map((sec) => {
                const isActive = sec.id === activeSectorId
                return (
                  <div
                    key={sec.id}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                      isActive
                        ? 'border-[#6f8c4a] bg-[#162115]'
                        : 'border-[#25303b] bg-[#11161c]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        switchSector(sec.id)
                        setImporterOpen(false)
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      {isActive && (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#8ab865]" />
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[#eef3f7]">
                          {sec.name}
                        </div>
                        <div className="font-tactical text-[10px] text-[#8c9aa6]">
                          {sec.source.toUpperCase()} · {sec.pois.length} POIs ·{' '}
                          {sec.buildings.length} buildings
                        </div>
                      </div>
                    </button>
                    {sectors.length > 1 && (
                      <button
                        type="button"
                        aria-label="Delete cached sector"
                        onClick={() => void removeSector(sec.id)}
                        className="ml-2 flex h-8 w-8 items-center justify-center rounded bg-[#211819] text-[#c77777] hover:bg-[#331e1f]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          <p className="text-center text-[10px] text-[#697785]">
            Map data © OpenStreetMap contributors (ODbL). Stored strictly on your device in IndexedDB.
          </p>
        </div>
      </div>
    </div>
  )
}
