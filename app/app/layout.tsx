import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import { getLang } from '@/lib/lang-server'
import { dirOf } from '@/lib/i18n'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-500.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
// The folio (taste intake, concepts): editorial serif, the designer's hand, drawing-set labels.
import '@fontsource/libre-caslon-display/latin-400.css'
import '@fontsource/libre-caslon-text/latin-400.css'
import '@fontsource/libre-caslon-text/latin-400-italic.css'
import '@fontsource/kalam/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import './globals.css'

// Arabic text in IBM Plex Sans Arabic, preloaded and held (no fallback-font flash); Latin stays IBM Plex Sans.
const plexArabic = localFont({
  src: [
    { path: '../../node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-400-normal.woff2', weight: '400' },
    { path: '../../node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-500-normal.woff2', weight: '500' },
    { path: '../../node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-600-normal.woff2', weight: '600' },
  ],
  variable: '--font-plex-arabic',
  display: 'block',
  preload: true,
})

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
  title: 'Wright',
  description: 'Your apartment, designed, priced and specified — ready for your contractor.',
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' }

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const lang = await getLang()
  return (
    <html lang={lang} dir={dirOf(lang)} className={plexArabic.variable}>
      <head>
        {/* Where the 3D's model decoders come from: have the connections open before they are asked for. */}
        <link rel="preconnect" href="https://www.gstatic.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
      </head>
      <body>{children}</body>
    </html>
  )
}
