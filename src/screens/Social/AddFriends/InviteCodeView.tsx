import React, {useCallback, useEffect, useState} from 'react';
import {Share, View} from 'react-native';
import BottomActionBar from '@components/BottomActionBar';
import Button from '@components/Button';
import FlexibleLoadingIndicator from '@components/FlexibleLoadingIndicator';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import ProfileImage from '@components/ProfileImage';
import QRCodePanel from '@components/QRCodePanel';
import {PressableWithFeedback} from '@components/Pressable';
import ScrollView from '@components/ScrollView';
import {SupporterBadgeForUser} from '@components/SupporterBadge';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import {getInviteLink} from '@libs/FriendInviteUtils';
import {copyToClipboard} from '@libs/StringUtilsKiroku';
import variables from '@styles/variables';
import * as FriendInvite from '@userActions/FriendInvite';
import CONST from '@src/CONST';

type InviteCodeViewProps = {
  /** Whether the invite link is being reset (from the hub's menu) */
  isResetting: boolean;

  /** Whether the last reset attempt failed */
  hasResetFailed: boolean;
};

/** Largest QR edge: easy to scan from arm's length, still fits small phones. */
const QR_MAX_SIZE = 220;

/** Screen padding, card padding and the QR panel's quiet zone combined. */
const QR_HORIZONTAL_INSET = 128;

/** How long the copy row reads "Link copied". */
const COPIED_FEEDBACK_MS = 2000;

// Decorative drink glyphs tiled across the pass band.
const BAND_GLYPHS = [KirokuIcons.Beer, KirokuIcons.Wine, KirokuIcons.Cocktail];
const BAND_SLOTS = Array.from({length: 14}, (_, slot) => ({
  id: `band-glyph-${slot}`,
  src: BAND_GLYPHS[slot % BAND_GLYPHS.length],
}));

/** The pass card's brand band: faint drink glyphs on the brand color. */
function DrinkPatternBand() {
  const styles = useThemeStyles();
  const theme = useTheme();
  return (
    <View
      style={styles.inviteCodeBand}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      {BAND_SLOTS.map(slot => (
        <View key={slot.id} style={styles.inviteCodeBandGlyph}>
          <Icon
            src={slot.src}
            width={variables.iconSizeSmall}
            height={variables.iconSizeSmall}
            fill={theme.textOnBrand}
          />
        </View>
      ))}
    </View>
  );
}

/**
 * The "Your code" tab of the Add friends hub. The QR code sits on a profile
 * pass (avatar, name, supporter badge, friend count), so it reads as the
 * user's own profile, the one a friend sees after scanning. One primary
 * action, "Share invite link", is pinned in the bottom bar like other screens'
 * main actions; copying is a quiet row that shows the actual link.
 */
function InviteCodeView({isResetting, hasResetFailed}: InviteCodeViewProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {windowWidth} = useWindowDimensions();
  const {auth} = useFirebase();
  const userData = useCurrentUserData();
  const inviteCode = userData?.invite_code;
  const inviteLink = inviteCode ? getInviteLink(inviteCode) : undefined;
  const friendCount = Object.values(userData?.friends ?? {}).filter(
    Boolean,
  ).length;

  const [hasLoadFailed, setHasLoadFailed] = useState(false);
  const [isLinkCopied, setIsLinkCopied] = useState(false);
  const {isOffline} = useNetwork();

  // Fetch on every open: creates the code the first time and picks up a code
  // rotated on another device. A cached code renders in the meantime.
  const loadInviteCode = useCallback(() => {
    FriendInvite.fetchInviteCode()
      .then(() => setHasLoadFailed(false))
      .catch(() => setHasLoadFailed(true));
  }, []);

  // Runs on open and again whenever the connection comes back.
  useEffect(() => {
    if (isOffline) {
      return;
    }
    loadInviteCode();
  }, [isOffline, loadInviteCode]);

  useEffect(() => {
    if (!isLinkCopied) {
      return;
    }
    const timer = setTimeout(() => setIsLinkCopied(false), COPIED_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [isLinkCopied]);

  const retryLoad = () => {
    setHasLoadFailed(false);
    loadInviteCode();
  };

  const copyLink = useCallback(() => {
    if (!inviteLink) {
      return;
    }
    copyToClipboard(inviteLink);
    setIsLinkCopied(true);
  }, [inviteLink]);

  // The message carries the link itself, so every target gets it once. On web
  // this is the Web Share API, which many desktop browsers lack; copying the
  // link (with the row's "Link copied" feedback) is the fallback there.
  const shareLink = useCallback(() => {
    if (!inviteLink) {
      return;
    }
    Share.share({
      message: translate('inviteCode.shareMessage', {link: inviteLink}),
    }).catch(copyLink);
  }, [inviteLink, translate, copyLink]);

  const qrSize = Math.min(QR_MAX_SIZE, windowWidth - QR_HORIZONTAL_INSET);

  const renderQrCode = () => {
    if (inviteLink) {
      return (
        <QRCodePanel
          value={inviteLink}
          size={qrSize}
          accessibilityLabel={translate('inviteCode.qrCodeLabel')}
          style={styles.inviteCodeQRPanel}
        />
      );
    }
    const placeholderSize = StyleUtils.getWidthAndHeightStyle(qrSize);
    if (isOffline) {
      return (
        <View
          style={[
            styles.inviteCodeQRPanel,
            styles.justifyContentCenter,
            styles.alignItemsCenter,
            placeholderSize,
          ]}>
          <Text style={[styles.textNormal, styles.textAlignCenter]}>
            {translate('common.thisFeatureRequiresInternet')}
          </Text>
        </View>
      );
    }
    if (hasLoadFailed) {
      return (
        <View
          style={[
            styles.inviteCodeQRPanel,
            styles.justifyContentCenter,
            styles.alignItemsCenter,
            placeholderSize,
          ]}>
          <Text style={[styles.textNormal, styles.textAlignCenter]}>
            {translate('inviteCode.error.couldNotLoad')}
          </Text>
          <Button
            large
            text={translate('inviteCode.tryAgain')}
            onPress={retryLoad}
            style={[styles.w100, styles.mt5]}
          />
        </View>
      );
    }
    return (
      <View
        style={[
          styles.inviteCodeQRPanel,
          styles.justifyContentCenter,
          styles.alignItemsCenter,
          placeholderSize,
        ]}>
        <FlexibleLoadingIndicator />
      </View>
    );
  };

  return (
    <View style={styles.flex1}>
      <ScrollView
        contentContainerStyle={[
          styles.flexGrow1,
          styles.alignItemsCenter,
          styles.p5,
        ]}>
        <View
          style={[styles.w100, styles.alignItemsCenter, styles.narrowColumn]}>
          <View style={styles.inviteCodePass}>
            <DrinkPatternBand />
            <View style={styles.inviteCodeAvatarRing}>
              <ProfileImage
                photoUrl={userData?.profile?.photo_url}
                style={styles.inviteCodeAvatar}
              />
            </View>
            <View
              style={[
                styles.flexRow,
                styles.alignItemsCenter,
                styles.justifyContentCenter,
                styles.mt2,
                styles.ph4,
              ]}>
              <Text
                style={[styles.textHeadlineH2, styles.flexShrink1]}
                numberOfLines={1}>
                {userData?.profile?.display_name}
              </Text>
              <View style={styles.ml1}>
                <SupporterBadgeForUser
                  userID={auth.currentUser?.uid}
                  size="medium"
                />
              </View>
            </View>
            <Text
              style={[
                styles.textLabelSupporting,
                styles.textAlignCenter,
                styles.mt1,
              ]}>
              {translate('inviteCode.friendCount', {friendCount})}
            </Text>
            {renderQrCode()}
            <Text
              style={[
                styles.headerText,
                styles.textAlignCenter,
                styles.mt3,
                styles.mb5,
                styles.ph4,
              ]}>
              {translate('inviteCode.cardCta')}
            </Text>
          </View>
          <PressableWithFeedback
            accessibilityLabel={translate('inviteCode.copyLink')}
            accessibilityRole={CONST.ROLE.BUTTON}
            onPress={copyLink}
            disabled={!inviteLink}
            style={[styles.inviteCodeLinkRow, styles.mt5]}>
            <Icon
              src={KirokuIcons.Link}
              width={variables.iconSizeSmall}
              height={variables.iconSizeSmall}
              fill={theme.icon}
            />
            <Text
              style={[styles.textLabelSupporting, styles.flex1]}
              numberOfLines={1}>
              {inviteLink?.replace(/^https?:\/\//, '')}
            </Text>
            {isLinkCopied ? (
              <Text style={styles.textLabelSupporting}>
                {translate('inviteCode.linkCopied')}
              </Text>
            ) : null}
            <Icon
              src={isLinkCopied ? KirokuIcons.Checkmark : KirokuIcons.Copy}
              width={variables.iconSizeNormal}
              height={variables.iconSizeNormal}
              fill={isLinkCopied ? theme.text : theme.icon}
            />
          </PressableWithFeedback>
          <Text style={[styles.textNormal, styles.textAlignCenter, styles.mt5]}>
            {translate('inviteCode.explain')}
          </Text>
          {hasResetFailed ? (
            <Text
              style={[styles.textDanger, styles.textAlignCenter, styles.mt3]}>
              {translate('inviteCode.error.couldNotReset')}
            </Text>
          ) : null}
        </View>
      </ScrollView>
      <BottomActionBar>
        <Button
          large
          success
          style={styles.bottomTabButton}
          text={translate('inviteCode.share')}
          onPress={shareLink}
          isDisabled={!inviteLink || isResetting}
        />
      </BottomActionBar>
    </View>
  );
}

InviteCodeView.displayName = 'InviteCodeView';
export default InviteCodeView;
