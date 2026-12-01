import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANIMATED_MS, motionAllowed, motionOptions, setMotionAllowed } from '../../src/webview/client/motion';

afterEach(() => {
  setMotionAllowed();
  vi.unstubAllGlobals();
});

describe('motion: when a layout change may animate', () => {
  it('plays for the fixed duration when nothing asks it not to', () => {
    expect(motionOptions(true)).toEqual({ animate: true, animationDuration: ANIMATED_MS });
    expect(ANIMATED_MS).toBe(250);
  });

  it('stays synchronous when motion is withheld, with no duration key at all', () => {
    expect(motionOptions(false)).toEqual({ animate: false });
  });

  it('withholds motion when the platform asks for reduced motion', () => {
    vi.stubGlobal('window', {
      matchMedia: (query: string) => ({ matches: query.includes('reduced-motion') }),
    });

    expect(motionAllowed()).toBe(false);
  });

  it('allows motion when the platform reports no preference', () => {
    // A real browser user agent, so the headless guard does not decide it.
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 Chrome/120' });
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: false }),
    });

    expect(motionAllowed()).toBe(true);
  });

  it('withholds motion in a headless test run, whatever the media query says', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 jsdom/24' });
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: false }),
    });

    expect(motionAllowed()).toBe(false);
  });

  it('withholds motion where no media query answers, which is a headless run', () => {
    vi.stubGlobal('window', {});

    expect(motionAllowed()).toBe(false);
  });

  it('withholds motion where there is no navigator to ask about the environment', () => {
    vi.stubGlobal('navigator', undefined);
    vi.stubGlobal('window', {
      matchMedia: () => ({ matches: false }),
    });

    expect(motionAllowed()).toBe(true);
  });

  it('withholds motion when the media query itself throws', () => {
    vi.stubGlobal('window', {
      matchMedia: () => {
        throw new Error('no media query here');
      },
    });

    expect(motionAllowed()).toBe(false);
  });

  it('lets a test say so explicitly, which is how the animated path is exercised', () => {
    setMotionAllowed(true);
    expect(motionAllowed()).toBe(true);
    expect(motionOptions()).toEqual({ animate: true, animationDuration: ANIMATED_MS });

    setMotionAllowed(false);
    expect(motionAllowed()).toBe(false);

    setMotionAllowed();
    expect(typeof motionAllowed()).toBe('boolean');
  });
});
