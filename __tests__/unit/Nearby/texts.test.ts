import {readFileSync} from 'fs';
import path from 'path';
import cs from '@src/languages/cs_cz';
import en from '@src/languages/en';

/** Every plain string in a part of the texts. */
function getStrings(texts: unknown): string[] {
  if (typeof texts === 'string') {
    return [texts];
  }
  return typeof texts === 'object' && texts !== null
    ? Object.values(texts).flatMap(getStrings)
    : [];
}

/** "jste vypnuli", "zapnuli jste", "abyste mohli": only right for some people. */
const GENDERED_YOU =
  /(\w*(jste|byste)\s([\p{L}]+\s){0,2}[\p{L}]+l[iy]|[\p{L}]+l[iy]\sjste)(?!\p{L})/u;

/** What iOS shows with its prompt for the position. */
const iosLocationText = readFileSync(
  path.join(process.cwd(), 'ios/kiroku/cs.lproj/InfoPlist.strings'),
  'utf8',
)
  .split('\n')
  .find(line => line.includes('NSLocationWhenInUseUsageDescription'));

it('speaks Czech without guessing who it speaks to', () => {
  expect('nedozví se, že jste funkci vypnuli').toMatch(GENDERED_YOU);
  expect(iosLocationText).toBeTruthy();
  [...getStrings(cs.nearbyFriends), iosLocationText].forEach(text =>
    expect(text).not.toMatch(GENDERED_YOU),
  );
});

it('says who keeps quiet about a pick', () => {
  expect(cs.nearbyFriends.settings.friendsDescription).toMatch(
    /Neřekneme jim to\.$/,
  );
});

it('calls the two ways of the friend menu by the same name', () => {
  expect(en.nearbyFriends.menu.turnOn).toBe('Turn on nearby matching');
  expect(en.nearbyFriends.menu.turnOff).toBe('Turn off nearby matching');
  const withoutVerb = (text: string) => text.replace(/^(Zap|Vyp)nout /, '');
  expect(withoutVerb(cs.nearbyFriends.menu.turnOff)).toBe(
    withoutVerb(cs.nearbyFriends.menu.turnOn),
  );
});
