/**
 * Whether a layout change may animate, and for how long (FR-036, FR-037).
 *
 * `animate: false` is deliberate everywhere else in this client: an animation still running when
 * the next draw arrives makes Cytoscape measure elements that were just removed. So motion is
 * granted per call, only for a change the reader asked for, and it is withheld when the platform
 * asks for reduced motion and in a headless test run where no media query answers.
 */

/** How long a reader-initiated layout change may animate (FR-036). */
export const ANIMATED_MS = 250;

let override: boolean | undefined;

/**
 * Test seam: force motion on or off, or pass nothing to go back to asking the platform.
 * A headless run reports no media query result, which reads as "no preference", so a test that
 * wants to exercise the animation path says so here instead of trusting the environment.
 */
export function setMotionAllowed(allowed?: boolean): void {
  override = allowed;
}

/** True when a layout change should animate. */
export function motionAllowed(): boolean {
  if (override !== undefined) {
    return override;
  }
  // A headless test run has no real frames to animate; the requirement says so explicitly (FR-037).
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent ?? '')) {
    return false;
  }
  if (typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * The Cytoscape layout fields that grant or withhold animation. Spread into a layout's options.
 *
 * Withheld, the duration key is left out entirely: a zero duration still starts cytoscape's
 * animation loop and schedules a frame, which then runs after a core is gone.
 */
export function motionOptions(allowed: boolean = motionAllowed()): { animate: boolean; animationDuration?: number } {
  return allowed ? { animate: true, animationDuration: ANIMATED_MS } : { animate: false };
}
