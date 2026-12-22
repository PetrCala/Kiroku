import * as ValidationUtils from '@src/libs/ValidationUtils';

describe('ValidationUtils', () => {
  describe('isValidDate', () => {
    test('Should return true for a valid date within the range', () => {
      const validDate = '2023-07-18';
      const isValid = ValidationUtils.isValidDate(validDate);
      expect(isValid).toBe(true);
    });

    test('Should return false for an invalid date', () => {
      const invalidDate = '2023-07-32';
      const isValid = ValidationUtils.isValidDate(invalidDate);
      expect(isValid).toBe(false);
    });

    test('Should return false for an empty date', () => {
      const invalidDate = '';
      const isValid = ValidationUtils.isValidDate(invalidDate);
      expect(isValid).toBe(false);
    });

    // TODO Fix this
    xtest('Should return false for a date after the range', () => {
      const futureDate = '3024-07-18';
      const isValid = ValidationUtils.isValidDate(futureDate);
      expect(isValid).toBe(false);
    });
  });

  describe('isRequiredFulfilled', () => {
    test('Should return true for a non-empty string value', () => {
      const stringValue = 'Test';
      const isFulfilled = ValidationUtils.isRequiredFulfilled(stringValue);
      expect(isFulfilled).toBe(true);
    });

    test('Should return false for an empty string value', () => {
      const emptyStringValue = '';
      const isFulfilled = ValidationUtils.isRequiredFulfilled(emptyStringValue);
      expect(isFulfilled).toBe(false);
    });

    test('Should return false for a whitespace string value', () => {
      const whitespaceStringValue = '   ';
      const isFulfilled = ValidationUtils.isRequiredFulfilled(
        whitespaceStringValue,
      );
      expect(isFulfilled).toBe(false);
    });

    test('Should return true for a valid date value', () => {
      const dateValue = new Date();
      const isFulfilled = ValidationUtils.isRequiredFulfilled(dateValue);
      expect(isFulfilled).toBe(true);
    });

    test('Should return false for an invalid date value', () => {
      const invalidDateValue = new Date('2023-07-33');
      const isFulfilled = ValidationUtils.isRequiredFulfilled(invalidDateValue);
      expect(isFulfilled).toBe(false);
    });

    test('Should return true for a non-empty array value', () => {
      const arrayValue = [1, 2, 3];
      const isFulfilled = ValidationUtils.isRequiredFulfilled(arrayValue);
      expect(isFulfilled).toBe(true);
    });

    test('Should return false for an empty array value', () => {
      const emptyArrayValue: string[] = [];
      const isFulfilled = ValidationUtils.isRequiredFulfilled(emptyArrayValue);
      expect(isFulfilled).toBe(false);
    });

    test('Should return true for a non-empty object value', () => {
      const objectValue = {key: 'value'};
      const isFulfilled = ValidationUtils.isRequiredFulfilled(objectValue);
      expect(isFulfilled).toBe(true);
    });

    test('Should return false for an empty object value', () => {
      const emptyObjectValue = {};
      const isFulfilled = ValidationUtils.isRequiredFulfilled(emptyObjectValue);
      expect(isFulfilled).toBe(false);
    });
  });
});
