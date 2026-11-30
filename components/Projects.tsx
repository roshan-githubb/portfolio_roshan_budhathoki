'use client'

import React from 'react'
import { motion } from 'framer-motion'
import { useInView } from 'react-intersection-observer'
import TiltCard from './TiltCard'
import { HeartPulse, Building2, ShoppingCart, FileText, LayoutDashboard, Video, Gamepad2, Wallet, Github } from 'lucide-react'

const Projects = () => {
  const [ref, inView] = useInView({
    triggerOnce: true,
    threshold: 0.1,
  })

  const projects = [
    {
      title: 'Ledgerproof: Payments Ledger API',
      description: 'Multi-tenant payments ledger on Postgres: race-safe transfers, idempotent retries and tenant isolation, every guarantee proven by a test. Its AI assistant cannot state a number the ledger did not produce.',
      technologies: ['TypeScript', 'Node.js', 'Fastify', 'PostgreSQL', 'Claude API', 'k6'],
      icon: Wallet,
      gradient: 'from-lime-500/20 to-green-600/20',
      tile: 'from-lime-500 to-green-600',
      edge: '#166534',
      featured: true,
      link: 'https://github.com/roshan-githubb/ledgerproof',
    },
    {
      title: 'SajiloPlay: Multi-Game Platform',
      description: 'A single web app bundling a collection of casual games with instant, no-install play, a unified UI, score tracking and smooth, responsive gameplay.',
      technologies: ['Next.js', 'React', 'TypeScript', 'Tailwind CSS'],
      icon: Gamepad2,
      gradient: 'from-violet-500/20 to-indigo-600/20',
      tile: 'from-violet-500 to-indigo-600',
      edge: '#3730a3',
      featured: true,
    },
    {
      title: 'Healthcare Management System',
      description: 'HIPAA-compliant platform for patient records, appointments and medical data, with role-based access and real-time sync.',
      technologies: ['React', 'TypeScript', 'Java', 'Spring Boot', 'MySQL', 'AWS'],
      icon: HeartPulse,
      gradient: 'from-rose-500/20 to-red-600/20',
      tile: 'from-rose-500 to-red-600',
      edge: '#991b1b',
      featured: true,
    },
    {
      title: 'Short-Form Video Social App',
      description: 'TikTok-inspired platform with video uploads, infinite-scroll feed, likes, comments and profiles, built for smooth playback.',
      technologies: ['Next.js', 'React', 'TypeScript', 'Tailwind CSS', 'Video.js'],
      icon: Video,
      gradient: 'from-fuchsia-500/20 to-purple-600/20',
      tile: 'from-fuchsia-500 to-purple-600',
      edge: '#6b21a8',
      featured: true,
    },
    {
      title: 'Multivendor E-Commerce Platform',
      description: 'Scalable marketplace on Medusa.js with a Next.js storefront, featuring vendor management, catalogs, orders and payments.',
      technologies: ['Next.js', 'Medusa.js', 'Mercurius', 'React', 'PostgreSQL'],
      icon: ShoppingCart,
      gradient: 'from-emerald-500/20 to-teal-600/20',
      tile: 'from-emerald-500 to-teal-600',
      edge: '#115e59',
      featured: true,
    },
    {
      title: 'Business Admin Dashboard',
      description: 'Sales analytics, inventory and order management with Khalti payments, delivering real-time insights that drove business growth.',
      technologies: ['React', 'TypeScript', 'Node.js', 'MongoDB', 'Chart.js'],
      icon: LayoutDashboard,
      gradient: 'from-blue-500/20 to-indigo-600/20',
      tile: 'from-blue-500 to-indigo-600',
      edge: '#3730a3',
      featured: false,
    },
    {
      title: 'Drag-and-Drop Form Builder',
      description: 'Google Forms-style builder with conditional logic, validation, real-time collaboration and an analytics dashboard.',
      technologies: ['React', 'TypeScript', 'Node.js', 'MongoDB', 'Tailwind CSS'],
      icon: FileText,
      gradient: 'from-amber-500/20 to-orange-600/20',
      tile: 'from-amber-500 to-orange-600',
      edge: '#9a3412',
      featured: false,
    },
    {
      title: 'Dynamics 365 Business Central ERP',
      description: 'Customized ERP for multiple clients, with bespoke modules, reports and integrations using C#, AL and SSRS.',
      technologies: ['C#', 'AL Language', '.NET', 'SQL Server', 'SSRS'],
      icon: Building2,
      gradient: 'from-sky-500/20 to-cyan-600/20',
      tile: 'from-sky-500 to-cyan-600',
      edge: '#155e75',
      featured: false,
    },
  ]

  return (
    <section id="projects" className="py-20 relative">
      <div className="container mx-auto px-4 md:px-6">
        <motion.div
          ref={ref}
          initial={{ opacity: 0, y: 50 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6 }}
        >
          <h2 className="section-title gradient-text">Featured Projects</h2>
          <p className="text-center text-gray-400 mb-12 max-w-2xl mx-auto">
            Showcasing impactful solutions built with modern technologies and best practices
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 max-w-7xl mx-auto">
            {projects.map((project, index) => (
              <TiltCard
                key={index}
                initial={{ opacity: 0, y: 30 }}
                animate={inView ? { opacity: 1, y: 0 } : {}}
                transition={{ duration: 0.5, delay: index * 0.1 }}
                className="glass-effect rounded-2xl overflow-hidden group"
              >
                {/* Project Image */}
                {/* Mini 3D scene: perspective grid floor with the icon tile floating above its shadow */}
                <div className={`relative h-40 bg-gradient-to-br ${project.gradient} overflow-hidden`}>
                  <div aria-hidden className="grid-floor" />
                  <div aria-hidden className="absolute left-1/2 bottom-7 -translate-x-1/2 w-16 h-3 rounded-[50%] bg-black/50 blur-md" />
                  <div className="absolute inset-0 flex items-center justify-center pb-4">
                    <div className="float-3d" style={{ animationDelay: `${index * -0.6}s` }}>
                      <div
                        className={`icon-3d w-16 h-16 rounded-2xl bg-gradient-to-br ${project.tile} flex items-center justify-center`}
                        style={{ '--edge': project.edge } as React.CSSProperties}
                      >
                        <project.icon className="w-8 h-8 text-white drop-shadow" strokeWidth={1.75} />
                      </div>
                    </div>
                  </div>
                  {project.featured && (
                    <div className="absolute top-4 right-4 px-3 py-1 bg-gradient-to-r from-blue-500 to-purple-600 rounded-full text-xs font-semibold">
                      Featured
                    </div>
                  )}
                </div>

                {/* Project Content */}
                <div className="p-6">
                  <div className="flex items-start justify-between mb-2">
                    <h3 className="text-xl font-bold text-white group-hover:text-blue-400 transition-colors">
                      {project.title}
                    </h3>
                  </div>
                  <p className="text-gray-400 text-sm mb-4">
                    {project.description}
                  </p>

                  {/* Technologies */}
                  <div className="flex flex-wrap gap-2">
                    {project.technologies.map((tech) => (
                      <span
                        key={tech}
                        className="px-2 py-1 bg-blue-500/10 border border-blue-500/30 rounded text-xs text-blue-300"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>

                  {project.link && (
                    <a
                      href={project.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-blue-300 hover:text-blue-200 transition-colors"
                    >
                      <Github size={16} />
                      View on GitHub
                    </a>
                  )}
                </div>
              </TiltCard>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  )
}

export default Projects
