# Gift Creator: App Store page

All the text is in `listing.json`; `asc_listing.py` puts it into App Store Connect with the API key in
`~/Projects/.app_env` (3 lines: issuer id, key id, path of the .p8). Screenshots (iPhone 6.9", 1320×2868) are in
`screenshots/`, rendered from the real app.

Bundle ID `com.giftcreator.app` (registered) · SKU `giftcreator-ios-001` · iPhone only · Free ·
Photo & Video / Entertainment · English (U.S.)

## 1. Create the app record (you, 2 minutes: the API can't)
appstoreconnect.apple.com → Apps → **+** → New App: iOS · Name `Gift Creator: Festive Cards` · English (U.S.) ·
Bundle ID `com.giftcreator.app` · SKU `giftcreator-ios-001` · Full Access.
(If the name is taken, try `Gift Creator – Festive eCards`, and change `name` in `listing.json`.)

## 2. Fill in the page (Claude or you)
```
pip install pyjwt cryptography
SELLER="Your Legal Name" REVIEW_FIRST=... REVIEW_LAST=... REVIEW_EMAIL=... REVIEW_PHONE="+65 ..." \
python3 native/store/asc_listing.py
```
Sets name, subtitle, privacy URL, categories, age rating (4+), content rights, version 1.0 description, keywords,
promotional text, support and marketing URLs, copyright, App Review contact and notes, TestFlight test
information, and uploads the screenshots. No demo account is needed (the app has no sign-in).

## 3. In App Store Connect by hand (the API can't)
- **Pricing and Availability:** Free, all countries.
- **App Privacy → Get Started → Yes, we collect data.** For each type: *not linked to the user*, *not used
  for tracking*:
  | Type | Purpose | Why |
  |---|---|---|
  | User Content → Photos or Videos | App Functionality | a still is sent to Google Gemini only when the user picks an AI effect and agrees; not stored |
  | Usage Data → Product Interaction | Analytics, App Functionality | daily counts of cards made / AI uses (daily-salted anonymous id) for public stats and the daily AI limit |

  Not collected: name, email, contacts, location, identifiers, voice (stays on the device), diagnostics.
  Keep this in step with `/privacy` (`src/pages/PrivacyPage.tsx`) and `ios/App/App/PrivacyInfo.xcprivacy`.
- **Age rating:** set by the script (all None/No → 4+). If asked about AI-generated content, answer honestly:
  the app makes AI portraits of the user's own photo, with no user-to-user sharing inside the app.
