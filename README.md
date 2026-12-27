# 🎁 Gift Creator

A festive, mobile-friendly web app for making personalised **greeting cards (PNG / GIF)** and **greeting videos (MP4/WebM)** for every celebration: pick a scene, add your selfie (photo or video), record your voice, add festive props or a cartoon look, decorate, and download.

Live at **https://giftcreator.pages.dev**. The original Christmas-only version is still live at https://christmas-gift-studio.pages.dev (git tag `christmas-v1`).

## Festivals

The studio opens on the next festival by date (`src/festivals.ts`): New Year, Chinese New Year, Valentine's Day, Easter, Mother's Day, Father's Day, Mid-Autumn, Halloween, Diwali, Thanksgiving and Christmas, plus Birthday for any day. Lunar festival dates come from lookup tables (2025–2036). Users switch with the chips under the header, or with a link such as `/?f=cny`. Each festival sets its own templates, scenes, greeting and font, face props, particles (confetti, lucky coins, petals, snow…), lights, stickers, music and AI prompts.

Festival animation templates (`src/engine/festiveTemplates.ts`): 🎆 Midnight Countdown, 📸 Party Photo Booth, 🏮 Lantern Night and 🧧 Red Envelope Surprise, alongside the original Movie Magic, Santa's Sleigh Ride, Snow-Globe and others.

Everything runs **in the browser, with no API keys**. AI face transformation and AI backgrounds (Google Gemini) are optional extras.

## Quick start

```bash
npm install        # also copies the MediaPipe WASM runtime into public/
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
```

Camera and microphone need **https** or `localhost`. To test on a phone, use `npm run dev -- --host` behind an https tunnel (e.g. `cloudflared tunnel --url http://localhost:5173`), or deploy a preview.

## Features

| Step | What you can do |
|---|---|
| 1. Mode | Picture card or greeting video, in Portrait 4:5, Story 9:16 or Square 1:1 |
| 2. Background | 7 built-in animated scenes (Cozy Fireplace, Snowy Pine Forest, Santa's Workshop, Tropical Christmas Beach, Orchard Road Lights, Northern Lights Village, Golden Bokeh), your own PNG/JPG/WebP upload, or an AI prompt (optional API) |
| 3. Capture | Live camera with a 3‑2‑1 countdown: snap a photo, or record up to 30 s of video. Or upload a photo or clip. Automatic background removal (MediaPipe selfie segmentation). Voice recorder with a live waveform, preview and re-record, or upload MP3/WAV/M4A |
| 4. Face | Instant on-device styles (Original / Cartoon / Anime) plus AR characters that track every face in the frame (Santa, Mrs. Claus, Elf, Reindeer, instant face swap). "AI transform" sends a still to your face-swap API (3D animated, anime, Santa…), or sends the whole clip as an async video job with progress |
| 5. Decorate | Greeting and sign-off with 5 fonts and colours, snow / twinkling lights / sparkles, gold / candy-cane / holly frames, draggable emoji stickers, a "Scan to make yours!" QR badge linking back to the site (on PNG, GIF and video), Jingle Bells background music with voice and music volume, preview with sound, then download (still PNG, **seamlessly looping animated GIF**, or video) or share (Web Share API on phones) |

The preview canvas is always visible: sticky on top on mobile, a sticky column on desktop. Drag your photo to move it, and pinch or scroll to resize it.

## How it works

- **One renderer** (`src/engine/compositor.ts`) draws a frame from the app state. The live preview, the PNG export and the video export all call it, so the output matches the preview.
- **Backgrounds** are drawn procedurally on canvas (`backgrounds.ts`). There are no image assets, nothing to license, and they stay sharp at any resolution.
- **Vision** (`vision.ts`) lazy-loads MediaPipe Selfie Segmenter and Face Landmarker (about 10 MB, cached by the browser), with GPU first and CPU as a fallback. If no person is found, the subject is shown as a framed photo card instead of disappearing.
- **Cartoon / anime** styles (`subject.ts`) smooth the frame, soft-posterise the colours and add Sobel ink edges, on a downscaled working canvas so they stay fast.
- **Video export** (`exporter.ts`) renders in real time onto a canvas. `canvas.captureStream(30)` plus the WebAudio mix (voice or clip, plus synthesised BGM) goes into `MediaRecorder`. It prefers **H.264 MP4** (AAC, else Opus audio) and falls back to WebM. The length is 10–30 s, following your clip or voice.
- **GIF export** (`exportGif` in `exporter.ts`, using `gifenc`) renders exactly one π-second loop. `setLoop()` in `draw.ts` snaps every oscillator to a whole number of cycles, and snowflakes fade in and out, so the GIF loops without a jump.
- **Music** (`jingle.ts`) is *Jingle Bells* (public domain), synthesised live with WebAudio bells, bass and sleigh bells. There are no audio files and no licences.

## AI features (Google Gemini)

AI face transforms (3D animated, anime, Santa, Mrs. Claus, elf, reindeer, face swap) and AI backgrounds use **Google `gemini-2.5-flash-image`**. The browser only ever talks to our own `/api/*` endpoints. The Google credentials stay on the server, and the shared logic is in `functions/api/_google.ts`.

**Local dev (Vertex AI with your gcloud login).** `.env` is already set up:

```
VITE_FACE_SWAP_API_URL=/api/face-swap
VITE_IMAGE_GEN_API_URL=/api/generate-background
GOOGLE_CLOUD_PROJECT=myonecompany
GOOGLE_CLOUD_LOCATION=global
GOOGLE_IMAGE_MODEL=gemini-2.5-flash-image
```

The Vite dev/preview server serves `/api/*` using your Application Default Credentials (`gcloud auth application-default login`). If the token expires, run that command again.

**Deploy (Cloudflare Pages).** The functions in `functions/api/` reuse the same code. On Cloudflare they authenticate to **Vertex AI with a service account** (`christmas-gift-studio@myonecompany.iam.gserviceaccount.com`, role *Vertex AI User* only), stored as the Pages secret `GOOGLE_SERVICE_ACCOUNT_JSON`. A Gemini API key (`GOOGLE_API_KEY`) also works, but AI Studio keys on this account are prepaid and currently out of credit.

The prompts are fixed on the server per preset, so the endpoints can't be used as a general image generator. To try a newer Gemini image model later, change `GOOGLE_IMAGE_MODEL`.

The client adapter (`src/services/aiService.ts`) also supports an optional async **video** face-swap endpoint (`VITE_VIDEO_FACE_SWAP_API_URL`). No backend for it is included yet.

The MediaPipe WASM (about 14 MB, under the 25 MB per-file limit) is served from your own origin. The two face/segmentation model files load from Google's MediaPipe CDN.

## Live site, stats & marketing

- **https://christmas-gift-studio.pages.dev**: `/` (and `/create`) opens the studio on the **Capture** step. The camera starts at once and auto-snaps (3-2-1) when it sees a face, and Share / Save PNG / Animated GIF appear right there with the default settings. The other steps (Size, Background, Face, Decorate) are optional. Picture / Video is the switch at the top right. `/about` is the marketing page (share buttons, QR code, printable poster) and `/stats` shows live stats.
- Designed by Eric Zhao. Suggestions: 713.zhao@gmail.com (shown on every page).
- **Stats** (`functions/api/_stats.ts`, Cloudflare D1 database `christmas-gift-studio`, schema in `schema.sql`): daily unique visitors, page views, cards, videos, AI images and shares. No cookies; a visitor is a salted hash that changes every day.
- **AI quota:** 10 AI images per visitor per day and 300 per day for the whole site, set in `wrangler.toml` (`AI_LIMIT_PER_VISITOR`, `AI_LIMIT_PER_DAY`). Failed AI calls are refunded.
- **Redeploy:** `npm run build && npx wrangler pages deploy dist --project-name christmas-gift-studio --branch main`

## Browser notes

- Chrome / Edge / Samsung Internet (Android + desktop): everything; MP4 (H.264 + Opus) export.
- Safari 14.1+ (iOS / macOS): everything; MP4 (H.264 + AAC) export. On iPhone, keep the app open during export.
- Firefox: everything; exports WebM.
- Video export records in real time, so keep the tab visible until it finishes.

## Project structure

```
src/
  App.tsx                     wizard layout
  store.ts, types.ts          app state (zustand)
  components/                 ModeSelector, BackgroundPicker, MediaRecorderPanel
                              (CameraCapture, VoiceRecorder), FaceTransformSelector,
                              DecoratePanel, PreviewCanvas, ExportModal, ui
  engine/                     compositor, backgrounds, overlays, faceFilters,
                              subject (styles + cut-out), vision (MediaPipe),
                              audioMix, jingle, exporter, previewPlayer, media
  services/aiService.ts       pluggable AI adapters
functions/api/                Google Gemini backend (_google.ts), shared by the Vite dev
                              server and the Cloudflare Pages Functions
```

## Animation templates

Pick a signature style on the Background step (or from the chips on the Capture page). Each template is a "scene engine" in `src/engine/templates.ts` that renders the same inputs (scene, processed subject, voice analysis, time). Preview, PNG, looping GIF and video all use it.

| Template | What it does |
|---|---|
| 🛷 **Santa's Sleigh Ride** (`src/engine/sleigh.ts`) | You are Santa: your face is feathered into Santa's face inside his own hat brim and beard, in a 3D sleigh pulled by reindeer (Rudolph's nose glows) over scrolling snowy rooftops, tossing presents and leaving a sparkle trail. Video: fly-in → close-up for your voice (starts at 3.2 s) → pull back and fly off across the full moon as a silhouette while the gold title writes in. Art in `public/sprites` (Gemini, green-screen keyed). |
| 🎞️ **Movie Magic** (default, `src/engine/cinema.ts`) | Opening titles, letterbox and rack focus, slow dolly-in with parallax, lights detected in the scene picture twinkle, soft light rays indoors, depth-of-field snow / dust / glitter by scene mood, warm rim light and colour match on you, a fairy-dust comet over your head, a gold title that writes itself in with a shimmer, film grain and grade. The voice starts as the titles clear. |
| 🎄 Classic Card | The original layout: you in the scene with snow, lights and frame |
| 🔮 Snow-Globe Cinema | You and the scene inside a refractive glass globe on a wooden table. Glowing bokeh behind, two layers of swirling snow, and gentle tilt/parallax that follows your head |
| 🎤 Sing-Along Stage | `AnalyserNode` bands (bass / vocal mids / treble) and syllable onsets drive the fairy lights, star bounce, warm rim glow and golden sparks. A confetti and snow burst fires on the final phrase |
| 🎬 3-Beat Movie | Wide dolly-in with a letterbox (0–4 s), then your voice greeting in a soft vignette with a lower-third caption, then a close-up sign-off with kinetic text, an ornament reveal and a music swell. 16–20 s for greetings up to about 10 s, longer for longer voices |
| ✂️ Paper-Craft Diorama | Paper hills, felt trees, a white-bordered paper cut-out of you, presents and hanging stars, with drop shadows, paper grain and 12 fps stop-motion jitter |
| 🌌 Before & After Aurora | The original photo or clip, then an aurora and candy-cane wipe reveals your festive persona (defaults to cartoon + elf) |

A template's timeline (`defaultTimeline`) sets the video length, a delayed voice start (storyboard), the finale moment and the music swell. GIFs loop seamlessly for every template.

## Movie scenes

`public/scenes/*.jpg` are eight photo-quality scene backgrounds (pre-rendered once with Gemini, about 200 KB each, with 180 px thumbnails), listed in `src/engine/photoScenes.ts` with a mood (`snow`, `indoor`, `tropical`) that Movie Magic uses to pick snow, floating dust or glitter. They are normal image backgrounds, so every template can use them.

The **✨ Make me a 3D movie star (AI)** button on the Capture page sends one still to the `pixar3d` face preset (3D animated-movie character with a Santa hat and Nordic sweater on a plain background that cuts out cleanly).
