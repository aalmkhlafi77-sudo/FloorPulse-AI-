import { createContext, ReactNode, useContext, useMemo } from 'react';
import { AppLocale, getLocaleDir, getLocaleMeta, trText } from './translations';
import { LocaleDomBridge } from './LocaleDomBridge';

interface I18nContextValue {
  locale: AppLocale;
  dir: 'rtl' | 'ltr';
  intlTag: string;
  setLocale: (locale: AppLocale) => void;
  tr: (arabicText: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'ar',
  dir: 'rtl',
  intlTag: 'ar-SA',
  setLocale: () => {},
  tr: (text) => text,
});

export function I18nProvider({
  locale,
  setLocale,
  children,
}: {
  locale: AppLocale;
  setLocale: (next: AppLocale) => void;
  children: ReactNode;
}) {
  const value = useMemo<I18nContextValue>(() => {
    const meta = getLocaleMeta(locale);
    return {
      locale,
      dir: getLocaleDir(locale),
      intlTag: meta.intlTag,
      setLocale,
      tr: (arabicText: string) => trText(locale, arabicText),
    };
  }, [locale, setLocale]);

  return (
    <I18nContext.Provider value={value}>
      <LocaleDomBridge />
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
