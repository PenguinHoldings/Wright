'use client'

import { plan as getPlan, type Design } from '@wright/engine'
import { designable, type DesignStep } from '@wright/engine/agent'
import { Loader2, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useDesign } from '@/lib/design-store'
import { STEP_LABEL } from '@/lib/room-designer'

/**
 * The designer, in the room you're looking at: "design this room" while it stands empty, what it's
 * doing while it works, and its idea for the room once it's done (with a redesign).
 */
/** What a room's design goes through, in order (a change in words has its own single step). */
const DESIGN_STEPS: DesignStep[] = ['planning', 'searching', 'choosing', 'laying out']

export default function RoomDesigner({ design, roomId }: { design: Design; roomId: string }) {
  const designing = useDesign((s) => s.designing)
  const designRoom = useDesign((s) => s.designRoom)
  const [asking, setAsking] = useState(false)
  const room = getPlan(design.plan).rooms.find((r) => r.id === roomId)
  if (!room || !designable(room.type)) return null
  const arrangement = design.rooms[roomId]?.arrangement
  const busyHere = designing?.roomId === roomId
  const card = 'pointer-events-auto mx-auto w-full max-w-md rounded-2xl bg-panel/95 px-4 py-3 shadow-[0_2px_16px_rgba(28,27,25,0.10)] backdrop-blur'

  if (busyHere) {
    return (
      <div data-testid="room-designing" className={card}>
        <p className="flex items-center gap-2 text-[13.5px] font-medium"><Loader2 className="h-4 w-4 animate-spin" />{STEP_LABEL[designing.step]}</p>
        {/* How far along: the four things a design takes, or a plain moving bar for a change in words. */}
        {DESIGN_STEPS.includes(designing.step) ? (
          <div data-testid="room-designing-steps" className="mt-2.5 flex gap-1" aria-label={`Step ${DESIGN_STEPS.indexOf(designing.step) + 1} of ${DESIGN_STEPS.length}`}>
            {DESIGN_STEPS.map((st, i) => (
              <span key={st} className={`h-[3px] flex-1 overflow-hidden rounded-full ${i < DESIGN_STEPS.indexOf(designing.step) ? 'bg-ink/70' : 'bg-inset'}`}>
                {i === DESIGN_STEPS.indexOf(designing.step) && <span className="loading-slide block h-full w-1/3 rounded-full bg-ink/70" />}
              </span>
            ))}
          </div>
        ) : (
          <div className="mt-2.5 h-[3px] overflow-hidden rounded-full bg-inset"><div className="loading-slide h-full w-1/3 rounded-full bg-ink/70" /></div>
        )}
        <p className="mt-2 text-[12px] text-mute">{designing.step === 'revising' ? 'A change takes under a minute. You can keep looking around.' : 'Your designer takes a minute or two for a room. You can keep looking around.'}</p>
      </div>
    )
  }
  if (!arrangement) {
    if (!design.designer) return null
    return (
      <div data-testid="room-empty" className={card}>
        <p className="text-[13.5px] font-medium">{room.name} is empty — as you bought it.</p>
        <button
          data-testid="design-room"
          disabled={!!designing}
          onClick={() => void designRoom(roomId)}
          className="mt-2.5 flex h-10 w-full items-center justify-center gap-2 rounded-full bg-ink text-[13.5px] font-medium text-panel disabled:opacity-40"
        >
          <Sparkles className="h-4 w-4" />{designing ? 'Your designer is on another room…' : 'Design this room'}
        </button>
      </div>
    )
  }
  return (
    <div data-testid="room-designed" className={card}>
      <p className="text-[11.5px] font-medium uppercase tracking-[0.06em] text-mute">Your designer’s idea</p>
      <p data-testid="room-concept" className="mt-1 line-clamp-3 text-[13px] leading-5 text-ink-soft">{arrangement.note ?? 'Designed for you.'}</p>
      {asking ? (
        // A redesign replaces the room (and, on the free allowance, uses one of its designs): asked once.
        <div data-testid="redesign-confirm" className="mt-2 flex items-center gap-2">
          <p className="min-w-0 flex-1 text-[12.5px] text-ink-soft">Start this room again from scratch?</p>
          <button onClick={() => setAsking(false)} className="h-8 rounded-full px-3 text-[12.5px] text-mute hover:text-ink">Keep it</button>
          <button data-testid="redesign-yes" disabled={!!designing} onClick={() => { setAsking(false); void designRoom(roomId) }} className="h-8 rounded-full bg-ink px-3.5 text-[12.5px] font-medium text-panel disabled:opacity-40">Redesign</button>
        </div>
      ) : (
        <button data-testid="redesign-room" disabled={!!designing} onClick={() => setAsking(true)} className="mt-1.5 text-[12.5px] text-ink-soft underline underline-offset-2 hover:text-ink disabled:opacity-40">
          Redesign this room
        </button>
      )}
    </div>
  )
}
