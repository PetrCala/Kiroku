import React, {useSyncExternalStore} from 'react';
import {StyleSheet, View} from 'react-native';
import * as TestScreen from './testScreen';
import WhatsNewScreen from './WhatsNewScreen';

/**
 * Where the test tools show the screen of a big release (docs/whats-new.md, 5.6):
 * over every screen of the app, as it is when it opens by itself. Only the test
 * tools can put anything here, and they're there in development builds alone.
 */
function WhatsNewTestHost() {
  const notes = useSyncExternalStore(
    TestScreen.subscribe,
    TestScreen.getShownNotes,
  );

  if (!notes) {
    return null;
  }
  return (
    <View style={StyleSheet.absoluteFill} testID="whats-new-test-host">
      <WhatsNewScreen notes={notes} onClose={TestScreen.close} />
    </View>
  );
}

WhatsNewTestHost.displayName = 'WhatsNewTestHost';

export default WhatsNewTestHost;
