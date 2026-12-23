/* eslint-disable @typescript-eslint/naming-convention */
import type {LinkingOptions} from '@react-navigation/native';
import type {RootStackParamList} from '@navigation/types';
import config from './config';
import customGetPathFromState from './customGetPathFromState';
import getAdaptedStateFromPath from './getAdaptedStateFromPath';
import prefixes from './prefixes';
import subscribe from './subscribe';

const linkingConfig: LinkingOptions<RootStackParamList> = {
  getStateFromPath: getAdaptedStateFromPath,
  subscribe,
  getPathFromState: customGetPathFromState,
  prefixes,
  config,
};

export default linkingConfig;
