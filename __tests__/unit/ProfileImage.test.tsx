/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * A person's photo. What this pins down: the circle covers the photo until it
 * has loaded, again when it changes to another person's; a photo that can't be
 * loaded shows the person icon instead of loading forever, and gets another try
 * once the connection is back.
 */
import React from 'react';
import {act, render, screen} from '@testing-library/react-native';
import ProfileImage from '@components/ProfileImage';

const URL_A = 'https://photos.test/a.jpg';
const URL_B = 'https://photos.test/b.jpg';

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({icon: '#999999'}),
}));
let mockReconnect: (() => void) | undefined;
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: ({onReconnect}: {onReconnect?: () => void}) => {
    mockReconnect = onReconnect;
    return {isOffline: false};
  },
}));
jest.mock('expo-image', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<Record<string, unknown>>;
  };
  return {
    Image: (props: Record<string, unknown>) => (
      <View
        // eslint-disable-next-line react/jsx-props-no-spreading
        {...props}
        testID="image"
      />
    ),
  };
});

type ImageProps = {
  source: {uri?: string};
  onLoad?: () => void;
  onError?: () => void;
};
const image = () => screen.getByTestId('image').props as ImageProps;
const isCovered = () => !!screen.queryByTestId('profile-image-loading');

describe('ProfileImage', () => {
  it('covers the photo until it has loaded, and again for another one', () => {
    const onSettled = jest.fn();
    const {rerender} = render(
      <ProfileImage photoUrl={URL_A} style={null} onSettled={onSettled} />,
    );
    expect(isCovered()).toBe(true);
    act(() => image().onLoad?.());
    expect(isCovered()).toBe(false);
    expect(onSettled).toHaveBeenCalledTimes(1);

    rerender(
      <ProfileImage photoUrl={URL_B} style={null} onSettled={onSettled} />,
    );
    expect(isCovered()).toBe(true);
  });

  it('shows the icon when the photo fails, and tries again once online', () => {
    const onSettled = jest.fn();
    render(
      <ProfileImage photoUrl={URL_A} style={null} onSettled={onSettled} />,
    );
    act(() => image().onError?.());
    expect(isCovered()).toBe(false);
    expect(image().source.uri).toBeUndefined();
    expect(onSettled).toHaveBeenCalledTimes(1);

    act(() => mockReconnect?.());
    expect(image().source.uri).toBe(URL_A);
    expect(isCovered()).toBe(true);
  });

  it('shows the icon, with nothing to wait for, without a photo', () => {
    render(<ProfileImage photoUrl="" style={null} />);
    expect(isCovered()).toBe(false);
    expect(image().source.uri).toBeUndefined();
  });
});
