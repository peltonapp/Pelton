// pick.ts holds the pick page of the phone's settings: where a dropdown on a
// settings page sends its options. Select writes a request here and the phone
// settings screen shows it as a page of its own, as iOS Settings does.

import { writable, type Readable } from 'svelte/store'
import type { SelectItem } from '../lib/selectnav'
import { closeLayer, openLayer } from './nav'

/** What the pick page lists and what choosing an entry does. */
export interface PickRequest {
  title: string
  items: SelectItem[]
  value: string
  /** Shows a search field above the list. */
  searchable: boolean
  onPick: (value: string) => void
}

/** The context key the phone settings screen sets so Select opens a pick page. */
export const pickContext = Symbol('phonePick')

/** Lists longer than this get a search field. */
export const searchableFrom = 12

const request = writable<PickRequest | null>(null)

/** The open pick request, or null. */
export const pick: Readable<PickRequest | null> = { subscribe: request.subscribe }

/** openPick shows the pick page over the settings page. */
export function openPick(next: PickRequest): void {
  request.set(next)
  openLayer('pick')
}

/** closePick takes the pick page away. */
export function closePick(): void {
  request.set(null)
  closeLayer('pick')
}

/** forgetPick drops the request when the layer was closed by the system back. */
export function forgetPick(): void {
  request.set(null)
}
