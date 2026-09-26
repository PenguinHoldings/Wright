'use client'

import { useEffect } from 'react'
import { track } from '@/lib/analytics'

/** Fire one analytics event when a (server-rendered) page mounts. */
export default function Track({ name, props }: { name: string; props?: Record<string, string | number | boolean | null> }) {
  const key = JSON.stringify(props ?? {})
  useEffect(() => { track(name, JSON.parse(key)) }, [name, key])
  return null
}
