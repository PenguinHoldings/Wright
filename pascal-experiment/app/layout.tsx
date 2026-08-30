import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Wright × Pascal experiment',
  description: 'A reversible Pascal Editor integration experiment for Wright.',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
