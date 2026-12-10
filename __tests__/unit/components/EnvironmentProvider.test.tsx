/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
import {render, screen} from '@testing-library/react-native';
import React from 'react';
import {View} from 'react-native';
import {EnvironmentProvider} from '@components/withEnvironment';
import useEnvironment from '@hooks/useEnvironment';
import getEnvironment from '@libs/Environment/getEnvironment';
import CONST from '@src/CONST';

jest.mock('@libs/Environment/getEnvironment', () => ({
  __esModule: true,
  default: jest.fn(),
}));

function Probe() {
  const {environmentURL} = useEnvironment();
  return <View accessibilityLabel={environmentURL} />;
}

describe('EnvironmentProvider', () => {
  it.each([
    [CONST.ENVIRONMENT.DEV, CONST.APP_URLS.DEV],
    [CONST.ENVIRONMENT.STAGING, CONST.APP_URLS.STAGING],
    [CONST.ENVIRONMENT.ADHOC, CONST.APP_URLS.ADHOC],
  ])('exposes the URL of the %s environment', async (environment, url) => {
    jest.mocked(getEnvironment).mockResolvedValue(environment);

    render(
      <EnvironmentProvider>
        <Probe />
      </EnvironmentProvider>,
    );

    expect(await screen.findByLabelText(url)).toBeTruthy();
  });
});
