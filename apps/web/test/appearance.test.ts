import { describe, expect, it } from 'vitest';
import { DEFAULTS, matchPreset, PRESETS, sanitize } from '../src/lyrics/appearance';

describe('lyrics appearance', () => {
  it('every preset is already inside the allowed ranges (sanitizing changes nothing)', () => {
    for (const p of Object.values(PRESETS)) expect(sanitize(p.v)).toEqual(p.v);
  });
  it('bad stored values are pulled back into range or to defaults', () => {
    expect(sanitize({ fontScale: 99, inactiveOpacity: -1, blur: NaN, autoScroll: 'nope' as never, background: 7 as never, motion: 'x' as never, align: 'y' as never }))
      .toEqual({ ...DEFAULTS, fontScale: 1.6, inactiveOpacity: 0.2 });
    expect(sanitize(undefined)).toEqual(DEFAULTS);
  });
  it('matchPreset recognises a preset and returns null once a value is changed', () => {
    expect(matchPreset(PRESETS.karaoke.v)).toBe('karaoke');
    expect(matchPreset({ ...PRESETS.karaoke.v, fontScale: 1.1 })).toBeNull();
  });
});
