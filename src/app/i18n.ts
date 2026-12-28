import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from '../locales/en.json'

declare module 'i18next' {
  // Makes a missing or misspelled translation key a type error.
  interface CustomTypeOptions {
    resources: { translation: typeof en }
  }
}

i18next.on('languageChanged', (language) => {
  document.documentElement.lang = language
  document.documentElement.dir = i18next.dir(language)
})

void i18next.use(initReactI18next).init({
  resources: { en: { translation: en } },
  lng: 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false }, // React already escapes text
})

export default i18next
