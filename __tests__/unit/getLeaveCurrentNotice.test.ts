/**
 * What the user reads before joining or sharing another session takes them out
 * of the shared one they are in (Sessions v2 W6b): whose it is, where their
 * drinks stay, and what becomes of it when they are its host.
 */
import getLeaveCurrentNotice from '@libs/getLeaveCurrentNotice';
import {translate} from '@libs/Localize';
import type {LocaleContextProps} from '@components/LocaleContextProvider';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import type {
  DrinkingSession,
  SessionMember,
  SharedSession,
} from '@src/types/onyx';

const ME = 'me';
const SAM = 'sam';
const KIM = 'kim';
const {EN, CS_CZ} = CONST.LOCALES;

const active = (joinedAt: number): Partial<SessionMember> => ({
  role: 'member',
  status: 'active',
  joined_at: joinedAt,
});

const host: Partial<SessionMember> = {...active(1), role: 'admin'};

function shared(
  adminID: string,
  members: Record<string, Partial<SessionMember>>,
): SharedSession {
  return {
    ongoing: true,
    admin_uid: adminID,
    members,
    member_profiles: {
      [ME]: {display_name: 'Adam'},
      [SAM]: {display_name: 'Sam'},
      [KIM]: {display_name: 'Kim'},
    },
  } as unknown as SharedSession;
}

const stored = (adminID?: string) =>
  ({shared: true, ongoing: true, admin_uid: adminID}) as DrinkingSession;

function notice(
  document: SharedSession | undefined,
  copy: DrinkingSession | undefined = undefined,
  locale: typeof EN | typeof CS_CZ = EN,
) {
  const translateTo = ((key: TranslationPaths, ...params: never[]) =>
    translate(locale, key, ...params)) as LocaleContextProps['translate'];
  return getLeaveCurrentNotice(document, copy, ME, translateTo);
}

describe('getLeaveCurrentNotice', () => {
  it('says whose session it is and that the drinks stay', () => {
    const sams = shared(SAM, {[SAM]: host, [ME]: active(2)});
    expect(notice(sams)).toBe(
      "You'll leave Sam's session. Your drinks stay there.",
    );
    expect(notice(sams, undefined, CS_CZ)).toBe(
      'Opustíte relaci, kde je hostinským Sam. Vaše drinky v ní zůstanou.',
    );
  });

  it('says so without a name while the host is unknown', () => {
    const nameless =
      "You'll leave the session you're in now. Your drinks stay there.";
    expect(notice(undefined)).toBe(nameless);
    expect(notice(undefined, stored(SAM))).toBe(nameless);
    // A deleted account has no profile.
    expect(notice(shared('gone', {[ME]: active(2)}))).toBe(nameless);
  });

  it('tells the host who takes over: whoever has been there the longest', () => {
    const mine = shared(ME, {
      [ME]: host,
      [KIM]: active(5),
      [SAM]: active(3),
      gone: {...active(2), status: 'left'},
      asked: {role: 'member', status: 'invited'},
    });
    expect(notice(mine)).toBe(
      "You'll leave the session you host, and Sam becomes its host. Your drinks stay there.",
    );
    expect(notice(mine, undefined, CS_CZ)).toBe(
      'Opustíte svou sdílenou relaci. Novým hostinským bude Sam. Vaše drinky v ní zůstanou.',
    );
  });

  it('tells the last one there that it ends', () => {
    const alone = shared(ME, {
      [ME]: host,
      [SAM]: {...active(2), status: 'left'},
      [KIM]: {role: 'member', status: 'invited'},
    });
    expect(notice(alone)).toBe(
      "You'll leave the session you host. You're the last one there, so it ends. Your drinks stay in your history.",
    );
    expect(notice(alone, undefined, CS_CZ)).toBe(
      'Opustíte svou sdílenou relaci. Jste v ní poslední, takže tím skončí. Vaše drinky zůstanou ve vaší historii.',
    );
  });

  it('gives the host both ways it can go until the members are known', () => {
    const either =
      "You'll leave the session you host. Someone else there becomes its host, or it ends if you're the only one. Your drinks stay there.";
    expect(notice(undefined, stored(ME))).toBe(either);
    // The next host has no name here.
    expect(notice(shared(ME, {[ME]: host, new: active(2)}))).toBe(either);
  });
});
