# AI Agent Build Prompt: Christmas Celebration Video & Picture Creator Web App

## 1. Project Overview
Build a festive, mobile-friendly web application that allows users to create personalized **Christmas celebration pictures and short greeting videos**. Users can upload their own background image or select from curated AI-suggested holiday backgrounds, record a live selfie video or upload an audio/voiceover greeting, and apply real-time or post-processed **face-swapping and stylized face filters** (such as turning their face into a 3D cartoon, Pixar-style elf, Santa Claus, or anime holiday character).

## 2. Core Features & User Requirements

### A. Output Modes
* **Picture Mode:** Generate a high-resolution Christmas greeting card/poster (PNG/JPG) combining the background, stylized face/selfie cutout, festive frames/stickers, and custom holiday text.
* **Video Mode:** Generate a downloadable 10–30 second Christmas greeting video (MP4/WebM) merging the background, recorded selfie video (or animated talking avatar), custom voiceover audio, and festive overlays (falling snow, twinkling lights, background jingle).

### B. Background Selection
* **Custom Upload:** Drag-and-drop or file picker supporting PNG, JPG, and WebP.
* **Suggested Backgrounds (Curated Gallery & AI Prompt):** Provide a built-in library of holiday themes (e.g., *Cozy Fireplace*, *Snowy Pine Forest*, *Santa's Workshop*, *Tropical Christmas Beach*, *Singapore Orchard Road Lights*).
* **AI Background Generator (Optional Hook):** Allow users to type a short text prompt to generate a custom Christmas background via an image-generation API.

### C. Audio & Voice Input
* **Upload Voiceover:** Support MP3, WAV, and M4A uploads for custom greetings or songs.
* **In-Browser Voice Recorder:** Built-in microphone recording using the Web Audio / `MediaRecorder` API with a live waveform visualizer, play/preview, and re-record controls.
* **Optional Holiday BGM Mixer:** Toggleable royalty-free Christmas background music with a volume slider balanced against the user's voice.

### D. Selfie Video Recording
* **Live Camera Capture:** Use `navigator.mediaDevices.getUserMedia` to preview the webcam/front camera and record a selfie video clip (up to 30 seconds) with a countdown timer (3-2-1).
* **Video Upload Fallback:** Allow uploading an existing short video clip if the user prefers not to record live.
* **Background Removal / Green Screen Effect:** Automatically segment the user's person/face (e.g., using MediaPipe Selfie Segmentation) so they blend cleanly onto the chosen Christmas background.

### E. Face Swap & Stylized Face Filter (Cartoon Face)
* **Face Transformation Presets:** Allow users to switch their face into:
  * **Cartoon / 3D Pixar-style Character**
  * **Cute Anime / Chibi Holiday Character**
  * **Santa Claus / Mrs. Claus**
  * **Christmas Elf / Reindeer**
  * **Custom Target Face Upload** (swap onto another reference face image)
* **Processing Architecture:**
  * *For Pictures / Keyframes:* Send the user's snapshot and style preset to an image-to-image / face-swap API (e.g., Replicate InstantID / InsightFace, Fal.ai, or Gemini image editing endpoint).
  * *For Live Video:* Use client-side face mesh / AR overlays (MediaPipe Face Landmarker / Three.js / TensorFlow.js) for real-time cartoon masks and accessories (Santa hat, reindeer antlers, beard) **OR** run an async server-side video face-swap job (e.g., Replicate / Runway / HeyGen API) with a clear progress indicator.

## 3. Recommended Tech Stack & Deployment
* **Frontend:** React (or Next.js / Vite) + Tailwind CSS for a clean, festive, responsive UI.
* **Client-Side Media Processing:**
  * `MediaRecorder` API (audio & video recording)
  * `@mediapipe/tasks-vision` (selfie segmentation & face landmark tracking for instant filters)
  * `ffmpeg.wasm` or HTML5 `<canvas>` + `captureStream()` (client-side compositing of background + segmented video + audio + snow particles into a downloadable video)
* **Backend / Serverless API (Optional for AI Face Swap & BG Gen):** Cloudflare Pages Functions / Workers or a lightweight FastAPI/Node endpoint to keep API keys secure and proxy requests to image/video AI models.
* **Hosting:** Cloudflare Pages (`*.pages.dev`) for fast static/edge deployment.

## 4. UI / UX Design Guidelines
* **Festive Visual Theme:** Warm Christmas palette—deep forest green (`#163a2b`), cranberry red (`#b22234`), warm gold (`#d4af37`), and snowy off-white (`#faf7f2`). Subtle CSS falling-snow animation in the background.
* **Step-by-Step Creation Studio (Wizard Flow):**
  1. **Choose Mode:** Picture Card or Greeting Video.
  2. **Pick Background:** Upload your own or pick a suggested Christmas scene.
  3. **Capture & Voice:** Record selfie video / snap photo + record or upload your voice.
  4. **Transform Face:** Pick a face filter (Original, 3D Cartoon, Anime, Santa, Elf, or Custom Face Swap).
  5. **Decorate & Export:** Add greeting text, toggle snow/lights overlay & BGM, preview final output, and download/share.
* **Live Preview Canvas:** Keep a central preview canvas always visible on desktop (sticky top on mobile) so users immediately see their background, overlays, and camera feed.

## 5. Implementation Instructions for the AI Agent
1. **Scaffold the Project:** Create a clean Vite + React + Tailwind CSS project structure with modular components (`BackgroundPicker`, `MediaRecorderPanel`, `FaceTransformSelector`, `PreviewCanvas`, `ExportModal`).
2. **Build Client-Side First:** Ensure the entire app works immediately in the browser **without requiring paid API keys** by providing:
   * Built-in SVG/canvas-rendered or curated suggested Christmas backgrounds.
   * Working webcam selfie capture, microphone voice recording, and file uploads.
   * Instant client-side face filter mode (AR cartoon/holiday mask overlays + CSS/Canvas stylized rendering) so the user can test right away.
   * Working export for both PNG (picture) and WebM/MP4 (video).
3. **Wire Modular AI Adapter Hooks:** Create a clean `src/services/aiService.ts` interface with environment variable placeholders (`VITE_FACE_SWAP_API_URL`, `VITE_IMAGE_GEN_API_URL`) so real AI face-swap (e.g., Replicate/InsightFace) and AI background generation can be plugged in seamlessly.
4. **Error Handling & Permissions:** Gracefully handle denied camera/microphone permissions with clear prompts and automatic fallback to file upload.
5. **Performance & Mobile Readiness:** Ensure video recording compresses cleanly, canvas animations run smoothly at 30fps, and controls are touch-friendly for mobile phones.

## 6. Acceptance Criteria
* [ ] User can toggle between **Picture Mode** and **Video Mode**.
* [ ] User can either upload a background picture or pick from at least 5 suggested Christmas backgrounds.
* [ ] User can upload an audio file OR record their own voice live in the browser.
* [ ] User can record a selfie video live (with countdown and preview) OR upload a video/photo.
* [ ] User can apply a **face transformation** (including at least a Cartoon face option) with both an instant browser fallback and a pluggable AI API hook.
* [ ] User can preview the combined result (background + subject + face filter + audio + greeting text + festive effects).
* [ ] User can download the final Christmas image or video directly from the browser.
