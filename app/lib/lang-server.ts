import { cookies, headers } from 'next/headers'
import { LANG_COOKIE, pickLang, type Lang } from './i18n'

/** The page's language: a `?lang=` link (the proxy turns it into the cookie), the cookie, else the browser. */
export async function getLang(): Promise<Lang> {
  const [c, h] = await Promise.all([cookies(), headers()])
  return pickLang(h.get('accept-language'), c.get(LANG_COOKIE)?.value)
}
