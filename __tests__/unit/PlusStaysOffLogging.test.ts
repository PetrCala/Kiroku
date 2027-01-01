/**
 * @jest-environment node
 */

/**
 * Logging a drink comes first (docs/premium.md, 1): it's never gated, and never
 * waits for or reads anything about Kiroku Plus. So nothing a drink goes
 * through on its way in may import a part of it. If this fails, the check
 * belongs somewhere else, however small it is.
 */
import fs from 'fs';
import path from 'path';

const SRC = path.join(__dirname, '../../src');

/**
 * From the button to the write, joining somebody else's session and claiming
 * drinks in it included. A folder counts with everything in it.
 */
const LOGGING_PATHS = [
  'components/DrinkingSessionWindow',
  'components/LiveSessionCard.tsx',
  'components/DrinkTypesView.tsx',
  'components/StartSessionButtonAndPopover.tsx',
  'components/SharedSession',
  'components/SessionJoin',
  'components/JoinedSession',
  'components/FirstDrinkList.tsx',
  'components/UsualDrinksPicker.tsx',
  'hooks/useAddDrinks.ts',
  'hooks/useAddRound.ts',
  'hooks/useDrinkProfile.ts',
  'hooks/useOpenSharedSession.ts',
  'hooks/useSharedSessionJoin.ts',
  'hooks/useStartSession.ts',
  'hooks/useAddJoinedRound.ts',
  'hooks/useJoinedJoin.ts',
  'libs/DrinkingSessionUtils.ts',
  'libs/SessionEntries',
  'libs/actions/DrinkingSession.ts',
  'libs/actions/DrinkRemoval.ts',
  'libs/actions/JoinedRounds.ts',
  'libs/actions/JoinedSession.ts',
  'libs/actions/LateDrinks.ts',
  'libs/actions/MorningRecap.ts',
  'libs/MorningRecap',
  'libs/actions/ServingDetails.ts',
  'libs/actions/SessionOps.ts',
  'libs/actions/SessionJoin.ts',
  'libs/actions/buildEntry.ts',
  'libs/SessionJoinCode.ts',
  'libs/SessionErrorKind.ts',
  'libs/actions/SharedSession.ts',
  'libs/actions/SharedSessionJoin.ts',
  'libs/actions/SharedSessionOps.ts',
  'screens/DrinkingSession/LiveSessionScreen.tsx',
  'screens/JoinedSession',
  'screens/Onboarding',
  'screens/SharedSession/AcceptSessionInviteScreen.tsx',
  'screens/SharedSession/ClaimDrinksScreen.tsx',
  'screens/SharedSession/JoinSessionCodeScreen.tsx',
  'screens/SharedSession/JoinSharedSessionScreen.tsx',
  'screens/Statistics/period/useStartSession.ts',
];

/** A file or a folder named after it. */
const PLUS_IMPORT =
  /from\s+'[^']*\/(Plus|usePlus|useIsPlus|useNudge|useHome(?:Look|Place))\w*(\/[^']*)?'/;

function listFiles(target: string): string[] {
  if (!fs.existsSync(target)) {
    return [];
  }
  return fs.statSync(target).isDirectory()
    ? fs.readdirSync(target).flatMap(name => listFiles(path.join(target, name)))
    : [target];
}

describe('logging a drink', () => {
  it('knows what an import of Plus looks like', () => {
    [
      "import usePlus from '@hooks/usePlus';",
      "import {canUse} from '@libs/Plus/access';",
      "import * as Plus from './Plus';",
      "import useNudge from './useNudge';",
      "import useHomeLook from '@hooks/useHomeLook';",
      "import PlusLimitGate from '@components/PlusLimitSheet/PlusLimitGate';",
    ].forEach(line => expect(line).toMatch(PLUS_IMPORT));
    expect("import Plus from '@assets/images/plus.svg';").not.toMatch(
      PLUS_IMPORT,
    );
  });

  it.each(LOGGING_PATHS)('%s has nothing to do with Plus', target => {
    const files = listFiles(path.join(SRC, target));
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.filter(file =>
      PLUS_IMPORT.test(fs.readFileSync(file, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });
});
