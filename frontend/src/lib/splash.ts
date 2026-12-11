// the splash index.html paints before any script has loaded. main.ts takes it
// down once the window's view has mounted; a message or compose window keeps
// it up until its own content is on screen, since what it shows in between is
// the outline of that content rather than a loading screen.

/** dismissSplash fades the splash out and then drops it. Calling it again does nothing. */
export function dismissSplash(): void {
  const splash = document.getElementById('splash')
  if (!splash || splash.classList.contains('out')) {
    return
  }
  splash.classList.add('out')
  setTimeout(() => splash.remove(), 260)
}
