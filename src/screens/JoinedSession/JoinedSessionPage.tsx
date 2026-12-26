import {useFocusEffect} from '@react-navigation/native';
import {FlashList} from '@shopify/flash-list';
import type {ListRenderItemInfo} from '@shopify/flash-list';
import React, {useCallback, useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import LeaveJoinedSessionModal from '@components/JoinedSession/LeaveJoinedSessionModal';
import {useUserData} from '@components/OnyxProvider';
import {
  getFeedCardType,
  getFeedItemKey,
} from '@components/SessionFeed/feedList';
import getFeedPerson from '@components/SessionFeed/getFeedPerson';
import openFeedSession from '@components/SessionFeed/openFeedSession';
import SessionFeedCard from '@components/SessionFeed/SessionFeedCard';
import SessionFeedMenu from '@components/SessionFeed/SessionFeedMenu';
import Text from '@components/Text';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import type {JoinedPageState} from '@hooks/useJoinedPage';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import type {SessionFeedItem} from '@libs/SessionFeed';
import ROUTES from '@src/ROUTES';

/** How often "now" moves on, for a session that's still running. */
const CLOCK_INTERVAL = 60 * 1000;

/** Cards never push what's being read up or down, as on Home. */
const MAINTAIN_VISIBLE_CONTENT_POSITION = {disabled: true};

/** A person's own page of their session. The user's running one is the live screen. */
function openPart(item: SessionFeedItem): void {
  if (item.isOwn && item.session.ongoing) {
    Navigation.navigate(ROUTES.DRINKING_SESSION_LIVE.getRoute(item.sessionId));
    return;
  }
  openFeedSession(item);
}

type JoinedSessionPageProps = {
  state: Pick<
    JoinedPageState,
    'parts' | 'others' | 'ownSessionId' | 'hasLoaded' | 'refresh'
  >;
};

/**
 * Everybody's session as their ordinary feed card, the user's own first, and
 * under them who else was there and the way out (docs/joined-sessions.md, 8.2).
 * Both only for somebody who was in it.
 */
function JoinedSessionPage({state}: JoinedSessionPageProps) {
  const {parts, others, ownSessionId, hasLoaded, refresh} = state;
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const userDataList = useUserData();
  const ownPreferences = useCurrentUserPreferences();
  const [isLeaveVisible, setIsLeaveVisible] = useState(false);

  // One "now" for every card, so they agree across the list.
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
      const clock = setInterval(() => setNow(Date.now()), CLOCK_INTERVAL);
      return () => clearInterval(clock);
    }, []),
  );

  const [isPulling, setIsPulling] = useState(false);
  const onPull = () => {
    setIsPulling(true);
    setNow(Date.now());
    refresh().finally(() => setIsPulling(false));
  };

  const [menuItem, setMenuItem] = useState<SessionFeedItem>();
  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const openMenu = useCallback((item: SessionFeedItem) => {
    setMenuItem(item);
    setIsMenuVisible(true);
  }, []);

  const renderItem = useCallback(
    ({item: part}: ListRenderItemInfo<SessionFeedItem>) => {
      const {item, profile, preferences} = getFeedPerson(
        part,
        userDataList,
        ownPreferences,
      );
      // What the menu does takes a finished session.
      const isRunningHere = item.isOwn && !!item.session.ongoing;
      return (
        <View style={styles.ph4} testID={`joined-page-part-${item.ownerID}`}>
          <SessionFeedCard
            item={item}
            profile={profile}
            preferences={preferences}
            now={now}
            onOpen={openPart}
            onOpenMenu={isRunningHere ? undefined : openMenu}
          />
        </View>
      );
    },
    [userDataList, ownPreferences, now, openMenu, styles.ph4],
  );

  const isInIt = ownSessionId !== undefined;
  const otherNames = others
    .map(({profile}) => profile.display_name)
    .filter(name => name !== '')
    .sort((a, b) => a.localeCompare(b));
  const isWithSomebody = parts.length > 1 || others.length > 0;

  return (
    <>
      <FlashList
        data={parts}
        renderItem={renderItem}
        keyExtractor={getFeedItemKey}
        getItemType={getFeedCardType}
        ListFooterComponent={
          isInIt ? (
            <View style={[styles.ph4, styles.pt2, styles.gap4]}>
              {otherNames.length > 0 && (
                <Text style={styles.mutedTextLabel} testID="joined-page-others">
                  {translate('joinedSessionPage.alsoThere', {
                    people: translate('homeScreen.feed.joined.people', {
                      names: otherNames,
                    }),
                  })}
                </Text>
              )}
              {!!hasLoaded && !isWithSomebody && (
                <Text style={styles.mutedTextLabel} testID="joined-page-alone">
                  {translate('joinedSessionPage.alone')}
                </Text>
              )}
              {!!isWithSomebody && (
                <Button
                  large
                  text={translate('joinedSessionPage.leave')}
                  onPress={() => setIsLeaveVisible(true)}
                  testID="joined-leave"
                />
              )}
            </View>
          ) : null
        }
        refreshing={isPulling}
        onRefresh={onPull}
        maintainVisibleContentPosition={MAINTAIN_VISIBLE_CONTENT_POSITION}
        contentContainerStyle={[styles.pt2, styles.pb5]}
        showsVerticalScrollIndicator={false}
        testID="joined-page"
      />
      {!!menuItem && (
        <SessionFeedMenu
          item={menuItem}
          profile={userDataList?.[menuItem.ownerID]?.profile}
          isVisible={isMenuVisible}
          onClose={() => setIsMenuVisible(false)}
        />
      )}
      {!!isInIt && (
        <LeaveJoinedSessionModal
          sessionId={ownSessionId}
          isVisible={isLeaveVisible}
          onClose={() => setIsLeaveVisible(false)}
          onLeft={() => Navigation.goBack(ROUTES.HOME)}
        />
      )}
    </>
  );
}

JoinedSessionPage.displayName = 'JoinedSessionPage';

export default JoinedSessionPage;
