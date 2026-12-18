import {defineRouting} from 'next-intl/routing';

export const routing = defineRouting({
  locales: ['en', 'ja', 'ko', 'de', 'fr', 'ms', 'hi', 'vi', 'zh-HK', 'zh-TW'],
  defaultLocale: 'en'
});
