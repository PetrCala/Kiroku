/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The web hook that moves the browser's focus to the row the list has marked.
 * It may run late: when the navigator never says that a screen has arrived,
 * `ScreenWrapper` ends the wait itself, a second in. By then a search field on
 * the same screen has the focus.
 */
import {render} from '@testing-library/react-native';
import React, {useRef} from 'react';
import type {View} from 'react-native';
import {ScreenWrapperStatusContext} from '@components/ScreenWrapper';
import type useSyncFocusType from '@hooks/useSyncFocus';

const mockActive: {element: {tagName: string} | null} = {element: null};
jest.mock('@libs/DomUtils', () => ({
  __esModule: true,
  default: {getActiveElement: () => mockActive.element},
}));
jest.mock('@components/ScreenWrapper', () => {
  const {createContext} = jest.requireActual<typeof React>('react');
  return {
    __esModule: true,
    ScreenWrapperStatusContext: createContext({didScreenTransitionEnd: false}),
  };
});

// The path with its extension: without it the tests get the native file.
const {default: useSyncFocus} = jest.requireActual<{
  default: typeof useSyncFocusType;
}>('../../../src/hooks/useSyncFocus/index.ts');

const focus = jest.fn();

function Row({isMarked}: {isMarked: boolean}) {
  const ref = useRef({focus} as unknown as View);
  useSyncFocus(ref, isMarked);
  return null;
}

const screenWith = (didScreenTransitionEnd: boolean, isMarked = true) => (
  <ScreenWrapperStatusContext.Provider value={{didScreenTransitionEnd}}>
    <Row isMarked={isMarked} />
  </ScreenWrapperStatusContext.Provider>
);

beforeEach(() => {
  focus.mockClear();
  mockActive.element = {tagName: 'BODY'};
});

it('focuses the marked row once the screen has arrived', () => {
  const {rerender} = render(screenWith(false));
  expect(focus).not.toHaveBeenCalled();

  rerender(screenWith(true));
  expect(focus).toHaveBeenCalledTimes(1);
});

it.each(['INPUT', 'TEXTAREA'])(
  'leaves the focus in a text field (%s) that got it before the screen had arrived',
  tagName => {
    const {rerender} = render(screenWith(false));

    mockActive.element = {tagName};
    rerender(screenWith(true));

    expect(focus).not.toHaveBeenCalled();
  },
);

it('focuses no row that is not marked', () => {
  render(screenWith(true, false));
  expect(focus).not.toHaveBeenCalled();
});
