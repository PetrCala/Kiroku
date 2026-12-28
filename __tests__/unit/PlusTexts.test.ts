/**
 * The texts of Kiroku Plus that change with a number or with what the app has,
 * as they come out in both languages.
 */
import cs from '@src/languages/cs_cz';
import en from '@src/languages/en';

const {perks, freeText, renewalAfterTrial} = cs.plus.page;

it('counts in Czech the way Czech counts', () => {
  const withCount = (text: (params: {count: number}) => string) =>
    [1, 3, 20].map(count => text({count}));

  expect(withCount(perks.extraPalettes.title)).toEqual([
    '1 další paleta',
    '3 další palety',
    '20 dalších palet',
  ]);
  expect(withCount(perks.crews.title)).toEqual([
    'Až 1 vlastní parta',
    'Až 3 vlastní party',
    'Až 20 vlastních part',
  ]);
  expect(withCount(perks.people.text)).toEqual([
    'Bez Plus jich je 1.',
    'Bez Plus jich jsou 3.',
    'Bez Plus jich je 20.',
  ]);
  expect(cs.plus.ads.photos.title({count: 20})).toBe('20 fotografií nestačí?');
});

it('names as always free only what the app has', () => {
  const textsFor = (hasSharedSessions: boolean, hasCrews: boolean) =>
    [en.plus.page.freeText, freeText].map(text =>
      text({hasSharedSessions, hasCrews}),
    );
  expect(textsFor(true, true)).toEqual([
    'Logging, your whole history, friends, sessions together, joining a crew and statistics.',
    'Zaznamenávání, celá historie, přátelé, společné relace, připojení k partě a statistiky.',
  ]);
  expect(textsFor(false, false)).toEqual([
    'Logging, your whole history, friends and statistics.',
    'Zaznamenávání, celá historie, přátelé a statistiky.',
  ]);
});

it('says after a trial that it goes on until they cancel', () => {
  const terms = {
    price: '79 Kč',
    date: '8. ledna',
    length: '14 dní',
    store: 'App Store',
  };
  expect(renewalAfterTrial(terms)).toBe(
    '14 dní zdarma, potom 79 Kč měsíčně od 8. ledna, dokud předplatné nezrušíte. Zrušit ho můžete kdykoli v App Store.',
  );
  expect(en.plus.page.renewalAfterTrial(terms)).toContain('until you cancel');
});

it('says in Czech when and where the subscription renews', () => {
  const when = {date: '8. ledna', store: 'App Store'};
  expect(cs.plus.member.renews({...when, price: '79 Kč'})).toBe(
    '8. ledna se předplatné v App Store obnoví za 79 Kč.',
  );
  expect(cs.plus.member.renews(when)).toBe(
    '8. ledna se předplatné v App Store obnoví.',
  );
});

it('says after a failed payment where to look, as nobody can update a payment', () => {
  const store = 'the App Store';
  expect(en.plus.member.paymentFailed({store})).toBe(
    "The last payment didn't go through. Check your payment details in the App Store to keep Plus.",
  );
  expect(cs.plus.member.paymentFailed({store: 'App Store'})).toBe(
    'Poslední platba neprošla. Zkontrolujte platební údaje v App Store, ať o Plus nepřijdete.',
  );
});
