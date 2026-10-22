'use client'

import { LANG_COOKIE, t, type Lang } from '@/lib/i18n'

/** Switch language: remembered in a cookie; the page reloads so its direction changes with it. */
export default function LangSwitch({ lang }: { lang: Lang }) {
  const other: Lang = lang === 'ar' ? 'en' : 'ar'
  return (
    <button
      data-testid="lang-switch"
      onClick={() => {
        document.cookie = `${LANG_COOKIE}=${other}; path=/; max-age=31536000; samesite=lax`
        const url = new URL(window.location.href)
        url.searchParams.delete('lang')
        window.location.replace(url.toString())
      }}
      className="h-11 rounded-full border border-rule px-3.5 text-[13.5px] font-medium text-text hover:bg-wash"
      lang={other}
    >
      {t(lang, 'switchLang')}
    </button>
  )
}
