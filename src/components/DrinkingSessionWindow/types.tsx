import type {OnyxKey} from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionId,
  DrinkingSessionType,
} from '@src/types/onyx';
import type CONST from '@src/CONST';
import type DeepValueOf from '@src/types/utils/DeepValueOf';

type DrinkingSessionWindowProps = {
  onNavigateBack: (
    action: DeepValueOf<typeof CONST.NAVIGATION.SESSION_ACTION>,
  ) => void;

  /** The session id */
  sessionId: DrinkingSessionId;

  /** The session data object to show */
  session: DrinkingSession;

  /**
   * Whether `session` is only the last copy the screen saw, because the buffer
   * under `onyxKey` no longer holds it. The window still shows it, but never
   * saves or discards it, and leaves unless its own save or discard is what
   * emptied the buffer.
   */
  isHeldCopy?: boolean;

  /** The onyx key under which the session data is stored */
  onyxKey: OnyxKey;

  /** Type of the drinking session */
  type: DrinkingSessionType;
};

export default DrinkingSessionWindowProps;
