import { afterEach, describe, expect, it } from 'vitest'
import { pressInsteadOfHover, pressSelector } from './hover'

describe('pressSelector', () => {
  it('turns hover states into press states', () => {
    expect(pressSelector('.item:hover')).toBe('.item:active')
    expect(pressSelector('.a:hover .b, .c:hover:not(:disabled)')).toBe('.a:active .b, .c:active:not(:disabled)')
  })

  it('leaves other selectors alone', () => {
    expect(pressSelector('.item:focus-visible')).toBe('.item:focus-visible')
  })
})

describe('pressInsteadOfHover', () => {
  let style: HTMLStyleElement

  afterEach(() => style.remove())

  it('rewrites the rules of the page, inside media queries too', () => {
    style = document.createElement('style')
    style.textContent = '.row:hover { color: red } @media (min-width: 1px) { .tool:hover { color: blue } } .plain { color: green }'
    document.head.appendChild(style)
    pressInsteadOfHover()
    const text = Array.from(style.sheet?.cssRules ?? [])
      .map((r) => r.cssText)
      .join(' ')
    expect(text).not.toContain(':hover')
    expect(text).toContain('.row:active')
    expect(text).toContain('.tool:active')
    expect(text).toContain('.plain')
  })
})
