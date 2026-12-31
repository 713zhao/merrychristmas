// Lazy-loaded MediaPipe tasks: selfie segmentation (background removal) and face
// landmarks (AR filter placement). Everything runs on-device in the browser.

import type { FaceLandmarker, ImageSegmenter, NormalizedLandmark } from '@mediapipe/tasks-vision'
import { useStore } from '../store'

const WASM_BASE = `${import.meta.env.BASE_URL}mediapipe/wasm`
// Bundled copies (Apache-2.0, from storage.googleapis.com/mediapipe-models) so the iPhone app works offline
const SEGMENTER_MODEL = `${import.meta.env.BASE_URL}models/selfie_segmenter.tflite`
const FACE_MODEL = `${import.meta.env.BASE_URL}models/face_landmarker.task`

export type Landmarks = NormalizedLandmark[]

interface Tasks {
  segmenter: ImageSegmenter
  faceVideo: FaceLandmarker
  faceImage: FaceLandmarker
}

let tasks: Tasks | null = null
let loading: Promise<Tasks | null> | null = null
let lastTs = 0

/** MediaPipe VIDEO mode needs strictly increasing timestamps. */
function nextTs() {
  lastTs = Math.max(performance.now(), lastTs + 1)
  return lastTs
}

export function visionReady() {
  return tasks
}

export function ensureVision(): Promise<Tasks | null> {
  if (tasks) return Promise.resolve(tasks)
  if (loading) return loading
  useStore.getState().set({ visionStatus: 'loading', visionError: null })
  loading = (async () => {
    try {
      const vision = await import('@mediapipe/tasks-vision')
      const fileset = await vision.FilesetResolver.forVisionTasks(WASM_BASE)
      const make = async <T>(fn: (delegate: 'GPU' | 'CPU') => Promise<T>) => {
        try {
          return await fn('GPU')
        } catch (e) {
          console.warn('[vision] GPU delegate failed, falling back to CPU', e)
          return fn('CPU')
        }
      }
      const [segmenter, faceVideo, faceImage] = await Promise.all([
        make((delegate) =>
          vision.ImageSegmenter.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: SEGMENTER_MODEL, delegate },
            runningMode: 'VIDEO',
            outputCategoryMask: false,
            outputConfidenceMasks: true,
          }),
        ),
        make((delegate) =>
          vision.FaceLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: FACE_MODEL, delegate },
            runningMode: 'VIDEO',
            numFaces: 4,
          }),
        ),
        make((delegate) =>
          vision.FaceLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: FACE_MODEL, delegate },
            runningMode: 'IMAGE',
            numFaces: 4,
          }),
        ),
      ])
      tasks = { segmenter, faceVideo, faceImage }
      useStore.getState().set({ visionStatus: 'ready' })
      return tasks
    } catch (e) {
      console.error('[vision] failed to load', e)
      useStore.getState().set({
        visionStatus: 'error',
        visionError: 'Could not load the on-device AI models (check your connection). Filters will be limited.',
      })
      loading = null
      return null
    }
  })()
  return loading
}

/** Writes the person-confidence mask into `out` as alpha. Returns false if unavailable. */
export function segmentInto(source: HTMLCanvasElement, out: HTMLCanvasElement): boolean {
  if (!tasks) return false
  let ok = false
  try {
    tasks.segmenter.segmentForVideo(source, nextTs(), (result) => {
      const masks = result.confidenceMasks
      if (!masks || masks.length === 0) return
      // Single-class selfie model: mask 0 is the person. Multi-class models: 0 is background.
      const invert = masks.length > 1
      const m = masks[0]
      const data = m.getAsFloat32Array()
      const w = m.width
      const h = m.height
      if (out.width !== w || out.height !== h) {
        out.width = w
        out.height = h
      }
      const ctx = out.getContext('2d')!
      const img = ctx.createImageData(w, h)
      const px = img.data
      let covered = 0
      for (let i = 0, j = 3; i < data.length; i++, j += 4) {
        let v = invert ? 1 - data[i] : data[i]
        // soften the threshold for a clean but feathered edge
        v = (v - 0.25) / 0.5
        px[j] = v <= 0 ? 0 : v >= 1 ? 255 : v * 255
        if (v > 0.5) covered++
      }
      ctx.putImageData(img, 0, 0)
      // No person found (e.g. a pet, an object, or bad lighting): report failure so the
      // caller shows the unmasked frame instead of an invisible subject.
      ok = covered / data.length > 0.015
    })
  } catch (e) {
    console.warn('[vision] segmentation failed', e)
  }
  return ok
}

export function detectFaces(source: HTMLCanvasElement | HTMLImageElement, isStatic: boolean): Landmarks[] {
  if (!tasks) return []
  try {
    const res = isStatic ? tasks.faceImage.detect(source) : tasks.faceVideo.detectForVideo(source, nextTs())
    return res.faceLandmarks ?? []
  } catch (e) {
    console.warn('[vision] face detection failed', e)
    return []
  }
}

let warming: Promise<void> | null = null
/**
 * Loads the face model and runs it once in the background (its first run is
 * the slow one). Call it early, e.g. when a screen that needs faces opens.
 */
export function warmUpFaces(): Promise<void> {
  warming ??= ensureVision()
    .then((t) => {
      if (!t) return
      const c = document.createElement('canvas')
      c.width = c.height = 64
      c.getContext('2d')!.fillRect(0, 0, 64, 64)
      detectFaces(c, true)
      // the person cut-out's first run is slow too
      segmentInto(c, document.createElement('canvas'))
    })
    .catch(() => {
      warming = null
    })
  return warming
}
