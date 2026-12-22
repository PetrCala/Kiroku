/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * A shared session's person: their photo, wearing a crown while they host it.
 * The crown says "Host" to a screen reader and is cut out of the photo in the
 * colour of whatever is behind it.
 */
import {render, screen} from '@testing-library/react-native';
import React from 'react';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import SessionMemberAvatar from '@components/SharedSession/SessionMemberAvatar';
import type {SessionMemberAvatarPlace} from '@components/SharedSession/SessionMemberAvatar';

type IconProps = {src: unknown; width: number; fill: string};

let mockIcons: IconProps[] = [];
const mockPhotoMounted = jest.fn();

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({success: 'yellow', cardBG: 'card', appBG: 'screen'}),
}));
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: (props: IconProps) => {
    mockIcons.push(props);
    return null;
  },
}));
jest.mock('@components/ProfileImage', () => {
  const {useEffect} = jest.requireActual<typeof React>('react');
  function MockProfileImage() {
    useEffect(() => {
      mockPhotoMounted();
    }, []);
    return null;
  }
  return {__esModule: true, default: MockProfileImage};
});

const PLACES: SessionMemberAvatarPlace[] = [
  'header',
  'summary',
  'list',
  'join',
];

beforeEach(() => {
  mockIcons = [];
  mockPhotoMounted.mockClear();
});

describe('SessionMemberAvatar', () => {
  it.each(PLACES)('crowns the host and says so (%s)', place => {
    render(<SessionMemberAvatar photoUrl="a.jpg" isHost place={place} />);
    expect(
      screen.getByRole('img', {name: 'sharedSessionLive.membersScreen.host'}),
    ).toBeTruthy();
    const [cutout, crown] = mockIcons;
    expect(cutout.src).toBe(KirokuIcons.CrownCutout);
    expect(cutout.fill).toBe(place === 'join' ? 'screen' : 'card');
    expect(crown.src).toBe(KirokuIcons.Crown);
    expect(crown.fill).toBe('yellow');
    // The two drawings line up only at the ratio of their grids, 24 to 20.
    expect(cutout.width / crown.width).toBeCloseTo(1.2);
  });

  it('leaves everyone else their photo alone', () => {
    render(
      <SessionMemberAvatar photoUrl="a.jpg" isHost={false} place="list" />,
    );
    expect(screen.queryByTestId('session-host-crown')).toBeNull();
    expect(mockIcons).toHaveLength(0);
  });

  it('keeps the photo in place when the host changes', () => {
    const {rerender} = render(
      <SessionMemberAvatar photoUrl="a.jpg" isHost={false} place="list" />,
    );
    rerender(<SessionMemberAvatar photoUrl="a.jpg" isHost place="list" />);
    expect(screen.getByTestId('session-host-crown')).toBeTruthy();
    expect(mockPhotoMounted).toHaveBeenCalledTimes(1);
  });
});
