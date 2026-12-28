import type { Metadata, Viewport } from 'next'
import { Anton, Instrument_Sans } from 'next/font/google'
import './globals.css'

const body = Instrument_Sans({ subsets: ['latin'], variable: '--f-body' })
const head = Anton({ subsets: ['latin'], weight: '400', variable: '--f-head' })

export const metadata: Metadata = {
  title: 'Monster fan concept',
  description: 'An unofficial, scroll-driven 3D fan concept for eight Monster flavours.',
  icons: { icon: '/logo/claw.svg' },
  robots: { index: false, follow: false },
}
export const viewport: Viewport = { themeColor: '#74d11c' }

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${head.variable}`}>
      {/* extensions such as ColorZilla add attributes to <body> before React loads */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  )
}
