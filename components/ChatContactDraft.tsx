'use client'

import React, { useState } from 'react'
import { CheckCircle2, Loader2, Send } from 'lucide-react'
import { sendContactMessage } from '@/lib/contact'
import { logContactSubmission } from '@/lib/firestore'
import { trackEvent } from '@/lib/analytics'
import { CONTACT_LIMITS, EMAIL_PATTERN, type ContactDraft } from '@/lib/chat/tools/contact'

type Status = 'editing' | 'sending' | 'sent' | 'error' | 'cancelled'

const inputClass =
  'w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-blue-500/50 disabled:opacity-60'

/**
 * The chatbot's contact draft. The AI only filled these fields in; nothing is
 * sent until the visitor presses "Send to Roshan" here, in their own browser.
 */
export default function ChatContactDraft({ draft }: { draft: ContactDraft }) {
  const [fields, setFields] = useState<ContactDraft>(draft)
  const [status, setStatus] = useState<Status>('editing')

  const update = (key: keyof ContactDraft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setFields((f) => ({ ...f, [key]: e.target.value }))

  const trimmed = {
    name: fields.name.trim(),
    email: fields.email.trim(),
    subject: fields.subject.trim(),
    message: fields.message.trim(),
  }
  const canSend = Boolean(trimmed.name && EMAIL_PATTERN.test(trimmed.email) && trimmed.message)
  const busy = status === 'sending'

  const send = async () => {
    if (!canSend || busy) return
    setStatus('sending')
    try {
      const ok = await sendContactMessage(trimmed, 'Portfolio Chatbot')
      if (!ok) return setStatus('error')
      setStatus('sent')
      trackEvent('chatbot_contact_sent', { message_length: trimmed.message.length })
      logContactSubmission(trimmed)
    } catch {
      setStatus('error')
    }
  }

  if (status === 'sent') {
    return (
      <div className="mt-2 flex items-start gap-2 rounded-xl border border-green-500/30 bg-green-500/10 p-3 text-xs text-green-200">
        <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
        <span>Sent to Roshan. He will reply to {trimmed.email}.</span>
      </div>
    )
  }

  if (status === 'cancelled') {
    return <p className="mt-2 text-xs text-gray-400">Draft discarded. Nothing was sent.</p>
  }

  return (
    <div className="mt-2 space-y-2 rounded-xl border border-white/15 bg-black/20 p-3">
      <p className="text-[11px] uppercase tracking-wide text-gray-400">Draft to Roshan · not sent yet</p>
      <input
        aria-label="Your name"
        placeholder="Your name"
        value={fields.name}
        onChange={update('name')}
        maxLength={CONTACT_LIMITS.name}
        disabled={busy}
        className={inputClass}
      />
      <input
        aria-label="Your email"
        placeholder="Your email"
        type="email"
        value={fields.email}
        onChange={update('email')}
        maxLength={CONTACT_LIMITS.email}
        disabled={busy}
        className={inputClass}
      />
      <input
        aria-label="Subject"
        placeholder="Subject (optional)"
        value={fields.subject}
        onChange={update('subject')}
        maxLength={CONTACT_LIMITS.subject}
        disabled={busy}
        className={inputClass}
      />
      <textarea
        aria-label="Message"
        placeholder="Your message"
        rows={5}
        value={fields.message}
        onChange={update('message')}
        maxLength={CONTACT_LIMITS.message}
        disabled={busy}
        className={`${inputClass} resize-none`}
      />
      {status === 'error' && (
        <p className="text-xs text-red-300">
          Couldn&apos;t send. Please try again, or email roshanbc9860@gmail.com.
        </p>
      )}
      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={() => setStatus('cancelled')}
          disabled={busy}
          className="text-xs px-3 py-1.5 rounded-full border border-white/15 text-gray-300 hover:bg-white/5 disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={send}
          disabled={!canSend || busy}
          title={canSend ? undefined : 'Add your name, a valid email and a message'}
          className="text-xs px-3 py-1.5 rounded-full bg-gradient-to-r from-blue-500 to-purple-600 text-white flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
          Send to Roshan
        </button>
      </div>
    </div>
  )
}
