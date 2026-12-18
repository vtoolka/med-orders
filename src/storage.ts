import { createStore, get, set, update } from 'idb-keyval'
import { backup, fresh, type Archive, type Settings } from './model'

const store = createStore('vtoolka-med-orders-v1', 'documents')
export async function load() {
  const [data, sheets] = await Promise.all([get('settings', store), get<Archive[]>('archive', store)])
  return { data: data ? backup.parse(data) : fresh(), sheets: sheets ?? [] }
}
export const writeSettings = (data: Settings) => set('settings', backup.parse(data), store)
export async function writeArchive(change: (list: Archive[]) => Archive[]) {
  let next: Archive[] = []
  await update<Archive[]>(
    'archive',
    (current) => {
      next = change(current ?? [])
      return next
    },
    store,
  )
  return next
}
export function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
async function image(src: string) {
  const img = new Image()
  img.src = src
  await img.decode()
  return img
}
export async function importSettings(file: File) {
  const data = backup.parse(JSON.parse(await file.text()))
  for (const l of data.layouts)
    if (l.logo) {
      const img = await image(l.logo)
      if (img.width > 800 || img.height > 800) throw Error()
    }
  return data
}
export async function logo(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 10000000) throw Error()
  const src = URL.createObjectURL(file)
  try {
    const img = await image(src)
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 700 / Math.max(img.width, img.height))
    canvas.width = Math.max(1, Math.round(img.width * scale))
    canvas.height = Math.max(1, Math.round(img.height * scale))
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL()
  } finally {
    URL.revokeObjectURL(src)
  }
}
