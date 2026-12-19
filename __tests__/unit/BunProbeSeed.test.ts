// Seeded tests for the Bun parity probe: two pass, three fail on purpose.
// Probe branch only, never merged.
describe('bun probe seed', () => {
  it('passes: addition', () => {
    expect(1 + 1).toBe(2);
  });

  it('passes: string case', () => {
    expect('a'.toUpperCase()).toBe('A');
  });

  it('fails on purpose: wrong number', () => {
    expect(1 + 1).toBe(3);
  });

  it('fails on purpose: array difference', () => {
    expect([1, 2]).toEqual([1, 3]);
  });

  it('fails on purpose: unexpected throw', () => {
    expect(() => {
      throw new Error('boom');
    }).not.toThrow();
  });
});
