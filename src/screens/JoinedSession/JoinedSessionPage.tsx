import {useFocusEffect} from '@react-navigation/native';
import React, {useCallback, useState} from 'react';
import {RefreshControl, View} from 'react-native';
import Button from '@components/Button';
import getJoinedPageParts, {
  getJoinedPageOthers,
} from '@components/JoinedSession/getJoinedPageParts';
import JoinedPageOthers from '@components/JoinedSession/JoinedPageOthers';
import JoinedPageRow from '@components/JoinedSession/JoinedPageRow';
import LeaveJoinedSessionModal from '@components/JoinedSession/LeaveJoinedSessionModal';
import {useUserData} from '@components/OnyxProvider';
import ScrollView from '@components/ScrollView';
import JoinedFeedPhotos from '@components/SessionFeed/JoinedFeedPhotos';
import openFeedProfile from '@components/SessionFeed/openFeedProfile';
import openFeedSession from '@components/SessionFeed/openFeedSession';
import SessionFeedMenu from '@components/SessionFeed/SessionFeedMenu';
import Text from '@components/Text';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useJoinedEntriesAge from '@hooks/useJoinedEntriesAge';
import type {JoinedPageState} from '@hooks/useJoinedPage';
import useJoinedSession from '@hooks/useJoinedSession';
import useLocalize from '@hooks/useLocalize';
import useOpenJoinedSession from '@hooks/useOpenJoinedSession';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import type {SessionFeedItem} from '@libs/SessionFeed';
import ROUTES from '@src/ROUTES';
import type {JoinedSessionId} from '@src/types/onyx';

/** How often "now" moves on, for a session that's still running. */
const CLOCK_INTERVAL = 60 * 1000;

/** A person's own page of their session. The user's running one is the live screen. */
function openPart(item: SessionFeedItem): void {
  if (item.isOwn && item.session.ongoing) {
    Navigation.navigate(ROUTES.DRINKING_SESSION_LIVE.getRoute(item.sessionId));
    return;
  }
  openFeedSession(item);
}

type JoinedSessionPageProps = {
  joinedID: JoinedSessionId;

  state: Pick<
    JoinedPageState,
    'parts' | 'others' | 'ownSessionId' | 'hasLoaded' | 'refresh'
  >;
};

/**
 * The joint card of the feed opened up (docs/joined-sessions.md, 8.2):
 * everybody's photos, a row for each, the user's own first, and then who else was
 * there. Under the card is the way out. The last two are only for somebody who
 * was in it.
 */
function JoinedSessionPage({joinedID, state}: JoinedSessionPageProps) {
  const {parts: items, ownSessionId, hasLoaded, refresh} = state;
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const userDataList = useUserData();
  const ownPreferences = useCurrentUserPreferences();
  const [isLeaveVisible, setIsLeaveVisible] = useState(false);

  // One "now" for every row, so that they agree.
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
  const openMenu = (item: SessionFeedItem) => {
    setMenuItem(item);
    setIsMenuVisible(true);
  };

  // Neither of the two is here for somebody who isn't in the link.
  const joined = useJoinedSession(joinedID);
  const isInIt = ownSessionId !== undefined;
  const others = isInIt ? getJoinedPageOthers(state.others, joined) : [];
  // Only the link says where somebody without a session here stands.
  useOpenJoinedSession(others.length > 0 ? joinedID : undefined);

  const {asOf, statedAsOf} = useJoinedEntriesAge(joinedID, hasLoaded);
  const parts = getJoinedPageParts(
    items,
    joined,
    userDataList,
    ownPreferences,
    now,
  );
  const people = parts.map(({person}) => person);
  const hasPhotos = items.some(
    ({session}) => Object.keys(session.photos ?? {}).length > 0,
  );
  const isRunning =
    parts.some(({isLive}) => isLive) ||
    others.some(({standing}) => standing?.isLive);
  const isWithSomebody = parts.length > 1 || others.length > 0;

  return (
    <>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={isPulling} onRefresh={onPull} />
        }
        contentContainerStyle={[styles.pt2, styles.pb5, styles.ph4]}
        showsVerticalScrollIndicator={false}
        testID="joined-page">
        <View style={styles.sessionFeedCard}>
          {!!hasPhotos && (
            <JoinedFeedPhotos joinedID={joinedID} people={people} now={now} />
          )}
          {parts.map((part, index) => {
            const {item} = part.person;
            // What the menu does takes a finished session.
            const isRunningHere = item.isOwn && !!item.session.ongoing;
            return (
              <JoinedPageRow
                key={item.sessionId}
                part={part}
                now={now}
                asOf={asOf}
                statedAsOf={statedAsOf}
                isRunning={isRunning}
                isAtBottom={others.length === 0 && index === parts.length - 1}
                onOpen={openPart}
                onOpenProfile={openFeedProfile}
                onOpenMenu={isRunningHere ? undefined : openMenu}
              />
            );
          })}
          {others.length > 0 && (
            <JoinedPageOthers
              people={others}
              isRunning={isRunning}
              statedAsOf={statedAsOf}
            />
          )}
        </View>
        {!!isInIt && !!hasLoaded && !isWithSomebody && (
          <Text
            style={[styles.mutedTextLabel, styles.pt2]}
            testID="joined-page-alone">
            {translate('joinedSessionPage.alone')}
          </Text>
        )}
        {!!isInIt && !!isWithSomebody && (
          <View style={styles.pt2}>
            <Button
              large
              text={translate('joinedSessionPage.leave')}
              onPress={() => setIsLeaveVisible(true)}
              testID="joined-leave"
            />
          </View>
        )}
      </ScrollView>
      {!!menuItem && (
        <SessionFeedMenu
          item={menuItem}
          profile={userDataList?.[menuItem.ownerID]?.profile}
          preferences={
            menuItem.isOwn
              ? ownPreferences
              : userDataList?.[menuItem.ownerID]?.preferences
          }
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
