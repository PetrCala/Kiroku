import React from 'react';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import SessionFeedFloatingButton from './SessionFeedFloatingButton';

const ARROW_SIZE = 12;

type BackToTopButtonProps = {
  /** Whether it shows. When that is, is up to `useBackToTopButton`. */
  isVisible: boolean;

  /** How far above the bottom of Home it sits */
  bottom: number;

  onPress: () => void;
};

/**
 * "Back to the top", for a user who is deep in the feed and turns back up
 * (docs/session-feed.md, 8.2).
 */
function BackToTopButton({isVisible, bottom, onPress}: BackToTopButtonProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const label = translate('homeScreen.feed.backToTop');

  return (
    <SessionFeedFloatingButton
      accessibilityLabel={label}
      isVisible={isVisible}
      bottom={bottom}
      onPress={onPress}
      style={[styles.pl3, styles.pr4]}
      testID="session-feed-back-to-top">
      <Icon
        src={KirokuIcons.ArrowUp}
        width={ARROW_SIZE}
        height={ARROW_SIZE}
        fill={theme.icon}
      />
      <Text
        style={[styles.textLabel, styles.textStrong, styles.flexShrink1]}
        numberOfLines={1}>
        {label}
      </Text>
    </SessionFeedFloatingButton>
  );
}

BackToTopButton.displayName = 'BackToTopButton';

export default BackToTopButton;
