// The single render function used by the live preview, PNG export and video export.

import type { Effects, FaceCharacter, FaceStyle, GreetingText, Sticker, SubjectTransform } from '../types'
import { getScene, sceneStatic } from './backgrounds'
import { drawCover, ph, roundRect, type Ctx } from './draw'
import { drawFaceAccessories, faceGeom, sampleSkin, type FacePatch, type Rect } from './faceFilters'
import { drawFrame, drawGreeting, drawLights, drawSnow, drawSparkles, drawStickers } from './overlays'
import type { ProcessedSubject } from './subject'
import { drawQrBadge } from './qrBadge'

export type BgSource = { kind: 'scene'; id: string } | { kind: 'image'; img: HTMLImageElement | null }

export interface RenderSettings {
  transform: SubjectTransform
  faceStyle: FaceStyle
  faceCharacter: FaceCharacter
  text: GreetingText
  effects: Effects
  stickers: Sticker[]
}

export interface RenderInputs {
  bg: BgSource
  subject: (ProcessedSubject & { mirror: boolean }) | null
  t: number
  /** 0..1 loudness of the voice track, used to animate still photos in video mode */
  audioLevel?: number
  animateStill?: boolean
  facePatch: FacePatch | null
  showPlaceholder?: boolean
}

/**
 * Where the subject is drawn. Cut-outs keep their full height (transparent sides may
 * overflow), but a framed photo card is also limited by width so landscape clips fit.
 */
export function subjectRect(W: number, H: number, tr: SubjectTransform, sw: number, sh: number, fitWidth = false): Rect {
  let h = tr.scale * H
  let w = h * (sw / sh)
  const maxW = W * 0.88 * (tr.scale / 0.66)
  if (fitWidth && w > maxW) {
    w = maxW
    h = w / (sw / sh)
  }
  return { x: tr.x * W - w / 2, y: tr.y * H - h / 2, w, h }
}

export function renderFrame(ctx: Ctx, W: number, H: number, s: RenderSettings, inp: RenderInputs): Rect | null {
  const u = W / 1080
  const { t } = inp
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'

  // 1. background
  if (inp.bg.kind === 'scene') {
    const scene = getScene(inp.bg.id)
    ctx.drawImage(sceneStatic(scene, W, H), 0, 0)
    scene.drawDynamic?.(ctx, W, H, t)
  } else {
    ctx.fillStyle = '#163a2b'
    ctx.fillRect(0, 0, W, H)
    if (inp.bg.img?.complete && inp.bg.img.naturalWidth) drawCover(ctx, inp.bg.img, W, H, inp.bg.img.naturalWidth, inp.bg.img.naturalHeight)
  }

  // 2. subject
  let rect: Rect | null = null
  const subj = inp.subject
  if (subj) {
    rect = subjectRect(W, H, s.transform, subj.width, subj.height, !subj.masked)
    if (inp.animateStill) {
      const lvl = inp.audioLevel ?? 0
      const k = 1 + lvl * 0.06 + Math.sin(ph(t, 1.6)) * 0.01
      const cx = rect.x + rect.w / 2
      const by = rect.y + rect.h
      rect = { w: rect.w * k, h: rect.h * k, x: cx - (rect.w * k) / 2, y: by - rect.h * k - Math.abs(Math.sin(ph(t, 2.2))) * 8 * u - lvl * 18 * u }
    }
    ctx.save()
    if (subj.mirror) {
      ctx.translate(rect.x + rect.w, rect.y)
      ctx.scale(-1, 1)
    } else ctx.translate(rect.x, rect.y)
    if (subj.masked) {
      ctx.shadowColor = 'rgba(255,236,180,0.55)'
      ctx.shadowBlur = 28 * u
      ctx.drawImage(subj.canvas, 0, 0, rect.w, rect.h)
    } else {
      // photo-card look when the background is not removed
      const pad = 14 * u
      ctx.shadowColor = 'rgba(0,0,0,0.45)'
      ctx.shadowBlur = 30 * u
      ctx.fillStyle = '#faf7f2'
      roundRect(ctx, -pad, -pad, rect.w + pad * 2, rect.h + pad * 2, 28 * u)
      ctx.fill()
      ctx.shadowColor = 'transparent'
      roundRect(ctx, 0, 0, rect.w, rect.h, 18 * u)
      ctx.clip()
      ctx.drawImage(subj.canvas, 0, 0, rect.w, rect.h)
    }
    ctx.restore()

    if (subj.faces.length && (s.faceCharacter !== 'none' || s.faceStyle === 'anime')) {
      const skin = s.faceCharacter === 'elf' ? sampleSkin(subj.raw, subj.faces[0]) : ''
      ctx.save()
      if (!subj.masked) {
        roundRect(ctx, rect.x - 14 * u, rect.y - 14 * u, rect.w + 28 * u, rect.h + 28 * u, 28 * u)
        ctx.clip()
      }
      for (const lm of subj.faces) {
        drawFaceAccessories(ctx, faceGeom(lm, rect, subj.mirror), s.faceCharacter, s.faceStyle, t, skin, inp.facePatch)
      }
      ctx.restore()
    }
  } else if (inp.showPlaceholder) {
    drawPlaceholder(ctx, W, H, s.transform)
  }

  // 3. overlays
  if (s.effects.snow) drawSnow(ctx, W, H, t)
  if (s.effects.sparkles) drawSparkles(ctx, W, H, t)
  drawFrame(ctx, W, H, s.effects.frame)
  if (s.effects.lights) drawLights(ctx, W, H, t)
  drawStickers(ctx, W, H, s.stickers)
  if (s.effects.qr) drawQrBadge(ctx, W, H, { textAtTop: s.text.position === 'top', framed: s.effects.frame !== 'none', lights: s.effects.lights })
  drawGreeting(ctx, W, H, s.text, s.effects.lights)
  ctx.restore()
  return rect
}

function drawPlaceholder(ctx: Ctx, W: number, H: number, tr: SubjectTransform) {
  const u = W / 1080
  const h = tr.scale * H * 0.8
  const cx = tr.x * W
  const cy = tr.y * H
  ctx.save()
  ctx.globalAlpha = 0.55
  ctx.setLineDash([18 * u, 14 * u])
  ctx.lineWidth = 6 * u
  ctx.strokeStyle = '#faf7f2'
  ctx.fillStyle = 'rgba(250,247,242,0.12)'
  ctx.beginPath()
  ctx.arc(cx, cy - h * 0.22, h * 0.16, 0, Math.PI * 2)
  ctx.fill(); ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(cx - h * 0.34, cy + h * 0.42)
  ctx.quadraticCurveTo(cx - h * 0.32, cy, cx, cy - h * 0.02)
  ctx.quadraticCurveTo(cx + h * 0.32, cy, cx + h * 0.34, cy + h * 0.42)
  ctx.closePath()
  ctx.fill(); ctx.stroke()
  ctx.setLineDash([])
  ctx.globalAlpha = 0.9
  ctx.fillStyle = '#faf7f2'
  ctx.font = `600 ${40 * u}px Fredoka, sans-serif`
  ctx.textAlign = 'center'
  ctx.fillText('Your selfie goes here', cx, cy + h * 0.55)
  ctx.restore()
}
