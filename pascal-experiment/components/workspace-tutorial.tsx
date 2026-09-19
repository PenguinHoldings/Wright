'use client'

import { ArrowLeft, ArrowRight, Check, MousePointer2, Ruler, Sparkles, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import WrightMark from './wright-mark'

export const WORKSPACE_TUTORIAL_STORAGE_KEY = 'wright.pascal.workspace-tutorial.v1'

export const WORKSPACE_TUTORIAL_STEPS = [
  {
    id: 'navigate',
    title: 'Move around the home',
    body: 'Drag to orbit, scroll to zoom, and click any room or object to select it.',
    icon: MousePointer2,
  },
  {
    id: 'edit',
    title: 'Make a small change',
    body: 'Open Edit space to place furniture, choose finishes, or adjust a door or window.',
    icon: Ruler,
  },
  {
    id: 'ask',
    title: 'Ask Wright for a direction',
    body: 'Describe the room you want. Wright prepares a proposal before changing your home.',
    icon: Sparkles,
  },
  {
    id: 'review',
    title: 'Review before you apply',
    body: 'Check the proposal, bill, drawings, and build notes before you apply the change.',
    icon: Check,
  },
] as const

type TutorialStorage = Pick<Storage, 'getItem' | 'setItem'>

function browserStorage(): TutorialStorage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function hasCompletedWorkspaceTutorial(storage: TutorialStorage | null = browserStorage()): boolean {
  if (!storage) return false
  try {
    return storage.getItem(WORKSPACE_TUTORIAL_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function completeWorkspaceTutorial(storage: TutorialStorage | null = browserStorage()): void {
  if (!storage) return
  try {
    storage.setItem(WORKSPACE_TUTORIAL_STORAGE_KEY, '1')
  } catch {
    // A private browsing context can deny localStorage. The tour still works
    // for this session; the next visit may offer it again.
  }
}

export default function WorkspaceTutorial({
  onClose,
  onOpenDesign,
  onOpenWright,
}: {
  onClose: () => void
  onOpenDesign?: () => void
  onOpenWright?: () => void
}) {
  const [stepIndex, setStepIndex] = useState(0)
  const closeRef = useRef<HTMLButtonElement>(null)
  const step = WORKSPACE_TUTORIAL_STEPS[stepIndex]!
  const StepIcon = step.icon

  const close = useCallback(() => {
    completeWorkspaceTutorial()
    onClose()
  }, [onClose])

  useEffect(() => {
    closeRef.current?.focus()
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [close])

  const next = () => {
    if (stepIndex === WORKSPACE_TUTORIAL_STEPS.length - 1) {
      close()
      return
    }
    setStepIndex((current) => current + 1)
  }

  const openAction = (action?: () => void) => {
    action?.()
    next()
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-[210]" data-testid="workspace-tutorial">
      <section
        aria-labelledby="workspace-tutorial-title"
        aria-modal="false"
        className="wright-tutorial-card pointer-events-auto absolute bottom-5 right-5 w-[min(360px,calc(100vw-24px))] overflow-hidden rounded-xl border border-line bg-panel shadow-elevation-4"
        role="dialog"
      >
        <header className="flex items-center gap-2.5 border-b border-hairline px-4 py-3">
          <span className="grid h-7 w-7 flex-none place-items-center rounded-md border border-line text-brass">
            <WrightMark className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold">A quick tour of Wright</p>
            <p className="mt-0.5 text-[10px] text-mute">Four things to know before you start.</p>
          </div>
          <button
            ref={closeRef}
            aria-label="Close tutorial"
            className="rounded-md p-1.5 text-mute hover:bg-inset hover:text-ink"
            onClick={close}
            title="Close tutorial"
            type="button"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="px-4 py-4">
          <div className="flex items-center justify-between gap-3">
            <p className="font-data text-[9px] text-mute">{stepIndex + 1} / {WORKSPACE_TUTORIAL_STEPS.length}</p>
            <div aria-label={`Tutorial step ${stepIndex + 1} of ${WORKSPACE_TUTORIAL_STEPS.length}`} className="flex gap-1" role="group">
              {WORKSPACE_TUTORIAL_STEPS.map((item, index) => (
                <span key={item.id} className={`h-1 w-7 rounded-full ${index === stepIndex ? 'bg-brass' : 'bg-inset'}`} />
              ))}
            </div>
          </div>
          <div className="mt-4 flex gap-3">
            <span className="grid h-9 w-9 flex-none place-items-center rounded-lg bg-gold-wash text-brass">
              <StepIcon className="h-4 w-4" strokeWidth={1.8} />
            </span>
            <div className="min-w-0">
              <h2 id="workspace-tutorial-title" className="text-[14px] font-semibold tracking-[-0.01em]">{step.title}</h2>
              <p className="mt-1 text-[11.5px] leading-5 text-ink-soft">{step.body}</p>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {stepIndex > 0 && (
                <button onClick={() => setStepIndex((current) => current - 1)} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[10.5px] text-mute hover:bg-inset hover:text-ink" type="button">
                  <ArrowLeft className="h-3 w-3" /> Back
                </button>
              )}
              <button onClick={close} className="rounded-md px-2 py-1.5 text-[10.5px] text-mute hover:bg-inset hover:text-ink" type="button">Skip tutorial</button>
            </div>
            <div className="flex items-center gap-1.5">
              {step.id === 'edit' && onOpenDesign && <button onClick={() => openAction(onOpenDesign)} className="rounded-md border border-line bg-panel px-2.5 py-1.5 text-[10.5px] font-medium text-ink-soft hover:border-brass hover:text-ink" type="button">Edit space</button>}
              {step.id === 'ask' && onOpenWright && <button onClick={() => openAction(onOpenWright)} className="rounded-md border border-line bg-panel px-2.5 py-1.5 text-[10.5px] font-medium text-ink-soft hover:border-brass hover:text-ink" type="button">Ask Wright</button>}
              <button onClick={next} className="inline-flex items-center gap-1 rounded-md bg-ink px-3 py-1.5 text-[10.5px] font-medium text-white hover:opacity-85" type="button">{stepIndex === WORKSPACE_TUTORIAL_STEPS.length - 1 ? 'Done' : 'Next'}{stepIndex < WORKSPACE_TUTORIAL_STEPS.length - 1 && <ArrowRight className="h-3 w-3" />}</button>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
