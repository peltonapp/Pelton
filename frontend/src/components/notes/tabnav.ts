/**
 * Moves focus along a tab strip for Left, Right, Home and End, activates the
 * tab it lands on and reports whether the key was handled. The strip is the
 * element the handler is attached to; its tabs carry role="tab".
 */
export function moveTabFocus(e: KeyboardEvent): boolean {
  const strip = e.currentTarget as HTMLElement
  const tabs = [...strip.querySelectorAll<HTMLElement>('[role="tab"]')]
  const from = tabs.findIndex((el) => el === e.target)
  if (from < 0) {
    return false
  }
  const rtl = getComputedStyle(strip).direction === 'rtl'
  const forward = rtl ? 'ArrowLeft' : 'ArrowRight'
  const back = rtl ? 'ArrowRight' : 'ArrowLeft'
  let to = from
  if (e.key === forward) {
    to = (from + 1) % tabs.length
  } else if (e.key === back) {
    to = (from - 1 + tabs.length) % tabs.length
  } else if (e.key === 'Home') {
    to = 0
  } else if (e.key === 'End') {
    to = tabs.length - 1
  } else {
    return false
  }
  e.preventDefault()
  tabs[to].focus()
  tabs[to].click()
  return true
}
