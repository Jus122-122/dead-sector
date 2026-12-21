#!/usr/bin/env node
/**
 * One-command DEAD SECTOR Release APK builder & version bumper.
 *
 * Usage:
 *   npm run apk:build                -> builds signed release APK for current version
 *   npm run apk:bump                 -> bumps patch version (e.g. 1.0.0 -> 1.0.1, build +1) & builds APK
 *   node scripts/build-release-apk.mjs --bump=minor  -> bumps minor (1.0.0 -> 1.1.0, build +1)
 */
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const PKG_PATH = path.join(ROOT, 'package.json')
const VER_TS_PATH = path.join(ROOT, 'src', 'data', 'version.ts')
const GRADLE_PATH = path.join(ROOT, 'android', 'app', 'build.gradle')
const RELEASES_DIR = path.join(ROOT, 'releases')

const args = process.argv.slice(2)
const bumpArg = args.find((a) => a.startsWith('--bump'))

const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8'))
const verTs = fs.readFileSync(VER_TS_PATH, 'utf8')
const codeMatch = verTs.match(/APP_VERSION_CODE\s*=\s*(\d+)/)
let version = pkg.version || '1.0.0'
let versionCode = codeMatch ? parseInt(codeMatch[1], 10) : 1

if (bumpArg) {
  const mode = bumpArg.includes('=') ? bumpArg.split('=')[1] : 'patch'
  const parts = version.split('.').map((n) => parseInt(n, 10) || 0)
  while (parts.length < 3) parts.push(0)
  if (mode === 'major') {
    parts[0] += 1
    parts[1] = 0
    parts[2] = 0
  } else if (mode === 'minor') {
    parts[1] += 1
    parts[2] = 0
  } else {
    parts[2] += 1
  }
  version = parts.join('.')
  versionCode += 1

  // Sync package.json
  pkg.version = version
  fs.writeFileSync(PKG_PATH, JSON.stringify(pkg, null, 2) + '\n')

  // Sync src/data/version.ts
  const nextVerTs = verTs
    .replace(/APP_VERSION\s*=\s*'[^']*'/, `APP_VERSION = '${version}'`)
    .replace(/APP_VERSION_CODE\s*=\s*\d+/, `APP_VERSION_CODE = ${versionCode}`)
  fs.writeFileSync(VER_TS_PATH, nextVerTs)

  // Sync android/app/build.gradle
  const gradle = fs.readFileSync(GRADLE_PATH, 'utf8')
  const nextGradle = gradle
    .replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
    .replace(/versionName\s+"[^"]*"/, `versionName "${version}"`)
  fs.writeFileSync(GRADLE_PATH, nextGradle)

  console.log(`✔ Bumped DEAD SECTOR to v${version} (versionCode ${versionCode})`)
} else {
  console.log(`Building DEAD SECTOR v${version} (versionCode ${versionCode})...`)
}

const run = (cmd, cwd = ROOT) => {
  console.log(`\n$ ${cmd}`)
  execSync(cmd, { cwd, stdio: 'inherit', env: { ...process.env, ANDROID_HOME: process.env.ANDROID_HOME || '/opt/android-sdk' } })
}

// 1. Build production web bundle & sync into Capacitor Android assets
run('npm run build')
run('npx cap sync android')

// 2. Assemble signed release APK via Gradle wrapper
const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew'
run(`${gradlew} assembleRelease`, path.join(ROOT, 'android'))

// 3. Copy final APK & write latest.json manifest into releases/
const builtApk = path.join(
  ROOT,
  'android',
  'app',
  'build',
  'outputs',
  'apk',
  'release',
  'app-release.apk',
)
if (!fs.existsSync(builtApk)) {
  throw new Error(`Expected release APK not found at ${builtApk}`)
}

fs.mkdirSync(RELEASES_DIR, { recursive: true })
const outApkName = `dead-sector-v${version}-release.apk`
const outApkPath = path.join(RELEASES_DIR, outApkName)
fs.copyFileSync(builtApk, outApkPath)

const stat = fs.statSync(outApkPath)
const manifest = {
  version,
  versionCode,
  apkFileName: outApkName,
  apkUrl: `./${outApkName}`,
  publishedAt: new Date().toISOString(),
  changelog: `DEAD SECTOR v${version} (Build ${versionCode}) — Offline real-world zombie scavenging, RimWorld compound, Text-RPG & 2D Last Stand wave mode.`,
}
fs.writeFileSync(path.join(RELEASES_DIR, 'latest.json'), JSON.stringify(manifest, null, 2) + '\n')

console.log(`\n✔ Signed APK ready: ${outApkPath} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`)
console.log(`✔ Release manifest: ${path.join(RELEASES_DIR, 'latest.json')}`)
