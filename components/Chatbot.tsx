'use client'

import React, { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { MessageCircle, X, Send, Loader2 } from 'lucide-react'
import { trackChatbotOpen, trackChatbotMessage } from '@/lib/analytics'
import { logChatMessage } from '@/lib/firestore'
import ChatContactDraft from './ChatContactDraft'
import type { ContactDraft } from '@/lib/chat/tools/contact'

// A source the answer cites, returned by /api/chat.
interface Source {
  n: number
  title: string
  heading: string
  url: string | null
}

interface Message {
  text: string
  isBot: boolean
  timestamp: Date
  sources?: Source[]
  draft?: ContactDraft | null // a message the visitor can review and send
  isError?: boolean // errors are shown but not sent back as conversation history
}

// Matches the server's limit (CHAT_MAX_QUESTION_CHARS); the server enforces it.
const MAX_QUESTION_CHARS = 500

const ERROR_TEXT =
  'Sorry, I encountered an error. Please try again or contact Roshan directly at roshanbc9860@gmail.com'

const Chatbot = () => {
  const [isOpen, setIsOpen] = useState(false)
  const [messages, setMessages] = useState<Message[]>([
    {
      text: "Hi! I'm Roshan's AI assistant. Ask me anything about his experience, skills, or projects!",
      isBot: true,
      timestamp: new Date(),
    },
  ])
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  // Other parts of the page (like the featured-project section) can open the
  // chat, optionally with a suggested question typed in for the visitor.
  useEffect(() => {
    const open = (e: Event) => {
      const question = (e as CustomEvent<{ question?: string }>).detail?.question
      setIsOpen((wasOpen) => {
        if (!wasOpen) trackChatbotOpen()
        return true
      })
      if (question) setInput(question)
    }
    window.addEventListener('open-chatbot', open)
    return () => window.removeEventListener('open-chatbot', open)
  }, [])

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  const handleSend = async () => {
    if (!input.trim() || isLoading) return

    const userMessage: Message = {
      text: input,
      isBot: false,
      timestamp: new Date(),
    }

    // Recent turns let the bot understand follow-ups like "what stack did it use?".
    // The opening greeting and error messages are not part of the conversation.
    const history = messages
      .slice(1)
      .filter((m) => !m.isError)
      .slice(-6)
      .map((m) => ({ role: m.isBot ? 'assistant' : 'user', text: m.text }))

    setMessages((prev) => [...prev, userMessage])
    const currentInput = input
    setInput('')
    setIsLoading(true)

    trackChatbotMessage(currentInput)

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: currentInput, history }),
      })
      const data: { answer?: string; sources?: Source[]; draft?: ContactDraft | null; error?: string } = await res
        .json()
        .catch(() => ({}))

      if (!res.ok || !data.answer) {
        setMessages((prev) => [
          ...prev,
          { text: data.error || ERROR_TEXT, isBot: true, timestamp: new Date(), isError: true },
        ])
        return
      }

      const botResponse: Message = {
        text: data.answer,
        isBot: true,
        timestamp: new Date(),
        sources: data.sources ?? [],
        draft: data.draft ?? null,
      }

      setMessages((prev) => [...prev, botResponse])

      // Save the full exchange so you can read what visitors actually asked
      logChatMessage(currentInput, data.answer)
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        { text: ERROR_TEXT, isBot: true, timestamp: new Date(), isError: true },
      ])
    } finally {
      setIsLoading(false)
    }
  }

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const quickQuestions = [
    'Tell me about your experience',
    'What are your key skills?',
    'Show me your projects',
    'How can I contact you?',
  ]

  return (
    <>
      {/* Chat Button */}
      <motion.button
        onClick={() => {
          if (!isOpen) trackChatbotOpen()
          setIsOpen(!isOpen)
        }}
        className="fixed bottom-8 right-6 md:bottom-10 md:right-8 z-50 p-4 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full shadow-lg shadow-purple-500/30 hover:shadow-xl transition-all duration-300 flex items-center gap-2"
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        aria-label="Open chat"
      >
        {/* Attention pulse ring (only when closed) */}
        {!isOpen && (
          <span className="absolute inset-0 rounded-full bg-blue-500/40 animate-ping" />
        )}
        <AnimatePresence mode="wait">
          {isOpen ? (
            <motion.div
              key="close"
              initial={{ rotate: -90, opacity: 0 }}
              animate={{ rotate: 0, opacity: 1 }}
              exit={{ rotate: 90, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="relative z-10"
            >
              <X size={24} className="text-white" />
            </motion.div>
          ) : (
            <motion.div
              key="open"
              initial={{ rotate: 90, opacity: 0 }}
              animate={{ rotate: 0, opacity: 1 }}
              exit={{ rotate: -90, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="relative z-10 flex items-center gap-2"
            >
              <MessageCircle size={24} className="text-white" />
              <span className="text-white text-sm font-semibold pr-1 whitespace-nowrap">
                Ask about me
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.button>

      {/* Chat Window */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="fixed bottom-24 right-6 z-50 w-96 max-w-[calc(100vw-3rem)] h-[min(500px,_calc(100dvh_-_8rem))] glass-effect rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="bg-gradient-to-r from-blue-500 to-purple-600 p-4 flex items-center gap-3">
              <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
                <MessageCircle size={20} className="text-white" />
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-white">AI Assistant</h3>
              </div>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {messages.map((message, index) => (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3 }}
                  className={`flex ${message.isBot ? 'justify-start' : 'justify-end'}`}
                >
                  <div
                    className={`${message.draft ? 'w-full' : 'max-w-[80%]'} p-3 rounded-2xl ${
                      message.isBot
                        ? 'bg-white/10 text-gray-200'
                        : 'bg-gradient-to-r from-blue-500 to-purple-600 text-white'
                    }`}
                  >
                    <p className="text-sm whitespace-pre-wrap">{message.text}</p>
                    {message.sources && message.sources.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-white/10">
                        <p className="text-[11px] uppercase tracking-wide text-gray-400 mb-1">Sources</p>
                        <div className="flex flex-wrap gap-1.5">
                          {message.sources.map((source) => (
                            <a
                              key={source.n}
                              href={source.url ?? undefined}
                              target={source.url && /\.pdf$|^https?:/.test(source.url) ? '_blank' : undefined}
                              rel="noopener noreferrer"
                              title={`Section: ${source.heading}`}
                              className="text-[11px] px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-blue-300 hover:bg-white/10 transition-colors"
                            >
                              [{source.n}] {source.title}
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                    {message.draft && <ChatContactDraft draft={message.draft} />}
                  </div>
                </motion.div>
              ))}
              
              {isLoading && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex justify-start"
                >
                  <div className="bg-white/10 p-3 rounded-2xl">
                    <Loader2 size={20} className="animate-spin text-blue-400" />
                  </div>
                </motion.div>
              )}
              
              <div ref={messagesEndRef} />
            </div>

            {/* Quick Questions */}
            {messages.length <= 1 && (
              <div className="px-4 pb-2">
                <p className="text-xs text-gray-400 mb-2">Quick questions:</p>
                <div className="flex flex-wrap gap-2">
                  {quickQuestions.map((question, index) => (
                    <button
                      key={index}
                      onClick={() => {
                        setInput(question)
                      }}
                      className="text-xs px-3 py-1 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full transition-colors"
                    >
                      {question}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Input */}
            <div className="p-4 border-t border-white/10">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyPress={handleKeyPress}
                  placeholder="Type your message..."
                  aria-label="Type your message"
                  maxLength={MAX_QUESTION_CHARS}
                  disabled={isLoading}
                  className="flex-1 bg-white/5 border border-white/10 rounded-full px-4 py-2 text-sm text-white placeholder-gray-400 focus:outline-none focus:border-blue-500/50 disabled:opacity-50"
                />
                <button
                  aria-label="Send message"
                  onClick={handleSend}
                  disabled={!input.trim() || isLoading}
                  className="p-2 bg-gradient-to-r from-blue-500 to-purple-600 rounded-full hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isLoading ? (
                    <Loader2 size={18} className="text-white animate-spin" />
                  ) : (
                    <Send size={18} className="text-white" />
                  )}
                </button>
              </div>
              {input.length > MAX_QUESTION_CHARS - 100 && (
                <p className="mt-1 text-right text-[11px] text-gray-400">
                  {input.length}/{MAX_QUESTION_CHARS}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

export default Chatbot
