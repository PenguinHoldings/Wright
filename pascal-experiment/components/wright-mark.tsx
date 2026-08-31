type WrightMarkProps = {
  className?: string
  strokeWidth?: number
}

/** A plan corner with one editable control point: Wright's architectural mark. */
export default function WrightMark({ className = 'h-5 w-5', strokeWidth = 1.7 }: WrightMarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="square"
      strokeLinejoin="miter"
      className={className}
      aria-hidden="true"
    >
      <path d="M5 4.5V19h14.5" />
      <path d="M9 8.5V15h6.5" opacity="0.55" />
      <rect x="3.7" y="17.7" width="2.6" height="2.6" rx="0.35" fill="currentColor" stroke="none" />
    </svg>
  )
}
