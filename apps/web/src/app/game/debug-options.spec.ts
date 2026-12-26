import { parseDebugOptions } from './debug-options';

describe('parseDebugOptions', () => {
  it('reads the options from the address', () => {
    const options = parseDebugOptions('?seed=12&scenario=2&weather=snow&hour=0&view=cab');
    expect(options.run).toEqual({ seed: 12, scenario: 2, randomize: true });
    expect(options.weather).toBe('snow');
    expect(options.hour).toBe(0);
    expect(options.cabView).toBe(true);
  });

  it('leaves out what makes no sense', () => {
    const options = parseDebugOptions('?seed=x&scenario=abc&weather=lava&hour=noon&at=-5');
    expect(options.run).toEqual({ seed: undefined, scenario: undefined, randomize: true });
    expect(options.weather).toBeNull();
    expect(options.hour).toBeNull();
    expect(options.atMeters).toBeNull();
    expect(parseDebugOptions('?scenario=1.5').run.scenario).toBeUndefined();
  });
});
