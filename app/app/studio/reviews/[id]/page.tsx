import ReviewDesk from '@/components/studio/ReviewDesk'

export const metadata = { title: 'Review · Wright Studio' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <ReviewDesk id={id} />
}
