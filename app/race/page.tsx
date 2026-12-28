import type { Metadata, Viewport } from 'next'
import { Barlow_Condensed } from 'next/font/google'
import Race from '@/components/race/Race'

const plate = Barlow_Condensed({ subsets: ['latin'], weight: ['500', '700'], style: ['normal', 'italic'], variable: '--f-plate' })

export const metadata: Metadata = {
  title: 'Raat Race',
  description: 'A night street race through a wet city, with the police behind you.',
  icons: { icon: '/race.svg' },
}
export const viewport: Viewport = { themeColor: '#0b0f11', width: 'device-width', initialScale: 1, viewportFit: 'cover' }

export default function Page() {
  return <div className={plate.variable}><Race /></div>
}
