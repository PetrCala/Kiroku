import type {LinkingOptions} from '@react-navigation/native';
import type {RootStackParamList} from '@navigation/types';
import config from './config';
import getAdaptedStateFromPath from './getAdaptedStateFromPath';
import prefixes from './prefixes';

const linkingConfig: LinkingOptions<RootStackParamList> = {
  getStateFromPath: getAdaptedStateFromPath,
  prefixes,
  config,
};

export default linkingConfig;
