/**
 * Which queued writes a sign-out warns about. The queue also carries writes the
 * app makes on its own (opening the app queues one), and warning about those
 * would put the warning on almost every offline sign-out.
 */
import {WRITE_COMMANDS} from '@libs/API/types';
import getUnsentChanges from '@libs/UnsentChangesUtils';
import type {Request, UnsyncedSessionWriteList} from '@src/types/onyx';

const nothing = {
  requests: [],
  hasUnsentLiveEdits: false,
  parkedSessionWrites: undefined,
  isSessionDeleteStuck: false,
};

function queued(command: string, data?: Request['data']): Request {
  return {command, data};
}

function ofRequests(...requests: Request[]) {
  return getUnsentChanges({...nothing, requests});
}

describe('getUnsentChanges', () => {
  it('finds nothing in an empty queue', () => {
    expect(getUnsentChanges(nothing)).toBeUndefined();
    expect(
      getUnsentChanges({...nothing, parkedSessionWrites: {}}),
    ).toBeUndefined();
  });

  it.each([
    WRITE_COMMANDS.UPDATE_SESSION,
    WRITE_COMMANDS.SESSION_OP,
    WRITE_COMMANDS.DELETE_SESSION,
    WRITE_COMMANDS.DELETE_SESSION_PHOTO,
  ])('counts %s as a session change', command => {
    expect(ofRequests(queued(command))).toBe('sessions');
  });

  it.each([
    WRITE_COMMANDS.UPDATE_PREFERENCES,
    WRITE_COMMANDS.SEND_FRIEND_REQUEST,
    WRITE_COMMANDS.SUBMIT_FEEDBACK,
    WRITE_COMMANDS.UPDATE_SELECTED_TIMEZONE,
  ])('counts %s as another change', command => {
    expect(ofRequests(queued(command))).toBe('other');
  });

  it('names the sessions when other changes are waiting too', () => {
    expect(
      ofRequests(
        queued(WRITE_COMMANDS.UPDATE_PREFERENCES),
        queued(WRITE_COMMANDS.UPDATE_SESSION),
      ),
    ).toBe('sessions');
  });

  it('ignores what the app queues on its own', () => {
    expect(
      ofRequests(
        queued(WRITE_COMMANDS.OPEN_APP),
        queued(WRITE_COMMANDS.RECONNECT_APP),
        queued(WRITE_COMMANDS.SYNC_USER_STATUS),
        queued(WRITE_COMMANDS.CAPTURE_SESSION_LOCATION),
        queued(WRITE_COMMANDS.REGISTER_PUSH_DEVICE),
        queued(WRITE_COMMANDS.UNREGISTER_PUSH_DEVICE),
        queued(WRITE_COMMANDS.REGISTER_LIVE_ACTIVITY),
        queued(WRITE_COMMANDS.UNREGISTER_LIVE_ACTIVITY),
        queued(WRITE_COMMANDS.SET_ONBOARDING_LAST_VISITED_PATH),
      ),
    ).toBeUndefined();
  });

  it('counts a timezone write only when the user turned automatic off', () => {
    const timezone = (automatic: boolean) =>
      queued(WRITE_COMMANDS.UPDATE_AUTOMATIC_TIMEZONE, {
        timezone: {selected: 'Europe/Prague', automatic},
      });

    expect(ofRequests(timezone(true))).toBeUndefined();
    expect(ofRequests(timezone(false))).toBe('other');
  });

  it('counts a session save the server refused and the app kept', () => {
    expect(
      getUnsentChanges({
        ...nothing,
        parkedSessionWrites: {
          session1: {},
        } as unknown as UnsyncedSessionWriteList,
      }),
    ).toBe('sessions');
  });

  // What a phone can have stored after a delete (`getParkedSessionWrites`).
  describe('with a cleared save in the list', () => {
    const cleared = {...nothing, parkedSessionWrites: {session1: null}};

    it('finds nothing', () => {
      expect(getUnsentChanges(cleared)).toBeUndefined();
    });

    it('still counts what is waiting', () => {
      const parkedSessionWrites = {
        session1: null,
        session2: {},
      } as unknown as UnsyncedSessionWriteList;

      expect(getUnsentChanges({...cleared, parkedSessionWrites})).toBe(
        'sessions',
      );
      expect(getUnsentChanges({...cleared, hasUnsentLiveEdits: true})).toBe(
        'sessions',
      );
      expect(getUnsentChanges({...cleared, isSessionDeleteStuck: true})).toBe(
        'sessions',
      );
      expect(
        getUnsentChanges({
          ...cleared,
          requests: [queued(WRITE_COMMANDS.UPDATE_SESSION)],
        }),
      ).toBe('sessions');
      expect(
        getUnsentChanges({
          ...cleared,
          requests: [queued(WRITE_COMMANDS.UPDATE_PREFERENCES)],
        }),
      ).toBe('other');
    });
  });

  it('counts live drinks that no save has delivered', () => {
    expect(getUnsentChanges({...nothing, hasUnsentLiveEdits: true})).toBe(
      'sessions',
    );
  });

  it('counts a session delete that cannot be sent', () => {
    expect(getUnsentChanges({...nothing, isSessionDeleteStuck: true})).toBe(
      'sessions',
    );
  });
});
