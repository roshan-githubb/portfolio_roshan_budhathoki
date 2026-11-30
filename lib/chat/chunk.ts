/**
 * Turns the markdown files in /content into small, self-contained chunks.
 *
 * Strategy: split on structure first, then on size.
 *  1. Each `## ` section is a natural unit of meaning, so sections are kept
 *     whole whenever possible.
 *  2. Small neighbouring sections are packed together up to MAX_WORDS, so a
 *     short project file usually becomes a single chunk.
 *  3. A section longer than MAX_WORDS is split between paragraphs or list
 *     items, never mid-sentence.
 *
 * Every chunk starts with its document title (e.g. "Project: SajiloPlay"). A
 * chunk like "Tech stack: Next.js, React..." means nothing on its own; the
 * title line tells both the search and the model which project it is about.
 *
 * Pure functions only (no file or network access), so it is easy to test.
 */

export const MAX_WORDS = 220

export interface ContentDoc {
  source: string // path relative to /content, with forward slashes
  title: string
  type: string
  url: string | null
  // false = every "## " section becomes its own chunk. Use it for files whose
  // sections are unrelated topics (summary vs contact vs availability), so a
  // question about one topic is not diluted by the others in the same chunk.
  pack: boolean
  body: string
}

export interface Chunk {
  source: string
  title: string
  heading: string
  url: string | null
  content: string
  words: number
}

interface Piece {
  heading: string
  text: string
  words: number
}

const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length

const TYPE_LABELS: Record<string, string> = {
  project: 'Project',
  experience: 'Work experience',
  profile: 'Profile',
}

/** Reads the `key: value` frontmatter block and strips TODO comments. */
export function parseDoc(source: string, raw: string): ContentDoc {
  let text = raw.replace(/\r\n/g, '\n')
  const meta: Record<string, string> = {}

  const fm = text.match(/^---\n([\s\S]*?)\n---\n?/)
  if (fm) {
    for (const line of fm[1].split('\n')) {
      // A "#" only starts a comment after whitespace, so `url: /#projects` keeps its anchor.
      const m = line.match(/^(\w+):\s*(.*?)(\s+#.*)?$/)
      if (m) meta[m[1]] = m[2]
    }
    text = text.slice(fm[0].length)
  }

  // HTML comments hold notes to self (TODOs); they must never reach the bot.
  text = text.replace(/<!--[\s\S]*?-->/g, '')

  const h1 = text.match(/^# (.+)$/m)
  const fallbackTitle = source.split('/').pop()!.replace(/\.md$/, '')

  return {
    source,
    title: meta.title || h1?.[1].trim() || fallbackTitle,
    type: meta.type || 'profile',
    url: meta.url || null,
    pack: meta.pack !== 'false',
    body: text,
  }
}

/** Splits text into paragraphs and individual list items. */
function splitIntoUnits(text: string): string[] {
  const units: string[] = []
  let paragraph: string[] = []
  const flushParagraph = () => {
    if (paragraph.length) units.push(paragraph.join(' '))
    paragraph = []
  }
  for (const line of text.split('\n')) {
    if (!line.trim()) flushParagraph()
    else if (/^\s*([-*]|\d+\.)\s/.test(line)) {
      flushParagraph()
      units.push(line.trim())
    } else paragraph.push(line.trim())
  }
  flushParagraph()
  return units
}

/** Breaks one oversized section into pieces of at most MAX_WORDS. */
function splitSection(heading: string, text: string): Piece[] {
  const words = countWords(text)
  if (words <= MAX_WORDS) return [{ heading, text, words }]

  // A single huge paragraph gets split by sentence as a last resort.
  const units = splitIntoUnits(text).flatMap((u) =>
    countWords(u) > MAX_WORDS ? u.replace(/([.!?])\s+/g, '$1\n').split('\n') : [u]
  )

  const pieces: Piece[] = []
  let current: string[] = []
  let currentWords = 0
  const flush = () => {
    if (!current.length) return
    const part = pieces.length + 1
    pieces.push({
      heading: part === 1 ? heading : `${heading} (part ${part})`,
      text: current.join('\n'),
      words: currentWords,
    })
    current = []
    currentWords = 0
  }
  for (const unit of units) {
    const w = countWords(unit)
    if (currentWords && currentWords + w > MAX_WORDS) flush()
    current.push(unit)
    currentWords += w
  }
  flush()
  return pieces
}

export function chunkDoc(doc: ContentDoc): Chunk[] {
  // Split the body on "## " headings. Text before the first one (minus the
  // "# " title line) becomes an "Overview" section.
  const sections: { heading: string; text: string }[] = []
  let heading = 'Overview'
  let lines: string[] = []
  const pushSection = () => {
    const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
    if (text) sections.push({ heading, text })
  }
  for (const line of doc.body.split('\n')) {
    const h2 = line.match(/^##\s+(.+)$/)
    if (h2) {
      pushSection()
      heading = h2[1].trim()
      lines = []
    } else if (!/^#\s/.test(line)) {
      lines.push(line)
    }
  }
  pushSection()

  const pieces = sections.flatMap((s) => splitSection(s.heading, s.text))

  // Pack neighbouring pieces together until the next one would not fit.
  const label = TYPE_LABELS[doc.type] ?? 'Profile'
  const header = `${label}: ${doc.title}`
  const chunks: Chunk[] = []
  let group: Piece[] = []
  let groupWords = 0
  const flush = () => {
    if (!group.length) return
    const content = [header, ...group.map((p) => `## ${p.heading}\n${p.text}`)].join('\n\n')
    chunks.push({
      source: doc.source,
      title: doc.title,
      heading: group.map((p) => p.heading).join(', '),
      url: doc.url,
      content,
      words: countWords(content),
    })
    group = []
    groupWords = 0
  }
  for (const piece of pieces) {
    if (groupWords && (!doc.pack || groupWords + piece.words > MAX_WORDS)) flush()
    group.push(piece)
    groupWords += piece.words
  }
  flush()
  return chunks
}
