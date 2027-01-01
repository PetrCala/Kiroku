import React, {useCallback, useRef} from 'react';
import {useOnyx} from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import * as Block from '@userActions/Block';
import * as Friends from '@userActions/Friends';
import * as Nearby from '@userActions/Nearby';
import * as Privacy from '@userActions/Privacy';
import {useFirebase} from '@src/context/global/FirebaseContext';
import useCurrentUserDataVisibility from '@hooks/useCurrentUserDataVisibility';
import useLocalize from '@hooks/useLocalize';
import useNearbyFriends from '@hooks/useNearbyFriends';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import * as ErrorUtils from '@libs/ErrorUtils';
import useWindowDimensions from '@hooks/useWindowDimensions';
import ERRORS from '@src/ERRORS';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {PrivacyMetadata} from '@src/types/onyx';
import * as KirokuIcons from './Icon/KirokuIcons';
import type {PopoverMenuItem} from './PopoverMenu';
import PopoverMenu from './PopoverMenu';
import ConfirmModal from './ConfirmModal';
import showAlert from './Alert';

type ManageFriendPopoverProps = {
  /** Whether the modal is visible */
  isVisible: boolean;

  /** A callback function to close the modal */
  onClose: () => void;

  /** The user ID of the person whose profile this is */
  friendId: string;

  /** Whether they're a friend. Without it there's nothing to end or to hide. */
  isFriend: boolean;
};

function ManageFriendPopover({
  isVisible,
  onClose,
  friendId,
  isFriend,
}: ManageFriendPopoverProps) {
  const {auth} = useFirebase();
  const user = auth.currentUser;
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const dataVisibility = useCurrentUserDataVisibility();
  const fabRef = useRef<HTMLDivElement>(null);
  const {windowHeight} = useWindowDimensions();
  const [unfriendModalVisible, setUnfriendModalVisible] = React.useState(false);
  const [blockModalVisible, setBlockModalVisible] = React.useState(false);

  const isHidden = dataVisibility?.hidden_from?.[friendId] === true;
  const hideSelector = useCallback(
    (data: OnyxEntry<PrivacyMetadata>) => data?.hiddenFrom?.[friendId],
    [friendId],
  );
  const [hideState] = useOnyx(ONYXKEYS.PRIVACY_METADATA, {
    selector: hideSelector,
  });

  const handleToggleHidden = () => {
    if (!user) {
      return;
    }
    Privacy.setFriendDataHidden(friendId, !isHidden, hideState);
  };

  const {
    isAvailable: isNearbyAvailable,
    isOn: isNearbyOn,
    pickedFriendIDs,
  } = useNearbyFriends();
  const isPicked = isNearbyOn && pickedFriendIDs.includes(friendId);
  const handleToggleNearby = () => {
    if (!isNearbyOn) {
      // Nobody can be picked before this is on, on this device.
      Navigation.navigate(ROUTES.SETTINGS_PRIVACY_NEARBY_FRIENDS);
      return;
    }
    if (isPicked) {
      Nearby.turnOffNearbyFriend(friendId);
      return;
    }
    Nearby.turnOnNearbyFriends([friendId]).catch(() =>
      showAlert(
        translate('nearbyFriends.title'),
        translate('nearbyFriends.menu.failed'),
      ),
    );
  };

  const friendItems: PopoverMenuItem[] = [
    {
      text: isHidden
        ? translate('profileScreen.showDataToFriend')
        : translate('profileScreen.hideDataFromFriend'),
      icon: isHidden ? KirokuIcons.Eye : KirokuIcons.EyeDisabled,
      onSelected: handleToggleHidden,
    },
    ...(isNearbyAvailable
      ? [
          {
            text: translate(
              isPicked
                ? 'nearbyFriends.menu.turnOff'
                : 'nearbyFriends.menu.turnOn',
            ),
            icon: KirokuIcons.Location,
            onSelected: handleToggleNearby,
          },
        ]
      : []),
    {
      text: translate('profileScreen.unfriend'),
      icon: KirokuIcons.RemoveUser,
      onSelected: () => {
        setUnfriendModalVisible(true);
      },
    },
  ];

  const menuItems: PopoverMenuItem[] = [
    ...(isFriend ? friendItems : []),
    {
      text: translate('profileScreen.blockUser'),
      icon: KirokuIcons.Lock,
      onSelected: () => {
        setBlockModalVisible(true);
      },
    },
    // Report sits beside Block so the two moderation actions share one surface.
    // Both are for everybody: a friend request opens the profile of somebody who
    // isn't a friend.
    {
      text: translate('profileScreen.report'),
      icon: KirokuIcons.Info,
      onSelected: () => {
        Navigation.navigate(ROUTES.PROFILE_REPORT_USER.getRoute(friendId));
      },
    },
  ];

  const handleUnfriend = () => {
    (async () => {
      if (!user) {
        return;
      }
      try {
        Friends.unfriend(friendId);
      } catch (error) {
        ErrorUtils.raiseAppError(ERRORS.USER.COULD_NOT_UNFRIEND, error);
      } finally {
        setUnfriendModalVisible(false);
        Navigation.goBack();
      }
    })();
  };

  const handleBlock = () => {
    (async () => {
      if (!user) {
        return;
      }
      try {
        Block.blockUser(friendId);
      } catch (error) {
        ErrorUtils.raiseAppError(ERRORS.USER.COULD_NOT_BLOCK_USER, error);
      } finally {
        setBlockModalVisible(false);
        Navigation.goBack();
      }
    })();
  };

  // Only modals, so nothing here takes part in the screen's layout. A view that
  // grows would take half the height from a list beside it.
  return (
    <>
      <PopoverMenu
        headerText={translate(
          isFriend ? 'profileScreen.manageFriend' : 'common.manage',
        )}
        onClose={onClose}
        isVisible={isVisible}
        anchorPosition={styles.createMenuPositionSidebar(windowHeight)}
        onItemSelected={onClose}
        fromSidebarMediumScreen={false}
        menuItems={menuItems}
        withoutOverlay
        anchorRef={fabRef}
      />
      <ConfirmModal
        isVisible={unfriendModalVisible}
        title={translate('common.areYouSure')}
        prompt={translate('profileScreen.unfriendPrompt')}
        onCancel={() => {
          setUnfriendModalVisible(false);
        }}
        onConfirm={handleUnfriend}
        danger
      />
      <ConfirmModal
        isVisible={blockModalVisible}
        title={translate('profileScreen.blockUserTitle')}
        prompt={translate('profileScreen.blockUserPrompt')}
        onCancel={() => {
          setBlockModalVisible(false);
        }}
        onConfirm={handleBlock}
        danger
      />
    </>
  );
}

export default ManageFriendPopover;
