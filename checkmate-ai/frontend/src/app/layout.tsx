import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Checkmate.ai — Autonomous Testing for Vibe-Coded Apps',
  description: 'Zero-config AI-powered QA. Drop in a URL, catch bugs before your users do.',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
