import { LOOKS, PLANS } from '@wright/engine'
import Header from '@/components/flow/Header'
import BudgetPicker from '@/components/flow/BudgetPicker'
import TasteBudget from '@/components/taste/TasteBudget'
import Track from '@/components/Track'

export default async function StartBudget({ searchParams }: { searchParams: Promise<{ plan?: string; look?: string; taste?: string; household?: string }> }) {
  const q = await searchParams
  const planId = PLANS.find((p) => p.id === q.plan)?.id ?? PLANS[0]!.id
  const lookId = LOOKS.find((l) => l.id === q.look)?.id ?? LOOKS[0]!.id
  return (
    <main className="min-h-dvh bg-ground">
      <Header step="3 of 3 · Grade and budget" />
      {q.taste ? <TasteBudget planId={planId} household={!!q.household} /> : (
        <>
          <Track name="look_chosen" props={{ plan: planId, look: lookId }} />
          <BudgetPicker planId={planId} lookId={lookId} />
        </>
      )}
    </main>
  )
}
