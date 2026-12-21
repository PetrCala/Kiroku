import React, {useState} from 'react';
import type {ReactNode} from 'react';
import {StyleSheet, View} from 'react-native';
import FixedFooter from '@components/FixedFooter';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import useThemeStyles from '@hooks/useThemeStyles';

const localStyles = StyleSheet.create({
  // One column for the body and the footer, so on a wide screen the buttons
  // line up with the text they act on.
  column: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
  },
});

type JoinSessionLayoutProps = {
  /** Test ID of the screen */
  testID: string;

  /** The header's title */
  title: string;

  /** Where the header's back button goes */
  onBack: () => void;

  /** The screen's body, centred in a column */
  children: ReactNode;

  /** The actions fixed at the bottom, under the body, if there are any */
  footer?: ReactNode;
};

/**
 * The frame of the Join and invite screens, the same in every state.
 *
 * With actions to offer, it's laid out like the app's other full screens that
 * end in a choice (`VerifyEmailModal`): the actions at the bottom, and the
 * body in the middle of the room above them, so a short one doesn't leave a
 * gap over the buttons. A body that doesn't fit (a small phone, large text)
 * scrolls, and the bottom bar's line shows over the actions then: what's
 * below the edge can be the choice about the user's own live session, and
 * without the line nothing would say there is more.
 */
function JoinSessionLayout({
  testID,
  title,
  onBack,
  children,
  footer,
}: JoinSessionLayoutProps) {
  const styles = useThemeStyles();
  const [roomHeight, setRoomHeight] = useState(0);
  const [bodyHeight, setBodyHeight] = useState(0);
  // Heights come in fractions of a pixel, so a body that just fits can
  // measure a hair taller than its room.
  const isBodyCut = roomHeight > 0 && bodyHeight > roomHeight + 1;

  return (
    <ScreenWrapper
      testID={testID}
      // The actions say it themselves, above the button it greys out. The
      // wrapper's own line would come second, below them.
      shouldShowOfflineIndicator={!footer}>
      <HeaderWithBackButton
        title={title}
        onBackButtonPress={onBack}
        shouldAlignTitleStart
      />
      <ScrollView
        onLayout={event => setRoomHeight(event.nativeEvent.layout.height)}
        onContentSizeChange={(_width, height) => setBodyHeight(height)}
        contentContainerStyle={[
          styles.flexGrow1,
          styles.alignItemsCenter,
          !!footer && styles.justifyContentCenter,
          styles.p5,
        ]}>
        <View style={localStyles.column}>{children}</View>
      </ScrollView>
      {footer ? (
        <FixedFooter
          style={[
            styles.pt3,
            styles.alignItemsCenter,
            isBodyCut && styles.borderTop,
          ]}>
          <View style={localStyles.column}>{footer}</View>
        </FixedFooter>
      ) : null}
    </ScreenWrapper>
  );
}

JoinSessionLayout.displayName = 'JoinSessionLayout';

export default JoinSessionLayout;
