import { Suspense } from 'react'
import SignInScreen from '@/components/sign-in-screen'

export default function SignInPage() {
  return <Suspense fallback={<div className="min-h-dvh bg-ground" />}><SignInScreen /></Suspense>
}
