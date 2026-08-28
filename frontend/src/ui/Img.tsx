/**
 * Img — an image that fades in when it decodes and fails gracefully. Product thumbnails hotlink
 * retailer CDNs (variable speed, some 404s); a hard pop-in or a broken-image glyph both read as
 * jank. This holds a calm placeholder tint, fades the image in on load, and on error just hides
 * the image so the placeholder remains. Drop-in for a plain <img> in any grid/card.
 */
import { useState } from 'react'

export default function Img({
  src, alt, className = '', imgClassName = '',
}: {
  src: string | null | undefined
  alt: string
  className?: string
  imgClassName?: string
}) {
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const empty = !src || failed
  return (
    <div className={`relative overflow-hidden bg-inset ${className}`}>
      {/* Shimmer only while a real src is still decoding — a missing/failed image shows the
          calm 'no image' state instead of pulsing forever. */}
      {!loaded && !empty && <div className="absolute inset-0 animate-pulse bg-inset" />}
      {src && !failed && (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`h-full w-full object-cover transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'} ${imgClassName}`}
        />
      )}
      {empty && (
        <div className="absolute inset-0 grid place-items-center text-[11px] text-mute">no image</div>
      )}
    </div>
  )
}
