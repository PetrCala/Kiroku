import React, {useEffect, useState} from 'react';
import {isNearbyNotification} from '@libs/Nearby/notifications';
import PushNotification from '@libs/Notification/PushNotification';
import type {PushNotificationMessage} from '@libs/Notification/PushNotification/types';
import * as Nearby from '@userActions/Nearby';
import * as PushNotificationActions from '@userActions/PushNotification';
import ForegroundBanner from './ForegroundBanner';

/** A push on screen, numbered so that the same text twice is two banners. */
type ShownMessage = {
  message: PushNotificationMessage;
  number: number;
};

/**
 * In-app banner for pushes that arrive while the app is open. The system
 * shows nothing in the foreground, so without this the user would miss them.
 * Tapping opens the notification's deep link; it hides itself after a few
 * seconds. A newer push replaces the one on screen.
 */
function PushNotificationBanner() {
  const [shown, setShown] = useState<ShownMessage | null>(null);

  useEffect(
    () =>
      PushNotification.onForegroundMessage(message => {
        // This push names nobody, and `NearbyBanner` can. Showing both would
        // say it twice. It still tells the app to look, should the live update
        // not have come through.
        if (isNearbyNotification(message.type)) {
          Nearby.readNearbyMatches();
          return;
        }
        setShown(current => ({message, number: (current?.number ?? 0) + 1}));
      }),
    [],
  );

  if (!shown || (!shown.message.title && !shown.message.body)) {
    return null;
  }

  return (
    <ForegroundBanner
      key={shown.number}
      title={shown.message.title}
      body={shown.message.body}
      onPress={() => {
        setShown(null);
        PushNotificationActions.openNotification(shown.message);
      }}
      onHide={() => setShown(null)}
    />
  );
}

PushNotificationBanner.displayName = 'PushNotificationBanner';

export default PushNotificationBanner;
