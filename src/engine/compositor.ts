// The single render entry point used by the live preview, PNG, GIF and video export.
// The look itself comes from the chosen animation template (templates.ts).

import type { Ctx } from './draw'
import type { Rect } from './faceFilters'
import type { RenderInputs, RenderSettings } from './layers'
import { renderTemplate } from './templates'
import { setTheme } from './theme'

export { subjectRect } from './layers'
export type { AudioFeatures, BgSource, RenderInputs, RenderSettings, Timeline } from './layers'

export function renderFrame(ctx: Ctx, W: number, H: number, s: RenderSettings, inp: RenderInputs): Rect | null {
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.filter = 'none'
  setTheme(s.theme)
  const rect = renderTemplate(ctx, W, H, s, inp)
  ctx.restore()
  return rect
}
