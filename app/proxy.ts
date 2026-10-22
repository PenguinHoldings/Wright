import { NextResponse, type NextRequest } from 'next/server'
import { LANG_COOKIE } from './lib/i18n'

/**
 * A shared link opens in the sender's language: `?lang=ar` becomes the language cookie, on this very
 * request too (so the page renders right-to-left at once) and for the visits that follow.
 */
export function proxy(req: NextRequest) {
  const lang = req.nextUrl.searchParams.get('lang')
  if (lang !== 'ar' && lang !== 'en') return NextResponse.next()
  const headers = new Headers(req.headers)
  const others = (req.headers.get('cookie') ?? '').split(';').map((s) => s.trim()).filter((s) => s && !s.startsWith(`${LANG_COOKIE}=`))
  headers.set('cookie', [...others, `${LANG_COOKIE}=${lang}`].join('; '))
  const res = NextResponse.next({ request: { headers } })
  res.cookies.set(LANG_COOKIE, lang, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
  return res
}

export const config = { matcher: ['/((?!api|_next|.*[.].*).*)'] }
