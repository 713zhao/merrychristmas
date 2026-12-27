import type { CapacitorConfig } from '@capacitor/cli'

/**
 * The Gift Creator iPhone app (ios/): the web app is bundled in the app (webDir dist), so it opens instantly and
 * everything but AI works offline. AI and stats calls go to https://giftcreator.pages.dev (src/native.ts).
 * Built and uploaded by Codemagic (codemagic.yaml); see native/RELEASE.md.
 */
const config: CapacitorConfig = {
  appId: 'com.giftcreator.app',
  appName: 'Gift Creator',
  webDir: 'dist',
  backgroundColor: '#163a2b',
  ios: {
    contentInset: 'never',
    backgroundColor: '#163a2b',
    limitsNavigationsToAppBoundDomains: false,
  },
}

export default config
