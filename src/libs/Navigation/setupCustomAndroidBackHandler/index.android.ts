import {BackHandler, NativeModules} from 'react-native';
import navigationRef from '@navigation/navigationRef';
import NAVIGATORS from '@src/NAVIGATORS';

function setupCustomAndroidBackHandler() {
  const onBackPress = () => {
    const rootState = navigationRef.getRootState();
    const bottomTabRoute = rootState?.routes?.find(
      route => route.name === NAVIGATORS.BOTTOM_TAB_NAVIGATOR,
    );
    const bottomTabRoutes = bottomTabRoute?.state?.routes;

    // Shouldn't happen but for type safety.
    if (!bottomTabRoutes) {
      return false;
    }

    const isLastScreenOnStack =
      bottomTabRoutes.length === 1 && rootState?.routes?.length === 1;

    if (NativeModules.HybridAppModule && isLastScreenOnStack) {
      NativeModules.HybridAppModule.exitApp();
    }

    // Handle all other cases with default handler.
    return false;
  };

  BackHandler.addEventListener('hardwareBackPress', onBackPress);
}

export default setupCustomAndroidBackHandler;
