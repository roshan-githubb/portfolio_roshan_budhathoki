/**
 * Read-only tool: Roshan's latest public GitHub repositories, live.
 *
 * Uses GitHub's public REST API, which can only read public data. Without a
 * token GitHub allows 60 requests per hour per IP address, so results are
 * cached for an hour. Setting GITHUB_TOKEN (a token with no scopes at all)
 * raises the limit to 5,000 per hour.
 */

export const GITHUB_USER = 'roshan-githubb'
export const GITHUB_REPOS_URL = `https://github.com/${GITHUB_USER}?tab=repositories`
const CACHE_MS = 60 * 60 * 1000

export interface RepoSummary {
  name: string
  description: string | null
  language: string | null
  stars: number
  lastUpdated: string // YYYY-MM-DD of the last push
  url: string
  liveDemo: string | null
}

interface GitHubRepo {
  name: string
  description: string | null
  language: string | null
  stargazers_count: number
  pushed_at: string
  html_url: string
  homepage: string | null
  fork: boolean
  archived: boolean
}

export const githubReposDeclaration = {
  name: 'get_github_repos',
  description:
    "Fetches Roshan's most recently updated public GitHub repositories, live from GitHub. " +
    'Use it when the visitor asks about his GitHub, his latest or recent repositories, ' +
    'his open-source code, or what he has been building lately.',
  parametersJsonSchema: {
    type: 'object',
    properties: {
      limit: { type: 'integer', description: 'How many repositories to return, 1 to 10. Default 5.' },
    },
  },
}

let cache: { at: number; repos: RepoSummary[] } | null = null

async function fetchRepos(): Promise<RepoSummary[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.repos

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'portfolio-chatbot',
  }
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`

  const res = await fetch(
    `https://api.github.com/users/${GITHUB_USER}/repos?type=owner&sort=pushed&direction=desc&per_page=30`,
    {
      headers,
      signal: AbortSignal.timeout(5000),
      // On Vercel, Next.js also caches this response across server instances.
      next: { revalidate: 3600 },
    } as RequestInit & { next?: { revalidate: number } }
  )
  if (!res.ok) throw new Error(`GitHub API returned ${res.status}`)

  const repos = ((await res.json()) as GitHubRepo[])
    // Forks are other people's code; the repo named after the user is just a profile README.
    .filter((r) => !r.fork && !r.archived && r.name.toLowerCase() !== GITHUB_USER)
    .map((r) => ({
      name: r.name,
      description: r.description,
      language: r.language,
      stars: r.stargazers_count,
      lastUpdated: r.pushed_at.slice(0, 10),
      url: r.html_url,
      liveDemo: r.homepage || null,
    }))

  cache = { at: Date.now(), repos }
  return repos
}

export async function getGithubRepos(args: Record<string, unknown>): Promise<RepoSummary[]> {
  const requested = Math.round(Number(args.limit))
  const limit = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), 10) : 5
  return (await fetchRepos()).slice(0, limit)
}
