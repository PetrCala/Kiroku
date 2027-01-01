import React, {useRef, useState} from 'react';
import type {Ref} from 'react';
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  // eslint-disable-next-line no-restricted-imports -- only the type of a ref to the app's own Text
  Text as RNText,
} from 'react-native';
import {View} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Button from '@components/Button';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import {getLocalizedText} from '@libs/WhatsNew';
import type {ReleaseNotes} from '@libs/WhatsNew';
import CONST from '@src/CONST';
import ReleaseNotesItems from './ReleaseNotesItems';
import WhatsNewPictureFrame from './WhatsNewPictureFrame';

/** The smallest space under the button, on a phone without a home bar. */
const MIN_BOTTOM_SPACE = 20;

/** A scroll event for every frame, as the fade goes by where the list is. */
const SCROLL_EVENT_THROTTLE = 16;

/** How high each part has come out. */
type Heights = {
  /** The room above the button, which everything scrolls in */
  room?: number;

  /** "New in 1.0.8" and the headline, with the space around them */
  heading?: number;

  /** The first three lines */
  firstLines?: number;

  /** The heading and all the lines: everything but the picture */
  text?: number;
};

/** Where the list is, for the fade at its end. */
type Scroll = {offset: number; room: number; content: number};

/**
 * Whether the headline and the first three lines can be read under the picture
 * without scrolling (docs/whats-new.md, 8.2). Under the fade they can't, and
 * there is none where everything fits. `undefined` until all of it is laid out.
 */
function hasRoomForPicture(
  {room, heading, firstLines, text}: Heights,
  pictureHeight: number,
  fadeHeight: number,
): boolean | undefined {
  if (
    room === undefined ||
    heading === undefined ||
    firstLines === undefined ||
    text === undefined
  ) {
    return undefined;
  }
  const left = room - pictureHeight;
  return text <= left || heading + firstLines + fadeHeight <= left;
}

type WhatsNewScreenProps = {
  /** The release it's about */
  notes: ReleaseNotes;

  /** They're done with it */
  onClose: () => void;

  /** The headline, for whoever moves a screen reader to it */
  headlineRef?: Ref<RNText>;

  /** Continue is in view and takes no tap */
  isButtonResting?: boolean;
};

/**
 * What changed in a big release, as a whole screen (docs/whats-new.md, 8.1): a
 * picture where the release has one and the phone has the room, one sentence,
 * every line, and Continue, which is always in view.
 *
 * It's only the look. When it opens, how it comes and goes, and what it lies over
 * are for whoever puts it up, and it fills what it's put in.
 */
function WhatsNewScreen({
  notes,
  onClose,
  headlineRef,
  isButtonResting = false,
}: WhatsNewScreenProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate, preferredLocale} = useLocalize();
  const insets = useSafeAreaInsets();
  // On a desktop browser this is the width of the app's frame, not the window.
  const {windowWidth: appWidth} = useWindowDimensions();
  const {version, headline, picture} = notes;

  const [heights, setHeights] = useState<Heights>({});
  const keepHeight = (part: keyof Heights, event: LayoutChangeEvent) => {
    const {height} = event.nativeEvent.layout;
    setHeights(current =>
      current[part] === height ? current : {...current, [part]: height},
    );
  };
  const hasRoom = hasRoomForPicture(
    heights,
    styles.whatsNewPicture.height,
    styles.whatsNewFade.height,
  );
  // None of these heights may depend on the picture, or dropping it could bring it
  // back, and so on without end. What could do that is a scrollbar that takes up
  // room in a browser: it comes with the picture and wraps the text anew. So the
  // text is as wide as the whole room, whatever is in the room with it.
  const [roomWidth, setRoomWidth] = useState<number>();
  // That's also why the picture can be there from the start, with everything
  // unseen until it's known whether it stays.
  const isPictureShown = !!picture && hasRoom !== false;
  const isSettled = !picture || hasRoom !== undefined;

  // How much of the fade there is. It's whole while a line is cut, goes with the
  // finger over the empty space under the last one, and at the end there's none.
  const [fade, setFade] = useState(0);
  const scroll = useRef<Scroll>({offset: 0, room: 0, content: 0});
  const updateFade = (changed: Partial<Scroll>) => {
    scroll.current = {...scroll.current, ...changed};
    const {offset, room, content} = scroll.current;
    const below = room > 0 ? content - room - offset : 0;
    // Sizes on a screen are rounded, so less than a point is the end.
    setFade(below < 1 ? 0 : Math.min(1, below / styles.pb2.paddingBottom));
  };

  return (
    <View
      style={[
        styles.flex1,
        styles.w100,
        styles.alignSelfCenter,
        styles.appBG,
        StyleUtils.getMaximumWidth(appWidth),
        StyleUtils.getPaddingTop(insets.top),
      ]}
      testID="whats-new">
      <View style={styles.flex1}>
        <ScrollView
          style={[styles.flex1, !isSettled && styles.opacity0]}
          contentContainerStyle={[
            styles.flexGrow1,
            roomWidth !== undefined && StyleUtils.getWidthStyle(roomWidth),
            !isPictureShown && styles.justifyContentCenter,
          ]}
          // The fade already says that there's more.
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={SCROLL_EVENT_THROTTLE}
          onLayout={(event: LayoutChangeEvent) => {
            keepHeight('room', event);
            setRoomWidth(event.nativeEvent.layout.width);
            updateFade({room: event.nativeEvent.layout.height});
          }}
          onContentSizeChange={(_width: number, height: number) =>
            updateFade({content: height})
          }
          onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) =>
            updateFade({offset: event.nativeEvent.contentOffset.y})
          }
          testID="whats-new-scroll">
          {isPictureShown ? <WhatsNewPictureFrame picture={picture} /> : null}
          <View
            style={[styles.ph5, styles.pb2]}
            onLayout={event => keepHeight('text', event)}
            testID="whats-new-text">
            <View
              style={[styles.pt5, styles.pb5]}
              onLayout={event => keepHeight('heading', event)}
              testID="whats-new-heading">
              <Text style={styles.whatsNewVersion}>
                {translate('whatsNew.newIn', {version})}
              </Text>
              <Text
                ref={headlineRef}
                role={CONST.ROLE.HEADING}
                // The web can move the focus here, but Tab doesn't stop at it,
                // and it gets neither the app's focus ring nor the browser's.
                tabIndex={-1}
                dataSet={{programmaticFocus: true}}
                style={[
                  styles.textHeadlineH1,
                  styles.headingWithoutRing,
                  styles.mt1Half,
                ]}
                testID="whats-new-headline">
                {getLocalizedText(headline, preferredLocale)}
              </Text>
            </View>
            <ReleaseNotesItems
              notes={notes}
              onFirstLinesLayout={event => keepHeight('firstLines', event)}
            />
          </View>
        </ScrollView>
        {fade > 0 && (
          <View
            style={[
              styles.whatsNewFade,
              styles.pointerEventsNone,
              StyleUtils.getOpacityStyle(fade),
            ]}
            testID="whats-new-fade">
            <LinearGradient
              colors={[
                StyleUtils.getColorWithOpacity(theme.appBG, 0),
                theme.appBG,
              ]}
              style={styles.flex1}
            />
          </View>
        )}
      </View>
      <View
        style={[
          styles.ph5,
          styles.pt4,
          isButtonResting && styles.pointerEventsNone,
          StyleUtils.getPaddingBottom(
            Math.max(insets.bottom, MIN_BOTTOM_SPACE),
          ),
        ]}
        testID="whats-new-footer">
        <Button
          large
          success
          text={translate('common.continue')}
          onPress={onClose}
          testID="whats-new-continue"
        />
      </View>
    </View>
  );
}

WhatsNewScreen.displayName = 'WhatsNewScreen';

export default WhatsNewScreen;
export type {WhatsNewScreenProps};
