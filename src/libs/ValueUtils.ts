const getReturnValue = <T, P extends unknown[]>(
  value: ((...p: P) => T) | T,
  ...p: P
) => (typeof value === 'function' ? (value as (...p: P) => T)(...p) : value);

// eslint-disable-next-line import/prefer-default-export
export {getReturnValue};
