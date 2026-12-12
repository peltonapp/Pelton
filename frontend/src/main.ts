// bundled ui and mono fonts via @fontsource (no runtime cdn). weights cover the
// regular/medium/semibold/bold the ui uses and the mono weights for mail bodies.
import '@fontsource/familjen-grotesk/400.css'
import '@fontsource/familjen-grotesk/500.css'
import '@fontsource/familjen-grotesk/600.css'
import '@fontsource/familjen-grotesk/700.css'

import '@fontsource/spline-sans-mono/300.css'
import '@fontsource/spline-sans-mono/400.css'
import '@fontsource/spline-sans-mono/500.css'
import '@fontsource/spline-sans-mono/600.css'
import '@fontsource/spline-sans-mono/700.css'

// theme tokens must load before the base styles that reference them.
import './theme/tokens.css'
import './style.css'
import './theme/design-new.css'

import { mount } from 'svelte'
import Root, { earlyMessageRead, keepsSplash, loadWindow, windowView } from './Root.svelte'
import { getLockState, getMessage, isDemoMode, takeComposeSession, windowMaterialActive } from './lib/api'
import type { ComposeSession } from './stores/compose'
import { setDemoActive } from './lib/demo'
import { isMobile } from './lib/platform'
import { initSmoothCaret } from './lib/smoothcaret'
import { dismissSplash } from './lib/splash'
import MobileLaunch from './mobile/MobileLaunch.svelte'
import { beginLaunch, endLaunch } from './mobile/launch'

const target = document.getElementById('app')
if (!target) {
  throw new Error('pelton: #app mount point missing')
}

// a message, a compose or the send activity opened in a window of its own
// loads the same page with ?window=message&id=N, ?window=compose&token=T or
// ?window=outbox, and gets that alone instead of the app. ?window=quick is the
// quick compose window. The view's code loads while the backend answers the
// questions below.
const params = new URLSearchParams(window.location.search)
const messageId = Number(params.get('id')) || 0
const composeToken = params.get('token') ?? ''
const view = isMobile() ? 'mobile' : windowView(params.get('window') ?? '', messageId, composeToken)
const component = loadWindow(view)
// a compose window picks up its handoff while its code loads.
const composeSession = view === 'compose' ? takeComposeSession<ComposeSession>(composeToken).catch(() => null) : null

// the phone shows its background alone at first. A start that drags on gets a
// loader from here, which counts from the page's first moment; the app ends
// it when it is ready.
if (view === 'mobile') {
  const launch = document.createElement('div')
  document.body.appendChild(launch)
  mount(MobileLaunch, { target: launch })
  beginLaunch(0)
}

// the cosmetic demo mode (--potatoes-are-nice) has to be known before anything
// renders. Asking for it from the root component's onMount was too late: a
// child mounts before its parent does, so the sidebar and the message list had
// already asked the backend for real mail, and the samples only appeared once
// something triggered a reload.
//
// The root component still asks as well. This runs earlier than any binding
// call the app has made before, so if the backend is not reachable this early
// on some platform, the later answer is what it always was rather than nothing.
//
// A window created over a native material (Liquid Glass, Mica) shows it
// through the chrome (style.css), so that class has to be on before the first
// paint.
//
// Whether the app lock is engaged decides what this window may show at all,
// so it is known before anything mounts. A failed read mounts as unlocked:
// the backend refuses every mail call while locked whatever the page thinks.
//
// The three are independent, so they are asked at once.
const [, , lockState] = await Promise.all([
  isDemoMode()
    .then(setDemoActive)
    .catch(() => {}),
  windowMaterialActive()
    .then((on) => document.documentElement.classList.toggle('window-material', on))
    .catch(() => {}),
  getLockState().catch(() => null),
])
// a locked start shows the lock screen, not a loader.
if (lockState?.locked) {
  endLaunch()
}

// a message window reads its message while its code is still loading.
const message = earlyMessageRead(view, lockState) ? getMessage(messageId) : null
message?.catch(() => {})

const app = mount(Root, {
  target,
  props: {
    view,
    component: await component,
    messageId,
    message,
    composeToken,
    composeSession,
    lockState,
  },
})

// the drawn caret follows a desktop text cursor; a phone positions its own
// around the on-screen keyboard and the two drift apart.
if (view !== 'mobile') {
  initSmoothCaret()
}

// from here on an error is the app's to show, not the splash's.
;(window as unknown as { peltonBooted?: boolean }).peltonBooted = true

// the lock screen is never left behind the splash.
if (!keepsSplash(view) || lockState?.locked) {
  dismissSplash()
}

export default app
