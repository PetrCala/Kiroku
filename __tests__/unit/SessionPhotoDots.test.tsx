import {render, screen} from '@testing-library/react-native';
import React from 'react';
import {StyleSheet} from 'react-native';
import type {ViewStyle} from 'react-native';
import SessionPhotoDots, {
  getPhotoDots,
  MAX_DOTS,
} from '@components/SessionFeed/SessionPhotoDots';

/** The dots as text: "o" for another photo, "O" for the current one, "." and "*" for small ones. */
function draw(count: number, current: number): string {
  return getPhotoDots(count, current)
    .map(({isCurrent, isSmall}) => {
      if (isSmall) {
        return isCurrent ? '*' : '.';
      }
      return isCurrent ? 'O' : 'o';
    })
    .join('');
}

describe('getPhotoDots', () => {
  it('has none for no photo or a single one', () => {
    expect(getPhotoDots(0, 0)).toEqual([]);
    expect(getPhotoDots(1, 0)).toEqual([]);
  });

  it('has one for each photo up to five, with the current one marked', () => {
    expect(draw(2, 0)).toBe('Oo');
    expect(draw(3, 2)).toBe('ooO');
    expect(draw(5, 1)).toBe('oOooo');
    expect(getPhotoDots(4, 3).map(({index}) => index)).toEqual([0, 1, 2, 3]);
  });

  it('keeps five past five, the current one in the middle, smaller dots where more lie beyond', () => {
    expect(draw(6, 0)).toBe('Oooo.');
    expect(draw(6, 2)).toBe('ooOo.');
    expect(draw(6, 3)).toBe('.oOoo');
    expect(draw(6, 5)).toBe('.oooO');

    expect(draw(20, 10)).toBe('.oOo.');
    expect(getPhotoDots(20, 10).map(({index}) => index)).toEqual([
      8, 9, 10, 11, 12,
    ]);
    expect(draw(20, 19)).toBe('.oooO');
    expect(getPhotoDots(20, 19)).toHaveLength(MAX_DOTS);
  });

  it('never makes the current dot a small one', () => {
    for (let count = 2; count <= 20; count++) {
      for (let current = 0; current < count; current++) {
        const marked = getPhotoDots(count, current).filter(
          ({isCurrent}) => isCurrent,
        );
        expect(marked).toEqual([
          expect.objectContaining({index: current, isSmall: false}),
        ]);
      }
    }
  });
});

describe('SessionPhotoDots', () => {
  const hidden = {includeHiddenElements: true};

  it('draws the current dot white and the rest faded, hidden from screen readers', () => {
    render(<SessionPhotoDots count={3} current={1} testID="dots" />);

    expect(screen.queryByTestId('dots')).toBeNull();
    expect(screen.getByTestId('dots', hidden)).toBeTruthy();
    expect(screen.getAllByTestId('session-photo-dot', hidden)).toHaveLength(2);
    const current = screen.getByTestId('session-photo-dot-current', hidden);
    const other = screen.getAllByTestId('session-photo-dot', hidden)[0];
    const colorOf = (dot: typeof current) =>
      (StyleSheet.flatten(dot.props.style as ViewStyle) ?? {}).backgroundColor;
    expect(colorOf(current)).not.toEqual(colorOf(other));
  });

  it('draws nothing for a single photo', () => {
    render(<SessionPhotoDots count={1} current={0} testID="dots" />);
    expect(screen.queryByTestId('dots', hidden)).toBeNull();
  });
});
