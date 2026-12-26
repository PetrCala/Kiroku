import React, {useRef} from 'react';
import type {View} from 'react-native';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PopoverMenu from '@components/PopoverMenu';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';

type FriendSuggestionsMenuProps = {
  isVisible: boolean;

  onClose: () => void;

  onHide: () => void;

  onOpenSettings: () => void;
};

/** What "..." beside "People you may know" opens. */
function FriendSuggestionsMenu({
  isVisible,
  onClose,
  onHide,
  onOpenSettings,
}: FriendSuggestionsMenuProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {windowHeight} = useWindowDimensions();
  const anchorRef = useRef<View>(null);

  return (
    <PopoverMenu
      isVisible={isVisible}
      onClose={onClose}
      onItemSelected={onClose}
      menuItems={[
        {
          text: translate('friendSuggestions.menu.hide'),
          icon: KirokuIcons.EyeDisabled,
          iconFill: theme.icon,
          onSelected: onHide,
        },
        {
          text: translate('friendSuggestions.menu.settings'),
          icon: KirokuIcons.Gear,
          iconFill: theme.icon,
          onSelected: onOpenSettings,
        },
      ]}
      anchorPosition={styles.createMenuPositionSidebar(windowHeight)}
      anchorRef={anchorRef}
      fromSidebarMediumScreen={false}
    />
  );
}

FriendSuggestionsMenu.displayName = 'FriendSuggestionsMenu';

export default FriendSuggestionsMenu;
