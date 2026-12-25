import React, {useState} from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PlusHero from '@components/Plus/PlusHero';
import {PressableWithFeedback} from '@components/Pressable';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useResponsiveLayout from '@hooks/useResponsiveLayout';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import Navigation from '@libs/Navigation/Navigation';
import variables from '@styles/variables';
import ROUTES from '@src/ROUTES';
import type {SessionColorPalette} from '@src/types/onyx';

/** Higher than this share of the window, the footer scrolls with the rest. */
const MAX_FOOTER_SHARE = 0.4;
/** The space under the last thing on a phone without a home bar. */
const BOTTOM_SPACE = 26;
/** From the status bar to the control in the corner. */
const CORNER_TOP = 14;

type PlusPageLayoutProps = {
  title: string;

  /** An offer is closed with an X, and a place is left with an arrow. */
  isOffer: boolean;

  /** The palette the calendar wears. Without one it goes through all of them. */
  palette?: SessionColorPalette;

  /** What stays at the bottom while the rest scrolls. */
  footer?: ReactNode;

  children: ReactNode;

  testID: string;
};

/**
 * What the page of Kiroku Plus looks like for everybody: the calendar with the
 * coin, a headline, and a way out that's there from the first frame.
 */
function PlusPageLayout({
  title,
  isOffer,
  palette,
  footer,
  children,
  testID,
}: PlusPageLayoutProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {windowWidth, windowHeight} = useWindowDimensions();
  const {shouldUseNarrowLayout} = useResponsiveLayout();
  const insets = useSafeAreaInsets();
  const [footerHeight, setFooterHeight] = useState(0);

  const width = shouldUseNarrowLayout ? windowWidth : variables.sideBarWidth;
  const bottomSpace = Math.max(insets.bottom, BOTTOM_SPACE);
  // On a small phone with large text it would leave no room to read what is
  // sold.
  const isFooterFixed = footerHeight <= windowHeight * MAX_FOOTER_SHARE;

  const footerView = !!footer && (
    <View
      onLayout={({nativeEvent}) => setFooterHeight(nativeEvent.layout.height)}
      style={[
        styles.plusFooter,
        isFooterFixed && styles.plusHairline,
        StyleUtils.getPaddingBottom(bottomSpace),
      ]}
      testID="plus-footer">
      {footer}
    </View>
  );

  return (
    <ScreenWrapper
      includePaddingTop={false}
      includeSafeAreaPaddingBottom={false}
      shouldShowOfflineIndicator={false}
      testID={testID}>
      <ScrollView
        contentContainerStyle={
          footer && isFooterFixed
            ? styles.pb5
            : !footer && StyleUtils.getPaddingBottom(bottomSpace)
        }>
        <PlusHero width={width} topInset={insets.top} palette={palette} />
        <View style={styles.ph5}>
          <Text style={styles.plusTitle} accessibilityRole="header">
            {title}
          </Text>
          {children}
        </View>
        {!isFooterFixed && footerView}
      </ScrollView>
      {!!isFooterFixed && footerView}
      <PressableWithFeedback
        accessibilityLabel={translate(isOffer ? 'common.close' : 'common.back')}
        role="button"
        onPress={() => Navigation.goBack(ROUTES.SETTINGS)}
        wrapperStyle={[
          styles.plusCorner,
          StyleUtils.getTop(insets.top + CORNER_TOP),
          isOffer ? styles.plusCornerRight : styles.plusCornerLeft,
        ]}
        style={styles.plusCornerButton}>
        <View style={styles.plusCornerDisc}>
          <Icon
            src={isOffer ? KirokuIcons.Close : KirokuIcons.BackArrow}
            fill={theme.text}
            width={variables.iconSizeSmall}
            height={variables.iconSizeSmall}
          />
        </View>
      </PressableWithFeedback>
    </ScreenWrapper>
  );
}

PlusPageLayout.displayName = 'PlusPageLayout';

export default PlusPageLayout;
