import { straighten, canvas, W, H } from './rectify'
import { grid } from './grid'
import { fields, header } from './read'
import type { Form } from './types'

export async function scan(file: File): Promise<Form> {
  const { xs, ys, image, mask } = grid(await straighten(file))
  const printed = header({ xs, ys }, mask, image)
  const ctx = canvas(W, H)
  ctx.putImageData(image, 0, 0)
  const src = ctx.canvas.toDataURL('image/jpeg', 0.96)
  const decoded = new Image()
  decoded.src = src
  await decoded.decode()
  return { xs, ys, src, printed, fields: fields(mask, ys[0]) }
}
