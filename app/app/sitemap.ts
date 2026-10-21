import type { MetadataRoute } from 'next'
import { COMPOUNDS } from '@/lib/units'

/** Every compound and unit page, in both languages. */
export default function sitemap(): MetadataRoute.Sitemap {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'
  const page = (path: string, priority: number): MetadataRoute.Sitemap[number] => ({
    url: `${site}${path}`, priority, changeFrequency: 'weekly',
    alternates: { languages: { en: `${site}${path}?lang=en`, ar: `${site}${path}?lang=ar` } },
  })
  return [
    page('/', 1), page('/c', 0.9),
    ...COMPOUNDS.flatMap((c) => [page(`/c/${c.id}`, 0.8), ...c.unitTypes.map((u) => page(`/c/${c.id}/${u.id}`, 0.7))]),
  ]
}
