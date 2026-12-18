import type { Grid } from './grid'
import type { Fields, Printed } from './read'
import type { Sheet } from '../model'
import type { ReactNode } from 'react'

export type Form = Grid & { src: string; fields: Fields; printed: Printed[] }
export type Saved = Form & { name: string; id: string }
export type Active = {
  form: Form
  name?: string
  signatureLine?: boolean
  render: (sheet: Sheet, form: Form, signature?: boolean) => { pages: ReactNode[]; notice: string }
}
