import {
  AlignmentType,
  BorderStyle,
  Document,
  HeightRule,
  ImageRun,
  LineRuleType,
  Packer,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  convertMillimetersToTwip as twip,
} from 'docx'
import { type Layout } from './model'
import { ink, type Plan } from './pages'

const hex = (s: string) => s.slice(1)
const width = (mm: number) => ({ size: twip(mm), type: WidthType.DXA })
const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const borders = (
  rule: typeof none | { style: typeof BorderStyle.SINGLE; size: number; color: string },
) => ({ top: rule, left: rule, right: rule, bottom: rule, insideHorizontal: rule, insideVertical: rule })
const row = (children: TableCell[], height: number, tableHeader = false) =>
  new TableRow({
    children,
    tableHeader,
    cantSplit: true,
    height: { value: twip(height), rule: HeightRule.ATLEAST },
  })
export async function docx(l: Layout, p: Plan) {
  const edge = {
    style: BorderStyle.SINGLE,
    size: Math.max(2, Math.round(l.weight * 2.27)),
    color: hex(l.line),
  }
  const blue = { ...edge, color: hex(l.primary) }
  const table = (sizes: number[], rows: TableRow[], grid = false) =>
    new Table({
      width: width(p.width),
      columnWidths: sizes.map((n) => twip(n)),
      layout: TableLayoutType.FIXED,
      rows,
      margins: { top: 0, bottom: 0, left: twip(0.8), right: twip(0.8) },
      borders: borders(grid ? edge : none),
    })
  function paragraph(
    lines: string[],
    center = false,
    bold = false,
    color = '#172940',
    size = l.size,
    line = p.line,
    font = l.font,
  ) {
    return new Paragraph({
      alignment: center ? AlignmentType.CENTER : AlignmentType.LEFT,
      spacing: { before: 0, after: 0, line: twip(line), lineRule: LineRuleType.EXACT },
      children: (lines.length ? lines : ['']).map(
        (text, i) => new TextRun({ text, font, size: size * 2, color: hex(color), bold, break: i ? 1 : 0 }),
      ),
    })
  }
  function cell(w: number, children: Paragraph[], fill?: string) {
    return new TableCell({
      width: width(w),
      verticalAlign: VerticalAlign.CENTER,
      children,
      shading: fill ? { fill: hex(fill) } : undefined,
    })
  }
  const margin = twip(l.margin)
  const img = new Image()
  if (l.logo) {
    img.src = l.logo
    await img.decode()
  }
  function letterhead() {
    const center = l.position === 'По центру' || !l.logo
    const sizes = [p.width]
    const parts = p.head
      .filter((t) => t.lines.length)
      .map((t) => paragraph(t.lines, center, t.bold, l.primary, t.size, t.line, l.headFont))
    let cells: TableCell[] = []
    if (l.logo) {
      const scale = ((l.logoSize - 1) * 96) / 25.4 / Math.max(img.width, img.height)
      const logo = new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 0 },
        children: [
          new ImageRun({
            type: 'png',
            data: Uint8Array.from(atob(l.logo.split(',')[1]), (s) => s.charCodeAt(0)),
            transformation: { width: img.width * scale, height: img.height * scale },
          }),
        ],
      })
      if (center) parts.unshift(logo)
      else {
        sizes[0] -= l.logoSize + 3
        sizes.push(l.logoSize + 3)
        cells = [cell(sizes[0], parts.length ? parts : [paragraph([])]), cell(sizes[1], [logo])]
        if (l.position === 'Слева') {
          cells.reverse()
          sizes.reverse()
        }
      }
    }
    if (!cells.length) cells = [cell(p.width, parts.length ? parts : [paragraph([])])]
    const line = l.style === 'Компактная' ? none : { ...blue, size: l.style === 'С полосой' ? 36 : 12 }
    return new Table({
      width: width(p.width),
      columnWidths: sizes.map((n) => twip(n)),
      layout: TableLayoutType.FIXED,
      rows: [row(cells, p.headH)],
      borders: { ...borders(none), [l.style === 'С полосой' ? 'top' : 'bottom']: line },
    })
  }
  const sizes = [...p.sizes, ...Array(p.count).fill(p.dayWidth)]
  // Adjacent Word tables may merge, inheriting the first table's borders.
  const separator = (extra = 0) =>
    new Paragraph({
      spacing: { before: 0, after: 0, line: 16 + twip(extra), lineRule: LineRuleType.EXACT },
    })
  const children: (Table | Paragraph)[] = []
  p.pages.forEach((page, index) => {
    if (index)
      children.push(
        new Paragraph({
          pageBreakBefore: true,
          spacing: { line: 10, lineRule: LineRuleType.EXACT, before: 0, after: 0 },
        }),
      )
    children.push(letterhead(), separator())
    const info = p.meta.map((group) =>
      cell(
        p.width / 2,
        group.length
          ? group.map(
              (f) =>
                new Paragraph({
                  spacing: {
                    line: twip(p.line),
                    lineRule: LineRuleType.EXACT,
                    before: twip(1.4),
                    after: twip(1),
                  },
                  border: { bottom: edge, between: edge },
                  children: [
                    new TextRun({ text: f.label, font: l.font, size: l.size * 2, bold: true }),
                    new TextRun({ text: f.value, font: l.font, size: l.size * 2 }),
                  ],
                }),
            )
          : [paragraph([])],
      ),
    )
    children.push(table([p.width / 2, p.width / 2], [row(info, p.metaH)]), separator())
    const titles = [...p.titles, ...page.dates.map((d) => [d.label, d.weekday])]
    const header = row(
      titles.map((t, i) => cell(sizes[i], [paragraph(t, i !== 0, true, ink(l.primary))], l.primary)),
      p.th,
      true,
    )
    const body = page.bands.map((b) => {
      const text = b.cells.map((lines, i) => cell(sizes[i], [paragraph(lines, i !== 0)]))
      const days = b.marks.map((lines) => {
        const marks = new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 0, line: twip(5), lineRule: LineRuleType.EXACT },
          children: lines.flatMap((line, i) => {
            const label = line[0]
            const prefix =
              label && label !== '____'
                ? [new TextRun({ text: label + ' ', font: 'Arial', size: 16, break: i ? 1 : 0 })]
                : []
            const text = label === '____' ? '______' : line.map(() => '□').join(' ')
            return [
              ...prefix,
              new TextRun({
                text,
                font: 'Arial',
                size: label === '____' ? 16 : 26,
                break: i && !prefix.length ? 1 : 0,
              }),
            ]
          }),
        })
        return cell(p.dayWidth, [marks], lines.length ? l.accent : undefined)
      })
      return row([...text, ...days], b.height)
    })
    const unused = Math.max(0, p.room - page.bands.reduce((s, b) => s + b.height, 0))
    children.push(table(sizes, [header, ...body], true), separator(unused))
    children.push(
      table(
        [p.width - 50, 50],
        [
          row(
            [
              cell(p.width - 50, [paragraph(p.contact)]),
              cell(50, [paragraph([page.years + '   ·   ' + (index + 1) + ' / ' + p.pages.length], true)]),
            ],
            p.footH,
          ),
        ],
      ),
    )
  })
  return Packer.toBlob(
    new Document({
      sections: [
        {
          properties: {
            page: {
              size: { width: twip(210), height: twip(297), orientation: PageOrientation.LANDSCAPE },
              margin: { top: margin, bottom: margin, left: margin, right: margin, header: 0, footer: 0 },
            },
          },
          children,
        },
      ],
    }),
  )
}
