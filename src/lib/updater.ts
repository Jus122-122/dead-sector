import { APP_VERSION, APP_VERSION_CODE, DEFAULT_UPDATE_SOURCE } from '../data/version'

const STORAGE_KEY = 'dead_sector_update_source'

export interface UpdateCheckResult {
  status: 'up_to_date' | 'update_available' | 'error'
  currentVersion: string
  latestVersion?: string
  latestVersionCode?: number
  apkUrl?: string
  releasePageUrl?: string
  changelog?: string
  publishedAt?: string
  message: string
}

export function getSavedUpdateSource(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? DEFAULT_UPDATE_SOURCE
  } catch {
    return DEFAULT_UPDATE_SOURCE
  }
}

export function saveUpdateSource(source: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, source.trim())
  } catch {
    // Ignore storage restriction
  }
}

/**
 * Compares semantic versions like "1.2.0" vs "1.10.0" (strips leading "v").
 * Returns > 0 if remote > current, 0 if equal, < 0 if remote < current.
 */
export function compareSemver(remoteRaw: string, currentRaw: string): number {
  const clean = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0)
  const r = clean(remoteRaw)
  const c = clean(currentRaw)
  const len = Math.max(r.length, c.length, 3)
  for (let i = 0; i < len; i++) {
    const rv = r[i] ?? 0
    const cv = c[i] ?? 0
    if (rv !== cv) return rv - cv
  }
  return 0
}

/**
 * Checks either a GitHub `owner/repo` (via public GitHub Releases API) or a custom
 * `latest.json` URL. Strictly user-initiated — zero background telemetry or tracking.
 */
export async function checkForAppUpdate(rawSource: string): Promise<UpdateCheckResult> {
  const source = rawSource.trim()
  if (!source) {
    return {
      status: 'error',
      currentVersion: APP_VERSION,
      message: 'Enter your GitHub repository (owner/repo) or a latest.json manifest URL first.',
    }
  }

  saveUpdateSource(source)

  // Determine whether source is a direct JSON URL or a GitHub owner/repo slug
  const isCustomUrl = /^https?:\/\//i.test(source) && !source.includes('github.com/')
  const ghRepoMatch = source
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '')
    .match(/^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)$/)

  const endpoint = isCustomUrl
    ? source
    : ghRepoMatch
      ? `https://api.github.com/repos/${ghRepoMatch[1]}/releases/latest`
      : null

  if (!endpoint) {
    return {
      status: 'error',
      currentVersion: APP_VERSION,
      message:
        'Invalid format. Use "username/dead-sector" (GitHub Releases) or a direct https://.../latest.json URL.',
    }
  }

  try {
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 12000)
    const res = await fetch(endpoint, {
      headers: isCustomUrl
        ? { Accept: 'application/json' }
        : { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    })
    window.clearTimeout(timer)

    if (res.status === 404) {
      return {
        status: 'error',
        currentVersion: APP_VERSION,
        message: isCustomUrl
          ? 'Manifest URL returned 404 Not Found.'
          : 'No published GitHub Release found yet for that repository (push a v1.x.x tag first).',
      }
    }
    if (!res.ok) {
      return {
        status: 'error',
        currentVersion: APP_VERSION,
        message: `Update check failed (HTTP ${res.status}). Check your connection and try again.`,
      }
    }

    const data: unknown = await res.json()
    if (!data || typeof data !== 'object') {
      return {
        status: 'error',
        currentVersion: APP_VERSION,
        message: 'Received malformed update metadata.',
      }
    }

    const rec = data as Record<string, unknown>

    // Parse GitHub Releases API payload vs custom latest.json payload
    let latestVersion = ''
    let latestVersionCode: number | undefined
    let apkUrl: string | undefined
    let releasePageUrl: string | undefined
    let changelog = ''
    let publishedAt: string | undefined

    if (typeof rec.tag_name === 'string') {
      // GitHub Releases API format
      latestVersion = rec.tag_name.replace(/^v/i, '')
      changelog = typeof rec.body === 'string' ? rec.body : ''
      releasePageUrl = typeof rec.html_url === 'string' ? rec.html_url : undefined
      publishedAt = typeof rec.published_at === 'string' ? rec.published_at : undefined
      const assets = Array.isArray(rec.assets) ? rec.assets : []
      const apkAsset = assets.find((a): a is Record<string, unknown> => {
        if (!a || typeof a !== 'object') return false
        const name = (a as Record<string, unknown>).name
        return typeof name === 'string' && name.toLowerCase().endsWith('.apk')
      })
      if (apkAsset && typeof apkAsset.browser_download_url === 'string') {
        apkUrl = apkAsset.browser_download_url
      }
    } else if (typeof rec.version === 'string') {
      // Custom static latest.json manifest format
      latestVersion = rec.version.replace(/^v/i, '')
      latestVersionCode = typeof rec.versionCode === 'number' ? rec.versionCode : undefined
      apkUrl = typeof rec.apkUrl === 'string' ? rec.apkUrl : undefined
      releasePageUrl = typeof rec.releasePageUrl === 'string' ? rec.releasePageUrl : undefined
      changelog = typeof rec.changelog === 'string' ? rec.changelog : ''
      publishedAt = typeof rec.publishedAt === 'string' ? rec.publishedAt : undefined
    } else {
      return {
        status: 'error',
        currentVersion: APP_VERSION,
        message: 'Response missing "version" or "tag_name" field.',
      }
    }

    const newerBySemver = compareSemver(latestVersion, APP_VERSION) > 0
    const newerByCode =
      typeof latestVersionCode === 'number' && latestVersionCode > APP_VERSION_CODE

    if (newerBySemver || newerByCode) {
      return {
        status: 'update_available',
        currentVersion: APP_VERSION,
        latestVersion,
        latestVersionCode,
        apkUrl: apkUrl || releasePageUrl,
        releasePageUrl,
        changelog: changelog.trim() || 'New features, balance tweaks, and offline improvements.',
        publishedAt,
        message: `Update v${latestVersion} is ready! Back up your JSON save, then tap Download APK to upgrade in-place.`,
      }
    }

    return {
      status: 'up_to_date',
      currentVersion: APP_VERSION,
      latestVersion,
      releasePageUrl,
      publishedAt,
      message: `DEAD SECTOR v${APP_VERSION} (Build ${APP_VERSION_CODE}) is up to date.`,
    }
  } catch {
    return {
      status: 'error',
      currentVersion: APP_VERSION,
      message: 'Offline or network unreachable — DEAD SECTOR remains 100% playable offline.',
    }
  }
}
