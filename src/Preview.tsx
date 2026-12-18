import { useState, useRef, useLayoutEffect, type CSSProperties } from 'react'
import { Minus, Plus, ArrowLeftRight, ScanEye } from 'lucide-react'
import { planned, type Layout, type Sheet } from './model'
import { fontStack, ink, type Plan } from './pages'

const px = 96 / 25.4
const mm = (n: number) => n + 'mm'
type Props = {
  sheet: Sheet
  l: Layout
  p: Plan | null
  custom?: { pages: React.ReactNode[]; notice: string }
  error: string
  resize?: (index: number, value: number) => void
}
export function Preview({ custom, sheet, l, p, error, resize }: Props) {
  const frame = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(0.7)
  const [zoom, setZoom] = useState<number>()
  const scale = zoom ?? fit
  useLayoutEffect(() => {
    const observer = new ResizeObserver(
      ([
        {
          contentRect: { width },
        },
      ]) => {
        if (width) setFit(width / (297 * px))
      },
    )
    observer.observe(frame.current!)
    return () => observer.disconnect()
  }, [])
  const controls = (i: number) =>
    resize &&
    p && (
      <span
        className="grip"
        role="slider"
        tabIndex={0}
        aria-label={'Ширина: ' + (i ? p.cols[i - 1].label : l.left)}
        aria-valuenow={p.sizes[i]}
        aria-valuemin={i ? 18 : 55}
        aria-valuemax={i ? 45 : 155}
        onKeyDown={(e) => {
          if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
            e.preventDefault()
            resize(i, p.sizes[i] + (e.key === 'ArrowLeft' ? -1 : 1))
          }
        }}
        onPointerDown={(e) => {
          const start = e.clientX,
            handle = e.currentTarget
          handle.setPointerCapture(e.pointerId)
          handle.onpointermove = (ev) =>
            resize(i, Math.round(p.sizes[i] + (ev.clientX - start) / scale / px))
          handle.onlostpointercapture = () => {
            handle.onpointermove = null
          }
        }}
      />
    )
  return (
    <main className="preview">
      <div className="tools">
        <strong>
          <ScanEye />
          Предпросмотр
        </strong>
        <span className="pill">А4</span>
        <div className="zoom">
          <button aria-label="Уменьшить" onClick={() => setZoom(Math.max(0.2, scale - 0.1))}>
            <Minus />
          </button>
          <output>{Math.round(scale * 100)}%</output>
          <button aria-label="Увеличить" onClick={() => setZoom(Math.min(3, scale + 0.1))}>
            <Plus />
          </button>
        </div>
        <button className={zoom ? '' : 'fitted'} onClick={() => setZoom(undefined)}>
          <ArrowLeftRight />
          По ширине
        </button>
      </div>
      <div className="canvas" ref={frame}>
        {error && <p role="alert">{error}</p>}
        {custom?.notice && <div className="notice photo-notice">{custom.notice}</div>}
        {custom?.pages.map((page, index) => (
          <div
            className="surface"
            key={index}
            style={{ width: 297 * px * scale, height: 210 * px * scale }}
          >
            <article className="paper" style={{ transform: 'scale(' + scale + ')' }}>
              {page}
            </article>
          </div>
        ))}
        {p?.pages.map((page, index) => (
          <div
            className="surface"
            key={index}
            style={{ width: 297 * px * scale, height: 210 * px * scale }}
          >
            <article
              className="paper"
              style={
                {
                  transform: 'scale(' + scale + ')',
                  padding: mm(l.margin),
                  fontFamily: fontStack(l.font),
                  fontSize: l.size + 'pt',
                  lineHeight: mm(p.line),
                  '--main': l.primary,
                  '--accent': l.accent,
                  '--grid': mm(l.weight / 10) + ' solid ' + l.line,
                  '--ink': ink(l.primary),
                } as CSSProperties
              }
            >
              <div
                className="letterhead"
                style={{
                  height: mm(p.headH),
                  fontFamily: fontStack(l.headFont),
                  flexDirection:
                    l.position === 'По центру' ? 'column' : l.position === 'Справа' ? 'row-reverse' : 'row',
                  borderTop: l.style === 'С полосой' ? '2mm solid var(--main)' : '',
                  borderBottom: l.style === 'С разделителем' ? '.6mm solid var(--main)' : '',
                }}
              >
                {l.logo && (
                  <img
                    alt="Логотип"
                    src={l.logo}
                    style={{ width: mm(l.logoSize), height: mm(l.logoSize) }}
                  />
                )}
                <div
                  style={{
                    textAlign: !l.logo || l.position === 'По центру' ? 'center' : 'left',
                    flex: l.position === 'По центру' ? undefined : 1,
                  }}
                >
                  {p.head.map((t, i) => (
                    <div
                      key={i}
                      style={{
                        fontSize: t.size + 'pt',
                        fontWeight: t.bold ? 700 : 400,
                        lineHeight: mm(t.line),
                      }}
                    >
                      {t.lines.join('\n')}
                    </div>
                  ))}
                </div>
              </div>
              <div className="meta" style={{ height: mm(p.metaH) }}>
                {p.meta.map((group, i) => (
                  <div key={i}>
                    {group.map((f, j) => (
                      <div className="field" key={j} style={{ height: mm(f.height) }}>
                        {f.lines.length > 1 ? (
                          f.lines.join('\n')
                        ) : (
                          <>
                            <b>{f.label}</b>
                            {f.value}
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
              <table>
                <colgroup>
                  {p.sizes.map((w, i) => (
                    <col key={i} style={{ width: mm(w) }} />
                  ))}
                  {page.days.map((d) => (
                    <col key={d} style={{ width: mm(p.dayWidth) }} />
                  ))}
                </colgroup>
                <thead>
                  <tr style={{ height: mm(p.th) }}>
                    {p.titles.map((t, i) => (
                      <th key={i}>
                        {t.join('\n')}
                        {controls(i)}
                      </th>
                    ))}
                    {page.dates.map((date, i) => (
                      <th key={i}>
                        {date.label}
                        <br />
                        <span>{date.weekday}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {page.bands.map(({ row, cells, height, offset }, i) => (
                    <tr key={i} style={{ height: mm(height) }}>
                      {cells.map((cell, j) => (
                        <td key={j}>{cell.join('\n')}</td>
                      ))}
                      {page.days.map((day) => {
                        const active = row && !offset && planned(sheet, row, day)
                        return (
                          <td key={day} className={active ? 'plan' : ''}>
                            {active && (
                              <div
                                className="checks"
                                style={{
                                  gridTemplateColumns:
                                    'repeat(' + Math.min(p.perLine, row.times) + ',4.5mm)',
                                }}
                              >
                                {Array.from({ length: row.times }, (_, k) => (
                                  <i key={k} />
                                ))}
                              </div>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div
                className="foot"
                style={{
                  height: mm(p.footH),
                  bottom: mm(l.margin),
                  left: mm(l.margin),
                  right: mm(l.margin),
                }}
              >
                <span>{p.contact.join('\n')}</span>
                <span>
                  {page.years} · {index + 1} / {p.pages.length}
                </span>
              </div>
            </article>
          </div>
        ))}
      </div>
    </main>
  )
}
