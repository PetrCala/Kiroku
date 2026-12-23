import React, {useCallback, useEffect, useState} from 'react';
import {Share, View} from 'react-native';
import BottomActionBar from '@components/BottomActionBar';
import Button from '@components/Button';
import FlexibleLoadingIndicator from '@components/FlexibleLoadingIndicator';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import QRCodePanel, {QR_PANEL_PADDING} from '@components/QRCodePanel';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import {getGroupLink} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import {copyToClipboard} from '@libs/StringUtilsKiroku';
import variables from '@styles/variables';
import {fetchGroupCode, getGroupErrorKind} from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {Group, GroupID} from '@src/types/onyx';
import GroupTile from './GroupTile';

/** Largest QR edge: big enough to scan from across a table. */
const QR_MAX_SIZE = 260;

/** Screen padding, card padding and the QR panel's white margin combined. */
const QR_HORIZONTAL_INSET = 112;

/** How long "Link copied" shows. */
const COPIED_FEEDBACK_MS = 2000;

type GroupInviteViewProps = {
  groupID: GroupID;
  group: Group;
};

/**
 * The ways into a group for somebody who's here, and for somebody who isn't
 * (docs/groups.md, 4.4): the QR code, the link under it to copy or to share, and
 * picking friends. The code isn't stored, so it's asked for on every open, which
 * also picks up one that was reset in the meantime.
 */
function GroupInviteView({groupID, group}: GroupInviteViewProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {windowWidth} = useWindowDimensions();
  const {isOffline} = useNetwork();
  const [code, setCode] = useState<string>();
  const [errorKind, setErrorKind] = useState<GroupErrorKind>();
  const [copiedFrom, setCopiedFrom] = useState<'row' | 'share'>();

  const requestCode = useCallback(() => {
    fetchGroupCode(groupID)
      .then(newCode => {
        setCode(newCode);
        setErrorKind(undefined);
      })
      .catch((error: unknown) => setErrorKind(getGroupErrorKind(error)));
  }, [groupID]);

  // On open, and again whenever the connection comes back.
  useEffect(() => {
    if (isOffline) {
      return;
    }
    requestCode();
  }, [isOffline, requestCode]);

  useEffect(() => {
    if (!copiedFrom) {
      return;
    }
    const timer = setTimeout(
      () => setCopiedFrom(undefined),
      COPIED_FEEDBACK_MS,
    );
    return () => clearTimeout(timer);
  }, [copiedFrom]);

  // Somebody can take the right to invite away while this is open.
  const isDenied = errorKind === 'not_allowed';
  const link = code && !isDenied ? getGroupLink(code) : undefined;

  const retry = () => {
    setErrorKind(undefined);
    requestCode();
  };

  const copyLink = (from: 'row' | 'share') => {
    if (!link) {
      return;
    }
    copyToClipboard(link);
    setCopiedFrom(from);
  };

  // The message carries the link itself, so every target gets it once. Where
  // there is no share sheet (many desktop browsers), the link is copied. A
  // browser's share sheet the user closed rejects with `AbortError`: they chose
  // not to share, so nothing is copied.
  const shareLink = () => {
    if (!link) {
      return;
    }
    Share.share({
      message: translate('groups.invite.shareMessage', {
        groupName: group.name,
        link,
      }),
    }).catch((error: unknown) => {
      if ((error as {name?: unknown} | null)?.name === 'AbortError') {
        return;
      }
      copyLink('share');
    });
  };

  const qrSize = Math.min(QR_MAX_SIZE, windowWidth - QR_HORIZONTAL_INSET);

  const renderPlaceholder = () => {
    if (isDenied) {
      return (
        <Text
          style={[styles.textNormal, styles.textAlignCenter]}
          testID="group-invite-denied">
          {translate('groups.invite.onlyAdmins')}
        </Text>
      );
    }
    if (isOffline || errorKind === 'offline') {
      return (
        <Text
          style={[styles.textNormal, styles.textAlignCenter]}
          testID="group-invite-offline">
          {translate('groups.invite.offline')}
        </Text>
      );
    }
    if (errorKind) {
      return (
        <>
          <Text
            style={[styles.textNormal, styles.textAlignCenter]}
            testID="group-invite-error">
            {translate('groups.invite.couldNotLoad')}
          </Text>
          <View style={styles.mt4}>
            <Button
              large
              text={translate('groups.tryAgain')}
              onPress={retry}
              testID="group-invite-retry"
            />
          </View>
        </>
      );
    }
    return (
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={translate('groups.loading')}
        testID="group-invite-loading">
        <FlexibleLoadingIndicator />
      </View>
    );
  };

  return (
    <>
      <ScrollView
        contentContainerStyle={[
          styles.flexGrow1,
          styles.alignItemsCenter,
          styles.p5,
        ]}>
        <View style={styles.groupInviteColumn}>
          <View style={styles.groupInviteCard}>
            <GroupTile icon={group.icon} name={group.name} size={52} />
            <Text
              style={[
                styles.textHeadlineH2,
                styles.textAlignCenter,
                styles.mt3,
              ]}
              numberOfLines={2}
              testID="group-invite-name">
              {group.name}
            </Text>
            <Text
              style={[
                styles.groupRowDetail,
                styles.textAlignCenter,
                styles.mt1,
                styles.mb4,
              ]}>
              {translate('groups.invite.scanToJoin')}
            </Text>
            {link ? (
              <QRCodePanel
                value={link}
                size={qrSize}
                accessibilityLabel={translate('groups.invite.qrCodeLabel')}
                testID="group-invite-qr"
              />
            ) : (
              // As tall as the code with its margin, so nothing moves for it.
              <View
                style={[
                  styles.alignItemsCenter,
                  styles.justifyContentCenter,
                  StyleUtils.getWidthAndHeightStyle(
                    qrSize + 2 * QR_PANEL_PADDING,
                  ),
                ]}>
                {renderPlaceholder()}
              </View>
            )}
          </View>
          <PressableWithFeedback
            accessibilityLabel={translate(
              copiedFrom
                ? 'groups.invite.linkCopied'
                : 'groups.invite.copyLink',
            )}
            accessibilityRole={CONST.ROLE.BUTTON}
            onPress={() => copyLink('row')}
            disabled={!link}
            style={[
              styles.groupLinkRow,
              !link && styles.opacitySemiTransparent,
            ]}
            testID="group-invite-copy">
            <Icon
              src={KirokuIcons.Link}
              width={variables.iconSizeSmall}
              height={variables.iconSizeSmall}
              fill={theme.icon}
            />
            <Text
              style={[styles.groupRowDetail, styles.flex1]}
              numberOfLines={1}
              testID="group-invite-link">
              {copiedFrom || !link
                ? translate(
                    copiedFrom
                      ? 'groups.invite.linkCopied'
                      : 'groups.invite.copyLink',
                  )
                : link.replace(/^https?:\/\//, '')}
            </Text>
            <Icon
              src={copiedFrom ? KirokuIcons.Checkmark : KirokuIcons.Copy}
              width={variables.iconSizeNormal}
              height={variables.iconSizeNormal}
              fill={copiedFrom ? theme.text : theme.icon}
            />
          </PressableWithFeedback>
          <Text style={[styles.textNormal, styles.textAlignCenter]}>
            {translate('groups.invite.explain')}
          </Text>
        </View>
      </ScrollView>
      {/* Two buttons share the bar, each half of it, as for a shared session. */}
      <BottomActionBar containerStyle={styles.gap2}>
        <View style={styles.flex1}>
          <Button
            large
            success
            style={styles.buttonLargeSuccess}
            text={translate(
              copiedFrom === 'share'
                ? 'groups.invite.linkCopied'
                : 'groups.invite.shareLink',
            )}
            onPress={shareLink}
            isDisabled={!link}
            testID="group-invite-share"
          />
        </View>
        <View style={styles.flex1}>
          <Button
            large
            style={styles.buttonLarge}
            text={translate('groups.invite.pickFriends')}
            onPress={() =>
              Navigation.navigate(ROUTES.GROUP_INVITE_FRIENDS.getRoute(groupID))
            }
            isDisabled={isDenied}
            testID="group-invite-pick-friends"
          />
        </View>
      </BottomActionBar>
    </>
  );
}

GroupInviteView.displayName = 'GroupInviteView';

export default GroupInviteView;
