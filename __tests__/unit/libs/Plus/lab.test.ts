/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** The Plus lab is only there in builds that never reach a store. */
import type * as Lab from '@libs/Plus/lab';

type Build = {IS_IN_PRODUCTION: boolean; IS_IN_ADHOC: boolean};

const mockConfig: Build = {IS_IN_PRODUCTION: false, IS_IN_ADHOC: false};
jest.mock('@src/CONFIG', () => ({__esModule: true, default: mockConfig}));

const {getActiveLab, getLabOverride, isLabAvailable} = require<
  typeof Lab
>('@libs/Plus/lab');

const LAB = {plan: 'on', identity: 'plus'} as const;

const setBuild = (build: Build) => Object.assign(mockConfig, build);

describe('the Plus lab', () => {
  it('is there in development', () => {
    setBuild({IS_IN_PRODUCTION: false, IS_IN_ADHOC: false});
    expect(isLabAvailable()).toBe(true);
    expect(getActiveLab(LAB)).toBe(LAB);
  });

  it("is there in a pull request's build, which is a release bundle", () => {
    setBuild({IS_IN_PRODUCTION: true, IS_IN_ADHOC: true});
    expect(getActiveLab(LAB)).toBe(LAB);
  });

  it("isn't there in a build for the stores, whatever is stored", () => {
    setBuild({IS_IN_PRODUCTION: true, IS_IN_ADHOC: false});
    expect(isLabAvailable()).toBe(false);
    expect(getActiveLab(LAB)).toBeUndefined();
  });
});

it('hands its level and treatments on in the shape of an override', () => {
  expect(
    getLabOverride({level: 'pushy', treatments: {OWN_CREWS: 'free'}}),
  ).toEqual({
    features: {OWN_CREWS: {treatment: 'free'}},
    nudges: {level: 'pushy'},
  });
  expect(getLabOverride(undefined)).toEqual({
    features: {},
    nudges: {level: undefined},
  });
});
