import type { MapSector, SaveGameSnapshot } from '../types/game'

const DB_NAME = 'dead_sector_offline_db'
const DB_VERSION = 1
const SECTORS_STORE = 'sectors'
const SAVES_STORE = 'saves'
const PRIMARY_SAVE_KEY = 'primary_save'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(SECTORS_STORE)) {
        db.createObjectStore(SECTORS_STORE, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(SAVES_STORE)) {
        db.createObjectStore(SAVES_STORE, { keyPath: 'key' })
      }
    }
  })
}

export async function saveSectorToDb(sector: MapSector): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SECTORS_STORE, 'readwrite')
    tx.objectStore(SECTORS_STORE).put(sector)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

export async function getAllSectorsFromDb(): Promise<MapSector[]> {
  const db = await openDb()
  const sectors = await new Promise<MapSector[]>((resolve, reject) => {
    const tx = db.transaction(SECTORS_STORE, 'readonly')
    const req = tx.objectStore(SECTORS_STORE).getAll()
    req.onsuccess = () => resolve((req.result as MapSector[]) || [])
    req.onerror = () => reject(req.error)
  })
  db.close()
  return sectors.sort((a, b) => b.downloadedAt - a.downloadedAt)
}

export async function deleteSectorFromDb(sectorId: string): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SECTORS_STORE, 'readwrite')
    tx.objectStore(SECTORS_STORE).delete(sectorId)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

export async function saveSnapshotToDb(snapshot: SaveGameSnapshot): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SAVES_STORE, 'readwrite')
    tx.objectStore(SAVES_STORE).put({ key: PRIMARY_SAVE_KEY, snapshot })
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

export async function loadSnapshotFromDb(): Promise<SaveGameSnapshot | null> {
  const db = await openDb()
  const record = await new Promise<{ key: string; snapshot: SaveGameSnapshot } | undefined>(
    (resolve, reject) => {
      const tx = db.transaction(SAVES_STORE, 'readonly')
      const req = tx.objectStore(SAVES_STORE).get(PRIMARY_SAVE_KEY)
      req.onsuccess = () =>
        resolve(req.result as { key: string; snapshot: SaveGameSnapshot } | undefined)
      req.onerror = () => reject(req.error)
    },
  )
  db.close()
  return record?.snapshot ?? null
}

export async function clearAllDbData(): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([SECTORS_STORE, SAVES_STORE], 'readwrite')
    tx.objectStore(SECTORS_STORE).clear()
    tx.objectStore(SAVES_STORE).clear()
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

export interface FullBackupPayload {
  app: 'dead-sector'
  exportedAt: number
  snapshot: SaveGameSnapshot
  sectors: MapSector[]
}

export function validateBackupPayload(raw: unknown): FullBackupPayload | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  if (obj.app !== 'dead-sector') return null
  if (!obj.snapshot || typeof obj.snapshot !== 'object') return null
  if (!Array.isArray(obj.sectors) || obj.sectors.length === 0) return null
  const snap = obj.snapshot as Record<string, unknown>
  if (
    typeof snap.day !== 'number' ||
    !Array.isArray(snap.pawns) ||
    !Array.isArray(snap.compoundGrid) ||
    !snap.resources
  ) {
    return null
  }
  return obj as unknown as FullBackupPayload
}
