/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

import {render} from '@testing-library/react-native';
import React from 'react';
import TimezoneSelect from '@components/TimezoneSelect';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

type Option = {text: string; keyForList: string; isSelected: boolean};
type ListProps = {
  sections: Array<{data: Option[]}>;
  initiallyFocusedOptionKey?: string;
};

const mockList = jest.fn();

jest.mock('@components/SelectionList', () => ({
  __esModule: true,
  default: (props: ListProps) => {
    mockList(props);
    return null;
  },
}));

jest.mock('@components/SelectionList/RadioListItem', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));

/** What the list shows, marks as selected and scrolls to. */
function renderList(stored: string) {
  render(
    <TimezoneSelect
      initialTimezone={{
        automatic: false,
        selected: stored as SelectedTimezone,
      }}
    />,
  );
  const [props] = mockList.mock.lastCall as [ListProps];
  const options = props.sections.flatMap(section => section.data);
  return {
    names: options.map(option => option.text),
    selected: options
      .filter(option => option.isSelected)
      .map(option => option.text),
    focused: options.find(
      option => option.keyForList === props.initiallyFocusedOptionKey,
    )?.text,
  };
}

describe('TimezoneSelect', () => {
  it.each([
    ['Europe/Prague', 'Europe/Prague'],
    ['Asia/Calcutta', 'Asia/Kolkata'],
    ['UTC', 'Etc/UTC'],
    ['Etc/GMT+5', 'Etc/GMT+5'],
  ])('with %s stored selects %s and scrolls to it', (stored, expected) => {
    const {selected, focused} = renderList(stored);
    expect(selected).toEqual([expected]);
    expect(focused).toBe(expected);
  });

  it('adds only a timezone the list does not have', () => {
    const {names} = renderList('Europe/Prague');
    expect(renderList('Asia/Calcutta').names).toEqual(names);
    expect(renderList('Etc/GMT+5').names).toEqual(['Etc/GMT+5', ...names]);
  });
});
