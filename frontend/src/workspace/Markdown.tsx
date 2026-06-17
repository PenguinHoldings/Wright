/**
 * Markdown — a tiny, dependency-free renderer for the subset the Resolver actually emits:
 * paragraphs, bullet lists, and inline **bold** / *italic* / `code`. Deliberately not a full
 * CommonMark parser — chat replies and describe_scene output are short and structured, so this
 * keeps the bundle lean and the render predictable (no remark/rehype tree, no XSS surface from
 * raw HTML). If replies ever need tables/headings, swap in react-markdown behind this API.
 */
import React from 'react'

/** Parse inline `code`, **bold**, *italic* into React nodes. */
function inline(text: string, keyBase: string): React.ReactNode[] {
  // Split on the three inline tokens, keeping delimiters via capture groups.
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g)
  return parts.filter(Boolean).map((p, i) => {
    const key = `${keyBase}-${i}`
    if (p.startsWith('`') && p.endsWith('`')) {
      return <code key={key} className="rounded bg-wright-black/50 px-1 py-0.5 font-mono text-[0.85em] text-wright-accent">{p.slice(1, -1)}</code>
    }
    if (p.startsWith('**') && p.endsWith('**')) {
      return <strong key={key} className="font-semibold text-wright-white">{p.slice(2, -2)}</strong>
    }
    if (p.startsWith('*') && p.endsWith('*')) {
      return <em key={key}>{p.slice(1, -1)}</em>
    }
    return <React.Fragment key={key}>{p}</React.Fragment>
  })
}

const isBullet = (l: string) => /^\s*[-*•]\s+/.test(l)
const bulletText = (l: string) => l.replace(/^\s*[-*•]\s+/, '')

export default function Markdown({ text, className = '' }: { text: string; className?: string }) {
  const lines = text.split('\n')
  const blocks: React.ReactNode[] = []
  let list: string[] = []

  const flushList = () => {
    if (!list.length) return
    const items = list
    blocks.push(
      <ul key={`ul-${blocks.length}`} className="my-1 list-none space-y-0.5">
        {items.map((it, i) => (
          <li key={i} className="flex gap-2">
            <span className="select-none text-wright-accent/70">•</span>
            <span>{inline(it, `li-${blocks.length}-${i}`)}</span>
          </li>
        ))}
      </ul>,
    )
    list = []
  }

  lines.forEach((line, i) => {
    if (isBullet(line)) { list.push(bulletText(line)); return }
    flushList()
    if (line.trim() === '') return
    blocks.push(<p key={`p-${i}`} className="my-0.5">{inline(line, `p-${i}`)}</p>)
  })
  flushList()

  return <div className={`leading-relaxed ${className}`}>{blocks}</div>
}
