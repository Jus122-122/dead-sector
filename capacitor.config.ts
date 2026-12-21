import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.deadsector.game',
  appName: 'DEAD SECTOR',
  webDir: 'dist',
  server: {
    // Use https://localhost inside Android WebView so IndexedDB & offline storage persist cleanly across APK updates
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#0b0e11',
    allowMixedContent: false,
  },
}

export default config
