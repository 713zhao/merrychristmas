# The Gift Creator iPhone app

The app is a native shell (Capacitor 9, `ios/`) with the web app **bundled inside** (`capacitor.config.ts`,
`webDir: dist`). It opens instantly and everything works offline except the AI effects. AI and stats calls go
to https://giftcreator.pages.dev/api (`src/native.ts`; `functions/api/_middleware.ts` allows the app's
`capacitor://localhost` origin).

What's different inside the app (`src/native.ts`, `html.native-app` in `src/index.css`):
- **Saving and sharing** open the iOS share sheet (Save Image / Save Video / Save to Files / WhatsApp…),
  because an app web view ignores `<a download>` and has no Web Share API.
- The page keeps clear of the notch; the app is iPhone-only and portrait.

Because the web app is bundled, **web changes reach the app only with a new app build** (Codemagic runs
`npm run build` and `npx cap sync ios`). The server side (`functions/`) is shared with the website: deploy it
with the site (`npm run build && npx wrangler pages deploy dist --project-name giftcreator --branch main`).

Bundle ID `com.giftcreator.app` (registered 2026-12-28), display name "Gift Creator", version
`MARKETING_VERSION` in `ios/App/App.xcodeproj` (1.0), build number = Codemagic's counter. Icon source:
`native/app-icon-1024.png` (copied to `ios/App/App/Assets.xcassets/AppIcon.appiconset`). Provisioning profile
"Gift Creator App Store" (App Store, distribution certificate MA6A268N92).

## First TestFlight build

1. **Bundle ID and profile:** done through the API.
2. **App record:** created by hand in App Store Connect (see `store/README.md`), then `store/asc_listing.py`
   fills in the text, age rating and screenshots.
3. **Codemagic:** Team settings → Code signing identities → iOS provisioning profiles → **Fetch profiles** and
   pick "Gift Creator App Store" (Codemagic only signs with profiles saved there).
4. **Build** on Codemagic: app "merrychristmas", workflow **ios-release**: signs with the `spellgame` key and
   uploads to App Store Connect (Apple processes it in 10–30 minutes). `ios-check` only compiles.
5. **TestFlight** → Internal Testing → add yourself → open the invite in the TestFlight app.

## What to check in TestFlight

1. Opens on the next festival (by date), nothing under the notch or the home bar.
2. Camera: allow → Snap photo → the selfie appears in the card; background removal and face props work.
3. Video: Record (3-2-1) and a voice message → Create my video → it plays with your voice and the music.
4. Save / Share → the share sheet opens → Save Image / Save Video puts it in Photos; WhatsApp works.
5. Festival chips switch the animation, scene, props and music.
6. AI: "Make me a 3D movie star" → the Google Gemini permission prompt first → the AI portrait arrives.
7. Airplane mode: everything except AI still works; the AI shows a clear error.
8. Privacy and Support links open; mailto links open Mail.

## App Review notes

- **Minimum functionality (4.2):** the web app is bundled, works offline, and uses the camera, microphone,
  share sheet and Photos, so it is not just a website in a frame.
- **Third-party AI (5.1.2(i)):** before the first photo goes to Google Gemini, the app names Google Gemini and
  asks for permission (`ensureAiConsent` in `src/services/aiService.ts`).
- **No sign-in, no purchases, no ads:** nothing else to declare.
