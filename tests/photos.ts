import type { Page } from '@playwright/test'

// Draw test stationery in memory. Chrome's CSS compositor, independent of
// the importer, supplies the projective distortion, rotation and blur.
export const variants = [
  { days: 8, rows: 6, left: 86, wide: 710, step: 106, top: 378, width: 1610, ink: '#193b6d' },
  { days: 12, rows: 10, left: 118, wide: 516, step: 68, top: 351, width: 1520, ink: '#285549' },
  { days: 15, rows: 8, left: 65, wide: 590, step: 76, top: 455, width: 1640, ink: '#68375b' },
]
export type Defect =
  'blur' | 'glare' | 'crop' | 'missing' | 'occupied' | 'filled' | 'ambiguous' | 'dates' | 'rotated'
export async function photo(page: Page, index: number, angle = false, defect?: Defect) {
  await page.setViewportSize({ width: 2220, height: 1660 })
  await page.evaluate(
    ({ v, index, angle, defect }) => {
      const el = document.createElement('canvas')
      const w = (el.width = 1782),
        h = (el.height = 1260)
      const c = el.getContext('2d')!
      document.body.style.cssText =
        'margin:0;background:linear-gradient(143deg,#433528,#9c8463);display:grid;place-items:center;min-height:100vh;overflow:hidden'
      document.body.replaceChildren(el)
      el.style.transform =
        defect === 'crop'
          ? 'translateX(-315px)'
          : defect === 'rotated'
            ? 'rotate(180deg)'
            : angle
              ? 'perspective(2800px) rotateZ(' +
                [-5, 7, -8][index] +
                'deg) rotateY(' +
                [13, -14, 9][index] +
                'deg) rotateX(10deg)'
              : 'none'
      if (defect === 'blur') el.style.filter = 'blur(5px)'
      c.fillStyle = ['#fff', '#fbfaf5', '#f7fafb'][index]
      c.fillRect(0, 0, w, h)
      const { left: x, wide, top: y, rows, days, step, width, ink } = v
      const divider = x + wide,
        right = x + width,
        day = (width - wide) / days,
        bottom = y + step * (rows + 1)
      c.strokeStyle = ink
      c.fillStyle = ink
      function line(x: number, y: number, a: number, b: number) {
        c.beginPath()
        c.moveTo(x, y)
        c.lineTo(a, b)
        c.stroke()
      }
      c.lineWidth = 2.5
      c.font = 'bold 46px Arial'
      if (!index) c.fillRect(x, 48, 76, 76)
      else if (index === 1) {
        c.beginPath()
        c.arc(x + 45, 82, 40, 0, 7)
        c.fill()
      } else {
        c.fillRect(x, 55, 650, 9)
        c.fillRect(x, 140, 650, 9)
      }
      c.fillText('БЛАНК ' + (index + 1), index === 2 ? x : x + 110, 111)
      c.font = 'bold 36px Georgia'
      c.fillText('Лист назначений', 1020, 110)
      c.font = '22px Arial'
      c.fillText('Тест печати ' + (index + 1), x, 1206)
      if (index !== 2) {
        for (const [name, l, t, start, end] of [
          ['Дата:', x, y - 124, x + 85, 700],
          ['ФИО пациента:', 900, y - 124, 1080, right],
          ['№ карты:', 900, y - 58, 1020, right],
        ] as const) {
          c.fillText(name, l, t - 5)
          line(start, t, end, t)
        }
      } else {
        c.fillText('Отделение', x, y - 85)
        line(x + 137, y - 80, 890, y - 80)
      }
      if (defect === 'occupied') c.fillText('Тест', 1100, y - 129)
      if (defect === 'missing') return
      c.lineWidth = [2, 3, 1.6][index]
      for (let i = 0; i <= rows + 1; i++) line(x, y + i * step, right, y + i * step)
      line(x, y, x, bottom)
      c.fillText('Назначения', x + 18, y + step * 0.6)
      for (let i = 0; i <= days; i++) {
        line(divider + i * day, y, divider + i * day, bottom)
        if (i !== days && (defect === 'dates' || defect === 'ambiguous')) {
          c.textAlign = 'center'
          c.fillText(
            defect === 'dates' ? String(i + 1).padStart(2, '0') + '.03' : String(i + 1),
            divider + (i + 0.5) * day,
            y + step * 0.57,
          )
        }
      }
      if (defect === 'glare') {
        const cx = divider + day * 2,
          cy = y + 3 * step
        const gradient = c.createRadialGradient(cx, cy, 90, cx, cy, 162)
        gradient.addColorStop(0, 'white')
        gradient.addColorStop(1, 'transparent')
        c.fillStyle = gradient
        c.fillRect(cx - 165, cy - 165, 330, 330)
      }
      if (defect === 'filled') c.fillText('Тест', x + 35, y + step * 1.6)
    },
    { v: variants[index], index, angle, defect },
  )
  return page.screenshot({ type: 'jpeg', quality: 92 })
}
