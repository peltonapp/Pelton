// welcome.ts lays out the phone's first run: which steps it has and in what
// order. Only what a phone needs is asked: the legal notice while it is owed,
// language, light or dark, the first mailbox, and whether to notify.

/** One step of the phone's first run. */
export type WelcomeStep = 'legal' | 'language' | 'theme' | 'mailbox' | 'notifications' | 'done'

/**
 * Why the flow runs: the first launch, started again from settings, or only
 * for the legal notice after its wording changed on an install already set up.
 */
export type WelcomeMode = 'first' | 'rerun' | 'legal'

/**
 * welcomeSteps lists the steps in order. legal puts the notice first while it
 * is owed. The notifications step comes only while the phone has not been
 * asked yet (askNotifications), and a legal only run is the notice alone.
 */
export function welcomeSteps(legal: boolean, mode: WelcomeMode = 'first', askNotifications = true): WelcomeStep[] {
  if (mode === 'legal') {
    return ['legal']
  }
  const steps: WelcomeStep[] = legal ? ['legal'] : []
  steps.push('language', 'theme', 'mailbox')
  if (askNotifications) {
    steps.push('notifications')
  }
  steps.push('done')
  return steps
}

/** countedSteps is how many steps the progress counts: all but the closing one. */
export function countedSteps(steps: readonly WelcomeStep[]): number {
  return steps.filter((s) => s !== 'done').length
}
