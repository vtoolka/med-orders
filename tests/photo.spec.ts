import { test, expect, type Page } from '@playwright/test'
import { photo, variants, type Defect } from './photos'

const flag = 'Импорт бланка с фото (эксперимент)'
const file = 'Выбрать готовое фото'
const label = (p: Page, name: string) => p.getByLabel(name, { exact: true })
const click = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).click()
const tab = (p: Page, name: string) => p.locator('nav').getByText(name, { exact: true }).click()
async function setup(page: Page) {
  await page.goto('./')
  await tab(page, 'Оформление')
  await expect(label(page, flag)).not.toBeChecked()
  await expect(label(page, file)).toHaveCount(0)
  await label(page, flag).check()
}
async function upload(page: Page, index: number, angled = false, defect?: Defect) {
  const source = await page.context().newPage()
  const buffer = await photo(source, index, angled, defect)
  await source.close()
  await label(page, file).setInputFiles({ name: 'sample.jpg', mimeType: 'image/jpeg', buffer })
}
async function row(page: Page, name: string, days: string) {
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Название').fill(name)
  await dialog.getByLabel('Путь введения').fill('Способ А')
  await dialog.getByLabel('Кратность в день').fill('2')
  await dialog.getByLabel('Курс в днях').fill(days)
  await dialog.getByText('Сохранить', { exact: true }).click()
}
async function createLibrary(page: Page) {
  await tab(page, 'Шаблоны')
  await click(page, 'Набор для операции')
  await label(page, 'Название').fill('Проверочный набор')
  await click(page, 'Сохранить')
  await click(page, 'Новое в наборе')
  await row(page, 'Проверка курса', '18')
  await click(page, 'Отдельное назначение')
  await row(page, 'Длинная запись ' + 'вымышленная строка для проверки переноса '.repeat(8) + 'конец', '1')
}
async function add(page: Page) {
  await click(page, 'Из набора')
  await click(page, 'Добавить весь набор')
  await click(page, 'Готово')
  await click(page, 'Библиотека')
  await page.getByTitle(/^Добавить: Длинная/).click()
  await click(page, 'Готово')
}

for (const [index, v] of variants.entries())
  for (const angle of [false, true]) {
    test('Бланк ' + (index + 1) + (angle ? ' под углом' : ' прямо') + ' до PDF', async ({ page }, info) => {
      const traffic: string[] = []
      page.on('request', (r) => traffic.push(r.method() + ' ' + r.url()))
      await setup(page)
      expect(traffic.some((s) => s.includes('/scan-'))).toBeFalsy()
      await createLibrary(page)
      await tab(page, 'Оформление')
      await upload(page, index, angle)
      await expect(page.locator('.paper img')).toBeVisible()
      await expect(page.locator('.word')).toHaveCount(0)
      await expect(page.locator('.paper svg text')).toHaveCount(v.days * 2 + Number(index !== 2))
      if (index !== 2) {
        await label(page, 'ФИО пациента').fill('Тестовый Пациент')
        await label(page, '№ карты').fill('К-123')
      } else await expect(page.locator('.photo-notice')).toContainText('ФИО пациента')
      await label(page, 'Дата листа').fill('2024-12-28')
      await add(page)
      await click(page, 'Добавить вручную')
      await row(page, 'Ручная строка', '2')
      await expect(page.locator('.paper')).toHaveCount(Math.ceil(18 / v.days))
      await expect(page.locator('.paper rect')).toHaveCount(42)
      await expect(page.locator('.paper').first()).toContainText('конец')
      expect(
        traffic.every((s) => s.startsWith('GET http://localhost:4173/') || s.startsWith('GET data:')),
      ).toBeTruthy()
      const pdf = await page.pdf({
        preferCSSPageSize: true,
        printBackground: false,
        path: info.outputPath('form-' + index + '-' + angle + '.pdf'),
      })
      expect(pdf.length).toBeGreaterThan(50000)
      await page.screenshot({ path: info.outputPath('result.png') })
    })
  }
test('Неясные и заполненные снимки отклоняются', async ({ page }) => {
  await setup(page)
  for (const [defect, reason] of [
    ['blur', 'смазан'],
    ['glare', 'блик'],
    ['crop', 'края листа'],
    ['missing', 'регулярная сетка'],
    ['filled', 'отметки'],
    ['occupied', 'поле шапки'],
    ['ambiguous', 'однозначно'],
  ] as const) {
    await upload(page, 0, false, defect)
    await expect(page.getByRole('alert')).toContainText(reason)
    await expect(page.locator('.paper img')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'В обычный редактор' })).toBeVisible()
  }
})
test('Напечатанные даты требуют совпадения, без повторной печати чисел', async ({ page }, info) => {
  await setup(page)
  await tab(page, 'Лист')
  await label(page, 'Дата листа').fill('2024-02-28')
  await tab(page, 'Оформление')
  await upload(page, 0, false, 'dates')
  await expect(page.locator('.panel [role=alert]')).toContainText('не совпадает')
  await expect(page.getByText('Печать / PDF', { exact: true })).toBeDisabled()
  await label(page, 'Дата листа').fill('2024-03-02')
  await click(page, 'Добавить вручную')
  await row(page, 'Пример', '9')
  await expect(page.locator('.paper')).toHaveCount(2)
  await expect(page.locator('.paper').first().locator('svg')).not.toContainText('01.03')
  await expect(page.locator('.paper').last().locator('svg')).toContainText('09.03')
  await page.pdf({ preferCSSPageSize: true, printBackground: false, path: info.outputPath('dated.pdf') })
})
test('Телефон, две клиники, повторное открытие и отключение', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const urls: string[] = []
  page.on('request', (r) => urls.push(r.url()))
  await setup(page)
  await expect(label(page, 'Сфотографировать бланк')).toHaveAttribute('capture', 'environment')
  await createLibrary(page)
  await tab(page, 'Лист')
  await label(page, 'ФИО пациента').fill('Пример без сохранения')
  await click(page, 'Сохранить на этом устройстве')
  await expect(page.getByText('Лист сохранён на этом устройстве')).toBeVisible()
  for (const index of [0, 1]) {
    await tab(page, 'Оформление')
    await upload(page, index, false, index === 0 ? 'rotated' : undefined)
    await expect(page.locator('.paper img')).toBeVisible()
    await page.screenshot({ path: info.outputPath('mobile-' + index + '.png') })
    await click(page, 'Редактор')
    if (index === 0) await add(page)
    await click(page, 'Сохранить пустой бланк')
    await label(page, 'Название').fill('Клиника ' + index)
    await click(page, 'Сохранить')
    await expect(page.getByText('Клиника ' + index, { exact: true })).toBeVisible()
    await page.reload()
  }
  await tab(page, 'Оформление')
  await click(page, 'Клиника 0')
  await expect(page.locator('.paper')).not.toContainText('Пример без сохранения')
  await expect(page.locator('.paper svg rect')).toHaveCount(0)
  await click(page, 'Редактор')
  await add(page)
  await tab(page, 'Оформление')
  await click(page, 'Клиника 1')
  await expect(page.locator('.paper svg rect')).toHaveCount(38)
  await click(page, 'Редактор')
  await tab(page, 'Оформление')
  page.once('dialog', (d) => d.accept())
  await page.getByTitle('Удалить бланк Клиника 0').click()
  await expect(page.getByTitle('Удалить бланк Клиника 0')).toHaveCount(0)
  await label(page, flag).uncheck()
  await expect(label(page, file)).toHaveCount(0)
  await expect(page.locator('.word')).toBeEnabled()
  await expect(page.locator('.paper table').first()).toHaveCount(1)
  urls.length = 0
  await page.reload()
  await click(page, 'Сохранённые')
  await expect(page.getByRole('dialog')).toContainText('Пример без сохранения')
  await page.keyboard.press('Escape')
  await tab(page, 'Шаблоны')
  await expect(page.locator('.panel>.record')).toHaveCount(2)
  await tab(page, 'Оформление')
  await expect(label(page, flag)).not.toBeChecked()
  expect(urls.some((s) => /\/(Tools|scan|overlay)-/.test(s))).toBeFalsy()
})

test('Перенос по высоте и дата отдельной строки', async ({ page }, info) => {
  await setup(page)
  await upload(page, 0, true)
  await label(page, 'Дата листа').fill('2024-02-27')
  for (let i = 0; i < 7; i++) {
    await click(page, 'Добавить вручную')
    if (i === 6) await label(page, 'Начало назначения').fill('2024-02-29')
    await row(page, 'Позиция ' + (i + 1), '1')
  }
  const papers = page.locator('.paper')
  await expect(papers).toHaveCount(2)
  await expect(papers.first()).toContainText('Позиция 6')
  await expect(papers.last()).toContainText('Позиция 7')
  await expect(papers.last()).toContainText('29.02')
  const boxes = papers.last().locator('svg rect')
  await expect(boxes).toHaveCount(2)
  const x = Number(await boxes.first().getAttribute('x'))
  expect(x).toBeGreaterThan(1020)
  expect(x).toBeLessThan(1133)
  await page.pdf({ preferCSSPageSize: true, printBackground: false, path: info.outputPath('overflow.pdf') })
})
