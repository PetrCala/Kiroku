import type {StackScreenProps} from '@react-navigation/stack';
import React from 'react';
import {View} from 'react-native';
import JoinSessionLayout from '@components/SharedSession/JoinSessionLayout';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useGroupLinkStash from '@hooks/useGroupLinkStash';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {normalizeGroupCode} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {
  AuthScreensParamList,
  PublicScreensParamList,
} from '@libs/Navigation/types';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';

type JoinGroupScreenProps =
  | StackScreenProps<PublicScreensParamList, typeof SCREENS.GROUP_JOIN>
  | StackScreenProps<AuthScreensParamList, typeof SCREENS.GROUP_INVITED>;

/**
 * Joining a group (docs/groups.md, 4.5): where its link leads (`g/<code>`, also
 * what its QR code holds), in both root stacks, and where an invite to it leads
 * (`groups/<id>/invited`), signed in only. Signed out it keeps the link through
 * sign-up. With groups off it says that joining isn't available yet.
 *
 * TODO: with groups on, only the header is here. The body is the next piece.
 */
function JoinGroupScreen({route}: JoinGroupScreenProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const isEnabled = useGroupsEnabled();
  const {auth} = useFirebase();
  const isSignedIn = !!auth?.currentUser?.uid;
  const code =
    route.params && 'code' in route.params
      ? normalizeGroupCode(route.params.code)
      : undefined;
  useGroupLinkStash(code, isSignedIn);

  return (
    <JoinSessionLayout
      testID={JoinGroupScreen.displayName}
      title={translate('groups.screenTitle')}
      onBack={() =>
        isSignedIn ? Navigation.goBack(ROUTES.HOME) : Navigation.goBack()
      }>
      {isEnabled ? null : (
        <View
          style={[styles.w100, styles.alignItemsCenter]}
          testID="group-join-unavailable">
          <Text style={[styles.headerText, styles.textAlignCenter, styles.mb3]}>
            {translate('groups.unavailableTitle')}
          </Text>
          <Text style={[styles.textNormal, styles.textAlignCenter]}>
            {translate('groups.unavailable')}
          </Text>
        </View>
      )}
    </JoinSessionLayout>
  );
}

JoinGroupScreen.displayName = 'JoinGroupScreen';

export default JoinGroupScreen;
