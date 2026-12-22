/**
 * @jest-environment node
 */

import {cleanSemver} from '@libs/Validation';
import {isEmptyArray, isEmptyObject} from '@src/types/utils/EmptyObject';

describe('isEmptyObject', () => {
  it('should return false for non-empty objects', () => {
    expect(isEmptyObject({key: 'value'})).toBeFalsy();
  });

  it('should return true for empty objects', () => {
    expect(isEmptyObject({})).toBeTruthy();
  });

  it('should return true for null and undefined', () => {
    expect(isEmptyObject(null)).toBeTruthy();
    expect(isEmptyObject(undefined)).toBeTruthy();
  });

  it('should not throw for null or undefined', () => {
    expect(() => isEmptyObject(null)).not.toThrow();
    expect(() => isEmptyObject(undefined)).not.toThrow();
  });
});

describe('isEmptyArray', () => {
  it('should return false for non-empty arrays', () => {
    expect(isEmptyArray([1, 2, 3])).toBeFalsy();
    expect(isEmptyArray(['a'])).toBeFalsy();
  });

  it('should return true for empty arrays', () => {
    expect(isEmptyArray([])).toBeTruthy();
  });

  it('should return true for non-array types', () => {
    const testData = [
      42,
      'string',
      true,
      null,
      undefined,
      {key: 'value'},
      () => {},
    ];
    testData.forEach(value => {
      expect(isEmptyArray(value)).toBeTruthy();
    });
  });
});

describe('Test the cleanSemver function', () => {
  it('should remove build metadata from semver string', () => {
    expect(cleanSemver('1.0.0-1')).toBe('1.0.0');
    expect(cleanSemver('2.1.3-45')).toBe('2.1.3');
    expect(cleanSemver('0.2.0-2')).toBe('0.2.0');
  });

  it('should return the core version for semver strings without build metadata', () => {
    expect(cleanSemver('1.0.0')).toBe('1.0.0');
    expect(cleanSemver('2.1.3')).toBe('2.1.3');
    expect(cleanSemver('0.2.0')).toBe('0.2.0');
  });

  it('should handle semver strings with pre-release versions correctly', () => {
    expect(cleanSemver('1.0.0-alpha.1')).toBe('1.0.0');
    expect(cleanSemver('2.1.3-beta.3+exp.sha.5114f85')).toBe('2.1.3');
  });

  it('should return the original string if it does not match semver format', () => {
    expect(cleanSemver('v1.0')).toBe('v1.0');
    expect(cleanSemver('1.0')).toBe('1.0');
    expect(cleanSemver('abc')).toBe('abc');
  });
});
