import type { CapacitorConfig } from '@capacitor/cli'

/**
 * iOS/Android shell around the Vite `dist` build.
 * Release builds must set VITE_API_BASE_URL (and VITE_SUPABASE_*) so /api
 * calls reach the Vercel backend from the native WebView origin.
 */
const config: CapacitorConfig = {
  appId: 'app.meuracha',
  appName: 'Meu Racha',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
}

export default config
