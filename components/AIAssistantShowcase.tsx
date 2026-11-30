'use client'

import React from 'react'
import { motion } from 'framer-motion'
import { useInView } from 'react-intersection-observer'
import {
  ArrowRight,
  Bot,
  Database,
  FileText,
  FlaskConical,
  Github,
  MessageCircle,
  Quote,
  Search,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react'
// Written by `npm run eval` after every full run, so the site always shows the latest score.
import latest from '@/evals/latest.json'

const CODE_URL = 'https://github.com/roshan-githubb/portfolio_roshan_budhathoki/tree/master/lib/chat'

type Score = { passed: number; total: number }
const percent = (s: Score) => (s.total ? Math.round((s.passed / s.total) * 100) : 0)

interface StepProps {
  icon: React.ReactNode
  title: string
  detail: string
}

function Step({ icon, title, detail }: StepProps) {
  return (
    <div className="flex-1 min-w-0 rounded-xl border border-white/10 bg-white/5 p-3 text-center">
      <div className="mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-purple-600">
        {icon}
      </div>
      <p className="text-sm font-semibold text-white">{title}</p>
      <p className="mt-0.5 text-xs leading-snug text-gray-400">{detail}</p>
    </div>
  )
}

function Arrow() {
  return (
    <div className="flex items-center justify-center text-purple-300/70" aria-hidden>
      <ArrowRight size={18} className="rotate-90 md:rotate-0" />
    </div>
  )
}

function Flow({ label, steps }: { label: string; steps: StepProps[] }) {
  return (
    <div>
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400">{label}</p>
      <div className="flex flex-col gap-2 md:flex-row md:items-stretch">
        {steps.map((step, i) => (
          <React.Fragment key={step.title}>
            {i > 0 && <Arrow />}
            <Step {...step} />
          </React.Fragment>
        ))}
      </div>
    </div>
  )
}

const AIAssistantShowcase = () => {
  const [ref, inView] = useInView({ triggerOnce: true, threshold: 0.1 })

  const openChat = () =>
    window.dispatchEvent(
      new CustomEvent('open-chatbot', { detail: { question: 'How was this chatbot built?' } })
    )

  const scores = [
    { label: 'Correct answers', score: latest.answers, hint: 'questions my content covers' },
    { label: '"I don\'t know"', score: latest.idk, hint: 'questions it cannot answer' },
    { label: 'Refusals', score: latest.refusals, hint: 'off-topic and prompt-injection' },
  ]
  const runDate = new Date(latest.runAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })

  return (
    <section id="ai-assistant" className="py-20 relative">
      <div className="container mx-auto px-4 md:px-6" ref={ref}>
        <div className="text-center mb-4">
          <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold bg-gradient-to-r from-blue-500/10 to-purple-500/10 border border-purple-500/30 text-purple-300">
            <Sparkles size={16} />
            Featured project · live on this site
          </span>
        </div>
        <h2 className="section-title gradient-text">AI Portfolio Assistant</h2>
        <p className="text-center text-lg text-gray-300 max-w-3xl mx-auto mb-12">
          The &ldquo;Ask about me&rdquo; chat in the corner is a small production AI system. It answers only from my own
          content and shows its sources, says &ldquo;I don&apos;t know&rdquo; instead of guessing, uses tools, and is
          scored by an eval suite whenever it changes.
        </p>

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6 }}
          className="grid grid-cols-1 lg:grid-cols-5 gap-6 max-w-6xl mx-auto"
        >
          {/* Architecture */}
          <div className="lg:col-span-3 glass-effect rounded-2xl p-6 md:p-8 space-y-6">
            <h3 className="text-xl font-semibold text-white">How it works</h3>
            <Flow
              label="Every question"
              steps={[
                { icon: <ShieldCheck size={18} className="text-white" />, title: 'Guardrails', detail: 'Rate limit per visitor, 500-char cap' },
                { icon: <Search size={18} className="text-white" />, title: 'Search', detail: 'Gemini embedding, top matches in pgvector' },
                { icon: <Bot size={18} className="text-white" />, title: 'Answer', detail: 'Gemini Flash-Lite, sources only' },
                { icon: <Quote size={18} className="text-white" />, title: 'Reply', detail: 'Answer with cited sources, or "I don\'t know"' },
              ]}
            />
            <div className="rounded-xl border border-dashed border-purple-500/30 bg-purple-500/5 p-3 text-xs text-gray-300 flex items-start gap-2">
              <Wrench size={16} className="mt-0.5 shrink-0 text-purple-300" />
              <span>
                <span className="font-semibold text-white">Tools:</span> live GitHub repos (read-only) and a contact
                draft that only the visitor can send. The model has no &ldquo;send&rdquo; ability at all.
              </span>
            </div>
            <Flow
              label="Offline: building the knowledge base"
              steps={[
                { icon: <FileText size={18} className="text-white" />, title: 'Markdown', detail: 'Résumé, jobs, projects' },
                { icon: <Sparkles size={18} className="text-white" />, title: 'npm run ingest', detail: 'Chunk by section, embed' },
                { icon: <Database size={18} className="text-white" />, title: 'Postgres + pgvector', detail: 'Hosted on Neon' },
              ]}
            />
            <Flow
              label="Quality: on every change"
              steps={[
                { icon: <FlaskConical size={18} className="text-white" />, title: `${latest.cases} eval questions`, detail: 'Normal, unknown, off-topic, injection' },
                { icon: <Sparkles size={18} className="text-white" />, title: 'npm run eval', detail: 'Scored automatically' },
                { icon: <Database size={18} className="text-white" />, title: 'History', detail: 'Every run saved to compare' },
              ]}
            />
          </div>

          {/* Eval score + actions */}
          <div className="lg:col-span-2 flex flex-col gap-6">
            <div className="glass-effect rounded-2xl p-6 md:p-8">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-xl font-semibold text-white">Latest eval</h3>
                <span className="text-xs text-gray-400">{runDate}</span>
              </div>
              <p className="mt-1 text-4xl font-bold gradient-text">
                {percent(latest.overall)}%
                <span className="ml-2 text-base font-medium text-gray-400">
                  {latest.overall.passed}/{latest.overall.total} passed
                </span>
              </p>
              <div className="mt-5 space-y-3">
                {scores.map(({ label, score, hint }) => (
                  <div key={label}>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-200">{label}</span>
                      <span className="text-gray-300">
                        {score.passed}/{score.total}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-blue-500 to-purple-600"
                        style={{ width: `${percent(score)}%` }}
                      />
                    </div>
                    <p className="mt-0.5 text-[11px] text-gray-500">{hint}</p>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-xs text-gray-400">
                Average answer time: {(latest.avgLatencyMs / 1000).toFixed(1)}s
                {latest.errors > 0 && ` · ${latest.errors} not scored (API limit)`}
              </p>
            </div>

            <div className="glass-effect rounded-2xl p-6 md:p-8">
              <div className="flex flex-wrap gap-2 mb-5">
                {['Next.js 15', 'TypeScript', 'Gemini API', 'pgvector', 'Neon Postgres', 'Vercel'].map((tech) => (
                  <span key={tech} className="text-xs px-3 py-1 rounded-full bg-white/5 border border-white/10 text-gray-300">
                    {tech}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={openChat}
                  className="btn-primary !px-5 !py-2.5 text-sm whitespace-nowrap inline-flex items-center justify-center gap-2"
                >
                  <MessageCircle size={16} />
                  Ask it something
                </button>
                <a
                  href={CODE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary !px-5 !py-2.5 text-sm whitespace-nowrap inline-flex items-center justify-center gap-2"
                >
                  <Github size={16} />
                  View the code
                </a>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  )
}

export default AIAssistantShowcase
