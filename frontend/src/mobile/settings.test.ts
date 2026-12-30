import { describe, expect, it } from 'vitest'
import { phoneHiddenSettings, phonePages, trimSettings } from './settings'

function page(html: string): HTMLElement {
  const root = document.createElement('div')
  root.innerHTML = html
  return root
}

describe('phonePages', () => {
  it('leaves out the pages that belong to a computer or another space', () => {
    const keys = phonePages.map((p) => p.key)
    expect(keys).toContain('general')
    expect(keys).toContain('accounts')
    for (const left of ['shortcuts', 'layout', 'design', 'backup', 'calendar', 'chat']) {
      expect(keys).not.toContain(left)
    }
  })
})

describe('trimSettings', () => {
  it('hides the rows the phone leaves out and keeps the rest', () => {
    const root = page(`
      <section class="group"><div class="box">
        <div data-setting="close-action"></div>
        <div data-setting="time-format"></div>
      </div></section>`)
    trimSettings(root)
    expect(root.querySelector<HTMLElement>('[data-setting="close-action"]')?.hidden).toBe(true)
    expect(root.querySelector<HTMLElement>('[data-setting="time-format"]')?.hidden).toBe(false)
    expect(root.querySelector<HTMLElement>('section')?.hidden).toBe(false)
  })

  it('hides a group left with nothing in it', () => {
    const root = page(`
      <section class="group"><h3>Quick compose</h3><div class="box">
        <div data-setting="quick-compose"></div>
        <div data-setting="quick-compose-shortcut"></div>
      </div></section>`)
    trimSettings(root)
    expect(root.querySelector<HTMLElement>('section')?.hidden).toBe(true)
  })

  // a row renamed on the desktop would come back on the phone unnoticed.
  it('names only settings some page still has', () => {
    const sources = Object.values(
      import.meta.glob('/src/components/settings2/**/*.svelte', { query: '?raw', import: 'default', eager: true }) as Record<string, string>,
    ).join('\n')
    for (const id of phoneHiddenSettings) {
      expect(sources.includes(`id="${id}"`) || sources.includes(`id: '${id}'`), id).toBe(true)
    }
  })
})
