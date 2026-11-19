import { Fragment, type ReactNode } from 'react'

type Block =
  | { type: 'heading'; level: 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }

function parseDocument(markdown: string): Block[] {
  const blocks: Block[] = []
  let paragraph: string[] = []
  let list: string[] = []
  let orderedList = false

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ type: 'paragraph', text: paragraph.join(' ') })
      paragraph = []
    }
  }

  const flushList = () => {
    if (list.length) {
      blocks.push({ type: 'list', ordered: orderedList, items: list })
      list = []
    }
  }

  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) {
      flushParagraph()
      flushList()
      continue
    }
    if (line.startsWith('# ')) {
      flushParagraph()
      flushList()
      continue
    }

    const heading = /^(##|###)\s+(.+)$/.exec(line)
    if (heading) {
      flushParagraph()
      flushList()
      blocks.push({
        type: 'heading',
        level: heading[1] === '##' ? 2 : 3,
        text: heading[2],
      })
      continue
    }

    const bullet = /^[-*]\s+(.+)$/.exec(line)
    const numbered = /^\d+\.\s+(.+)$/.exec(line)
    if (bullet || numbered) {
      flushParagraph()
      const isOrdered = Boolean(numbered)
      if (list.length && orderedList !== isOrdered) flushList()
      orderedList = isOrdered
      list.push((bullet ?? numbered)![1])
      continue
    }

    flushList()
    paragraph.push(line)
  }

  flushParagraph()
  flushList()
  return blocks
}

function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*.+?\*\*|\[[^\]]+\]\([^)]+\))/g)
  return parts.map((part, index) => {
    const bold = /^\*\*(.+)\*\*$/.exec(part)
    if (bold) return <strong key={index} className="font-semibold text-ink">{bold[1]}</strong>

    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part)
    if (link) {
      const external = /^https?:\/\//i.test(link[2])
      return (
        <a
          key={index}
          href={link[2]}
          className="link-underline"
          {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
        >
          {link[1]}
        </a>
      )
    }

    return <Fragment key={index}>{part}</Fragment>
  })
}

export default function LegalDocumentContent({ markdown }: { markdown: string }) {
  return (
    <div className="space-y-5 text-sm leading-relaxed text-ink-600">
      {parseDocument(markdown).map((block, index) => {
        if (block.type === 'heading') {
          const Heading = block.level === 2 ? 'h2' : 'h3'
          return (
            <Heading
              key={index}
              className={
                block.level === 2
                  ? 'scroll-mt-24 border-b border-ink-100 pb-2 pt-3 text-lg font-semibold text-ink'
                  : 'scroll-mt-24 pt-1 text-base font-semibold text-ink'
              }
            >
              {block.text}
            </Heading>
          )
        }

        if (block.type === 'list') {
          const List = block.ordered ? 'ol' : 'ul'
          return (
            <List
              key={index}
              className={`space-y-1.5 pl-6 ${block.ordered ? 'list-decimal' : 'list-disc'}`}
            >
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{renderInline(item)}</li>
              ))}
            </List>
          )
        }

        return <p key={index}>{renderInline(block.text)}</p>
      })}
    </div>
  )
}
