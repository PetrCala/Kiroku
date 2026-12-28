/** A 409 that says Plus is what makes room for more (docs/premium.md, 6.3). */
import HttpsError from '@libs/Errors/HttpsError';
import getPlusLimitRefusal from '@libs/Plus/refusal';

const refuse = (data?: Record<string, unknown>, status = '409') =>
  new HttpsError({message: 'refused', status, data});

describe('getPlusLimitRefusal', () => {
  it.each(['SESSION_PHOTOS', 'OWN_CREWS', 'SHARED_SESSION_PEOPLE'] as const)(
    'reads the feature %s and its limit',
    feature => {
      expect(
        getPlusLimitRefusal(refuse({reason: 'plus_limit', feature, limit: 20})),
      ).toEqual({feature, limit: 20});
    },
  );

  it('does without a limit', () => {
    expect(
      getPlusLimitRefusal(
        refuse({reason: 'plus_limit', feature: 'OWN_CREWS', limit: '1'}),
      ),
    ).toEqual({feature: 'OWN_CREWS'});
  });

  it.each<[string, unknown]>([
    ['another conflict', refuse({reason: 'full'})],
    ['a conflict without a body', refuse()],
    [
      'another status',
      refuse({reason: 'plus_limit', feature: 'OWN_CREWS'}, '403'),
    ],
    [
      "a feature this version doesn't know",
      refuse({reason: 'plus_limit', feature: 'NEXT_YEAR'}),
    ],
    [
      'a feature without a limit',
      refuse({reason: 'plus_limit', feature: 'PLUS_COIN'}),
    ],
    ['any other error', new Error('Failed to fetch')],
    ['nothing', undefined],
  ])('is nothing for %s', (_name, error) => {
    expect(getPlusLimitRefusal(error)).toBeUndefined();
  });
});
