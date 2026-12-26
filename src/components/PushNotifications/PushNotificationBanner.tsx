import React, {useEffect, useState} from 'react';
import {isNearbyNotification} from '@libs/Nearby/notifications';
import PushNotification from '@libs/Notification/PushNotification';
import type {PushNotificationMessage} from '@libs/Notification/PushNotification/types';
import * as Nearby from '@userActions/Nearby';
import * as PushNotificationActions from '@userActions/PushNotification';
import ForegroundBanner from './ForegroundBanner';

/**
 * In-app banner for pushes that arrive while the app is open. The system
 * shows nothing in the foreground, so without this the user would miss them.
 * Tapping opens the notification's deep link; it hides itself after a few
 * seconds. A newer push replaces the one on screen.
 */
function PushNotificationBanner() {
  const [message, setMessage] = useState<PushNotificationMessage | null>(null);

  useEffect(
    () =>
      PushNotification.onForegroundMessage(received => {
        // This push names nobody, and `NearbyBanner` can. Showing both would
        // say it twice. It still tells the app to look, should the live update
        // not have come through.
        if (isNearbyNotification(received.type)) {
          Nearby.readNearbyMatches();
          return;
        }
        setMessage(received);
      }),
    [],
  );

  if (!message || (!message.title && !message.body)) {
    return null;
  }

  return (
    <ForegroundBanner
      shownFor={message}
      title={message.title}
      body={message.body}
      onPress={() => {
        setMessage(null);
        PushNotificationActions.openNotification(message);
      }}
      onHide={() => setMessage(null)}
    />
  );
}

PushNotificationBanner.displayName = 'PushNotificationBanner';

export default PushNotificationBanner;
