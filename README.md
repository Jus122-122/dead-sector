# DEAD SECTOR

A mobile-first, **100% offline** zombie survival game combining **"Map of the Dead"** real-world OpenStreetMap scavenging, a **RimWorld-lite 2D colony compound**, a natural-language **Text-RPG Terminal**, and a **"The Last Stand" 2D side-view barricade wave defense & looting mode**.

- **Zero backend, zero accounts, zero telemetry, zero ads, zero microtransactions, zero energy timers.**
- **Tech Stack**: Vite + React + TypeScript + Tailwind CSS + Zustand + HTML5 Canvas + IndexedDB + Capacitor Android.

---

## Install on Android (APK)
1. Open the [**Releases**](https://github.com/Jus122-122/dead-sector/releases/latest) page on your Android phone.
2. Download `dead-sector-vX.Y.Z-release.apk` and tap it to install (*Allow from this source* if prompted).
3. Launch **DEAD SECTOR** — plays 100% offline!

### Updating Over Time (Save-Safe)
- Inside the game, open **Ops → Android APK & Self-Update System** and tap **Check for Updates**.
- When a new GitHub Release is published, tap **Backup Save JSON First** (optional safety copy) and **Download APK**.
- Every release signed with the same keystore upgrades **in-place** without wiping your IndexedDB saves or downloaded map sectors.

---

## Development & Shipping New Updates

```bash
# Local dev server
npm run dev

# Build & lint web PWA
npm run build && npm run lint

# Bump version (e.g. 1.0.0 -> 1.0.1) and compile a signed release APK locally
npm run apk:bump
```

### Automated GitHub Releases
Pushing a version tag (for example `git tag v1.1.0 && git push origin main --tags`) triggers [`.github/workflows/release-apk.yml`](.github/workflows/release-apk.yml) to compile, sign, and attach the new `.apk` to GitHub Releases automatically.

## Map Attribution
Real-world map sectors use OpenStreetMap data (**© OpenStreetMap contributors**) cached locally in IndexedDB for offline play, with a procedural county map generator fallback.
