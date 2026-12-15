import fitCaption from '@libs/SessionFeed/fitCaption';

/** Lines of a font in which every character is 10 wide. */
const lines = (...texts: string[]) =>
  texts.map(text => ({text, width: text.length * 10}));

describe('fitCaption', () => {
  it('leaves a caption alone that fits', () => {
    expect(
      fitCaption(lines('one ', 'two ', 'three'), 3, 100, 60),
    ).toBeUndefined();
  });

  it('cuts the last line between words to make room for the link', () => {
    // 200 wide with 60 for the link: 14 characters fit, 12 with the spare two.
    expect(
      fitCaption(
        lines('first ', 'second ', 'third line is here ', 'and more'),
        3,
        200,
        60,
      ),
    ).toBe('first second third line');
  });

  it('keeps a short last line whole', () => {
    expect(
      fitCaption(lines('first ', 'second ', 'third\n', 'fourth'), 3, 200, 60),
    ).toBe('first second third');
  });

  it('cuts inside a word when the line is nothing else', () => {
    expect(fitCaption(lines('a ', 'b ', 'x'.repeat(20), 'c'), 3, 200, 60)).toBe(
      `a b ${'x'.repeat(12)}`,
    );
  });
});
