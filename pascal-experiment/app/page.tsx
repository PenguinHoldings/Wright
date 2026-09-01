import { Suspense } from 'react'
import AuthGate from '@/components/auth-gate'
import HomeScreen from '@/components/home-screen'

export default function HomePage() {
  return <AuthGate><Suspense fallback={<div className="min-h-dvh bg-ground" />}><HomeScreen /></Suspense></AuthGate>
}
