import React, {memo} from 'react';
import type ReactComponentModule from '@src/types/utils/ReactComponentModule';

type AppNavigatorProps = {
  /** If we have an authToken this is true */
  authenticated: boolean;
};

function AppNavigator({authenticated}: AppNavigatorProps) {
  if (authenticated) {
    const AuthScreens = require<ReactComponentModule>('./AuthScreens').default;

    return <AuthScreens />;
  }

  const PublicScreens =
    require<ReactComponentModule>('./PublicScreens').default;

  return <PublicScreens />;
}

AppNavigator.displayName = 'AppNavigator';

export default memo(AppNavigator);
