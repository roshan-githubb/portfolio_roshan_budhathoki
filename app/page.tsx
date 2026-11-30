import React from 'react'
import Navigation from '@/components/Navigation'
import Hero from '@/components/Hero'
import About from '@/components/About'
import AgenticAI from '@/components/AgenticAI'
import Skills from '@/components/Skills'
import Experience from '@/components/Experience'
import Education from '@/components/Education'
import Projects from '@/components/Projects'
import AIAssistantShowcase from '@/components/AIAssistantShowcase'
import PersonalTraits from '@/components/PersonalTraits'
import Contact from '@/components/Contact'
import Chatbot from '@/components/Chatbot'
import Background3D from '@/components/Background3D'
import Spotlight from '@/components/Spotlight'
import DepthSection, { DepthAnchorScroll } from '@/components/DepthSection'

export default function Home() {
  return (
    // overflow-x-clip: sections growing as they fly past must not cause a horizontal scrollbar
    <main className="min-h-screen overflow-x-clip">
      <Background3D />
      <Spotlight />
      <DepthAnchorScroll />
      <Navigation />
      {/* The hero is already in front of you on load, so it only moves away */}
      <DepthSection approach={false}>
        <Hero />
      </DepthSection>
      <DepthSection>
        <About />
      </DepthSection>
      <DepthSection>
        <AgenticAI />
      </DepthSection>
      <DepthSection>
        <Skills />
      </DepthSection>
      <DepthSection>
        <Experience />
      </DepthSection>
      <DepthSection>
        <AIAssistantShowcase />
      </DepthSection>
      <DepthSection>
        <Projects />
      </DepthSection>
      <DepthSection>
        <PersonalTraits />
      </DepthSection>
      <DepthSection>
        <Education />
      </DepthSection>
      <DepthSection>
        <Contact />
      </DepthSection>
      <Chatbot />
    </main>
  )
}
