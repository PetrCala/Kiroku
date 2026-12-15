import pluralizeCzech from '@libs/pluralizeCzech';

const units = (count: number) =>
  pluralizeCzech('jednotka', 'jednotky', 'jednotek', count);

describe('pluralizeCzech', () => {
  it.each([
    [0, 'jednotek'],
    [1, 'jednotka'],
    [2, 'jednotky'],
    [4, 'jednotky'],
    [5, 'jednotek'],
    [22, 'jednotek'],
    // A fraction takes the middle form on either side of 5.
    [0.5, 'jednotky'],
    [1.5, 'jednotky'],
    [14.5, 'jednotky'],
  ])('%p takes "%s"', (count, expected) => {
    expect(units(count)).toBe(expected);
  });
});
