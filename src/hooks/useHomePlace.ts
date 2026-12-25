import {useNavigation} from '@react-navigation/native';
import {useEffect} from 'react';
import * as HomeLook from '@libs/Plus/homeLook';

/**
 * Says when Home is in front and when another screen is, for what goes by that
 * without rendering (`@libs/Plus/homeLook`). Only for Home itself.
 */
function useHomePlace(): void {
  const navigation = useNavigation();
  useEffect(() => {
    const follow = () =>
      navigation.isFocused() ? HomeLook.enterHome() : HomeLook.leaveHome();
    follow();
    const stopFocus = navigation.addListener('focus', follow);
    const stopBlur = navigation.addListener('blur', follow);
    return () => {
      stopFocus();
      stopBlur();
    };
  }, [navigation]);
}

export default useHomePlace;
