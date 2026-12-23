import React, {createContext, useMemo} from 'react';
import {useOnyx} from 'react-native-onyx';
import type {ValueOf} from 'type-fest';
import * as Localize from '@libs/Localize';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import ONYXKEYS from '@src/ONYXKEYS';

type Locale = ValueOf<typeof CONST.LOCALES>;

type LocaleContextProviderProps = {
  /** Actual content wrapped by this component */
  children: React.ReactNode;
};

type LocaleContextProps = {
  /** Returns translated string for given locale and phrase */
  translate: <TKey extends TranslationPaths>(
    phraseKey: TKey,
    ...phraseParameters: Localize.PhraseParameters<Localize.Phrase<TKey>>
  ) => string;

  /** The user's preferred locale e.g. 'en', 'es-ES' */
  preferredLocale: Locale;
};

const LocaleContext = createContext<LocaleContextProps>({
  translate: () => '',
  preferredLocale: CONST.LOCALES.DEFAULT,
});

function LocaleContextProvider({children}: LocaleContextProviderProps) {
  const [preferredLocale] = useOnyx(ONYXKEYS.NVP_PREFERRED_LOCALE, {
    canBeMissing: true,
  });
  const locale = preferredLocale ?? CONST.LOCALES.DEFAULT;

  const translate = useMemo<LocaleContextProps['translate']>(
    () =>
      (phraseKey, ...phraseParameters) =>
        Localize.translate(locale, phraseKey, ...phraseParameters),
    [locale],
  );

  const contextValue = useMemo<LocaleContextProps>(
    () => ({translate, preferredLocale: locale}),
    [translate, locale],
  );

  return (
    <LocaleContext.Provider value={contextValue}>
      {children}
    </LocaleContext.Provider>
  );
}

LocaleContextProvider.displayName = 'LocaleContextProvider';

export {LocaleContextProvider, LocaleContext};

export type {LocaleContextProps, Locale};
