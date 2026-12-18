import { Copy, Trash2, RotateCcw, Pencil, Plus, Upload } from 'lucide-react'
import { basic, isLeft, fonts, labels, columnNames, type Layout, type Settings } from './model'
import { logo } from './storage'
import { Arrows } from './Controls'
import { widths } from './pages'
import { useState } from 'react'

function NumberBox({
  value,
  min,
  max,
  on,
}: {
  value: number
  min: number
  max: number
  on: (n: number) => void
}) {
  const [temp, set] = useState<string>()
  return (
    <input
      type="number"
      min={min}
      max={max}
      value={temp ?? value}
      onChange={(e) => {
        const v = e.target.value
        if (!v || !e.target.validity.valid) set(v)
        else {
          set(undefined)
          on(Number(v))
        }
      }}
      onBlur={() => set(undefined)}
    />
  )
}
export function Design({
  l,
  data,
  change,
  select,
  manage,
  detached,
}: {
  l: Layout
  data: Settings
  change: (p: Partial<Layout>) => void
  select: (id: string) => void
  manage: (action: string) => void
  detached: boolean
}) {
  function text(k: 'heading' | 'left' | 'clinic' | 'info' | 'contact', label: string) {
    return (
      <label>
        {label}
        <input
          maxLength={k === 'contact' || k === 'info' ? 140 : 70}
          value={l[k]}
          onChange={(e) => change({ [k]: e.target.value })}
        />
      </label>
    )
  }
  function choice(
    k: 'style' | 'position' | 'font' | 'headFont',
    label: string,
    options: readonly string[],
  ) {
    return (
      <label>
        {label}
        <select value={l[k]} onChange={(e) => change({ [k]: e.target.value })}>
          {options.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
    )
  }
  function num(
    k: 'headSize' | 'size' | 'logoSize' | 'weight' | 'height' | 'margin' | 'width',
    label: string,
    min: number,
    max: number,
  ) {
    return (
      <label>
        {label}
        <NumberBox
          value={k === 'width' ? widths(l)[0] : l[k]}
          min={min}
          max={max}
          on={(n) => change({ [k]: n })}
        />
      </label>
    )
  }
  return (
    <>
      <h2>Макет бланка</h2>
      <div className="row">
        <select aria-label="Макет" value={detached ? '' : l.id} onChange={(e) => select(e.target.value)}>
          {detached && <option value="">Копия листа</option>}
          {data.layouts.map((a) => (
            <option value={a.id} key={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <button title="Создать макет" onClick={() => manage('Создать макет')}>
          <Plus />
        </button>
        <button title="Переименовать" disabled={detached} onClick={() => manage('Переименовать')}>
          <Pencil />
        </button>
        <button title="Копировать макет" onClick={() => manage('Копировать макет')}>
          <Copy />
        </button>
        <button
          title="Удалить макет"
          disabled={detached || data.layouts.length === 1}
          onClick={() => manage('Удалить макет')}
        >
          <Trash2 />
        </button>
      </div>
      <div className="between">
        <small>{detached ? 'Изменения только в копии' : 'Сохраняется автоматически'}</small>
        <button
          className="link"
          onClick={() => {
            if (confirm('Вернуть базовое оформление?')) change(basic(l.name, l.id))
          }}
        >
          <RotateCcw />
          Сбросить
        </button>
      </div>
      <details open>
        <summary>Шапка и контакты</summary>
        {text('heading', 'Заголовок листа')}
        {text('clinic', 'Название клиники')}
        {text('info', 'Реквизиты')}
        {text('contact', 'Контакты внизу листа')}
        {choice('style', 'Компоновка', ['Компактная', 'С полосой', 'С разделителем'])}
        <div className="row">
          {l.logo && (
            <img width="38" height="38" style={{ objectFit: 'contain' }} src={l.logo} alt="Логотип" />
          )}
          <label className="upload">
            <Upload />
            {l.logo ? 'Заменить логотип' : 'Загрузить логотип'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file)
                  try {
                    change({ logo: await logo(file) })
                  } catch {
                    alert('Выберите изображение PNG, JPEG или WebP до 10 МБ')
                  }
              }}
            />
          </label>
          {l.logo && (
            <button title="Убрать логотип" onClick={() => change({ logo: '' })}>
              <Trash2 />
            </button>
          )}
        </div>
        {l.logo && (
          <div className="pair">
            {num('logoSize', 'Размер, мм', 10, 32)}
            {choice('position', 'Положение', ['Слева', 'Справа', 'По центру'])}
          </div>
        )}
      </details>
      <details>
        <summary>Поля листа</summary>
        <p className="hint">Отметьте видимые поля. Порядок меняется внутри каждой стороны бланка.</p>
        {[true, false].map((left) => {
          const side = l.fields.filter((f) => isLeft(f.key) === left)
          return (
            <div key={String(left)}>
              <b>{left ? 'Слева' : 'Справа'}</b>
              {side.map((f, i) => {
                const update = (patch: Partial<typeof f>) =>
                  change({ fields: l.fields.map((a) => (a === f ? { ...f, ...patch } : a)) })
                return (
                  <div className="row" key={f.key}>
                    <input
                      type="checkbox"
                      aria-label={'Показывать: ' + labels[f.key]}
                      checked={f.show}
                      onChange={() => update({ show: !f.show })}
                    />
                    <input
                      aria-label={labels[f.key]}
                      maxLength={70}
                      value={f.label}
                      onChange={(e) => update({ label: e.target.value })}
                    />
                    <Arrows
                      items={side}
                      i={i}
                      change={(ordered) =>
                        change({ fields: [...ordered, ...l.fields.filter((f) => isLeft(f.key) !== left)] })
                      }
                    />
                  </div>
                )
              })}
            </div>
          )
        })}
      </details>
      <details>
        <summary>Таблица и ширина колонок</summary>
        <label>
          Пустые строки после назначений
          <NumberBox min={0} max={30} value={l.blankRows ?? 3} on={(blankRows) => change({ blankRows })} />
        </label>
        <label className="row">
          <input
            type="checkbox"
            checked={l.signatureLine !== false}
            onChange={(e) => change({ signatureLine: e.target.checked })}
          />
          Подпись при отмене
        </label>
        {text('left', 'Заголовок левой колонки')}
        {num('width', 'Ширина назначений, мм', 55, 155)}
        <p className="hint">
          Тяните разделители на листе или задайте ширину в мм. Снятые колонки входят в текст назначения.
          Ширина ограничена местом для дней.
        </p>
        {l.columns.map((c, i) => {
          const update = (patch: Partial<typeof c>) =>
            change({ columns: l.columns.map((a) => (a === c ? { ...c, ...patch } : a)) })
          return (
            <div className="row" key={c.key}>
              <input
                type="checkbox"
                aria-label={'Отдельно: ' + columnNames[c.key]}
                checked={c.show}
                onChange={() => update({ show: !c.show })}
              />
              <input
                aria-label={columnNames[c.key]}
                maxLength={70}
                value={c.label}
                onChange={(e) => update({ label: e.target.value })}
              />
              <label title={'Ширина: ' + columnNames[c.key]}>
                <NumberBox min={18} max={45} value={c.width} on={(width) => update({ width })} />
              </label>
              <Arrows items={l.columns} i={i} change={(columns) => change({ columns })} />
            </div>
          )
        })}
      </details>
      <details>
        <summary>Шрифты и размеры</summary>
        <div className="pair">
          {choice('headFont', 'Шапка', fonts)}
          {num('headSize', 'Заголовок, пт', 14, 26)}
        </div>
        <div className="pair">
          {choice('font', 'Текст', fonts)}
          {num('size', 'Размер, пт', 8, 13)}
        </div>
      </details>
      <details>
        <summary>Цвета и плотность</summary>
        <div className="pair">
          {(['primary', 'accent', 'line'] as const).map((k, i) => (
            <label key={k}>
              {['Фирменный', 'Плановые дни', 'Линии'][i]}
              <input type="color" value={l[k]} onChange={(e) => change({ [k]: e.target.value })} />
            </label>
          ))}
          {num('weight', 'Толщина, 0,1 мм', 1, 6)}
          {num('height', 'Высота строк, мм', 8, 20)}
          {num('margin', 'Поля, мм', 6, 18)}
        </div>
      </details>
    </>
  )
}
