// hover.ts takes hover styling off the phone. A touch screen has no pointer
// resting anywhere, and WebKit keeps a tapped element in its :hover state
// until something else is tapped, so a highlight meant for a passing mouse
// stays stuck on whatever was touched last. Every :hover in the page's
// stylesheets becomes :active instead, which is the press feedback a tap
// should get. Only the phone runs this; desktop styles are never changed.

/** pressSelector turns the :hover states of a selector into :active ones. */
export function pressSelector(selector: string): string {
  return selector.replace(/:hover\b/g, ':active')
}

// rewrite walks the rules of a sheet or a grouping rule, @media and @supports
// included.
function rewrite(rules: CSSRuleList): void {
  for (const rule of Array.from(rules)) {
    if (rule instanceof CSSStyleRule) {
      if (rule.selectorText.includes(':hover')) {
        rule.selectorText = pressSelector(rule.selectorText)
      }
    } else if ('cssRules' in rule && (rule as CSSGroupingRule).cssRules) {
      rewrite((rule as CSSGroupingRule).cssRules)
    }
  }
}

const done = new WeakSet<CSSStyleSheet>()

/** pressInsteadOfHover rewrites every stylesheet in the document once. */
export function pressInsteadOfHover(doc: Document = document): void {
  for (const sheet of Array.from(doc.styleSheets)) {
    if (done.has(sheet)) {
      continue
    }
    try {
      rewrite(sheet.cssRules)
      done.add(sheet)
    } catch {
      // a sheet not loaded yet (its load event runs this again) or one from
      // another origin, which the page has none of.
    }
  }
}

/**
 * watchStylesheets keeps rewriting as the code of later screens loads its
 * styles. Returns the cleanup.
 */
export function watchStylesheets(doc: Document = document): () => void {
  pressInsteadOfHover(doc)
  const onLoad = (event: Event): void => {
    if (event.target instanceof HTMLLinkElement || event.target instanceof HTMLStyleElement) {
      pressInsteadOfHover(doc)
    }
  }
  doc.addEventListener('load', onLoad, true)
  const observer = new MutationObserver(() => pressInsteadOfHover(doc))
  observer.observe(doc.head, { childList: true })
  return () => {
    doc.removeEventListener('load', onLoad, true)
    observer.disconnect()
  }
}
