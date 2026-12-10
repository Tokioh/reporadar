import { useState } from 'react'
import {
  Check,
  Copy,
  Cpu,
  Layers,
  Loader2,
  Play,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react'

interface McpModalProps {
  open: boolean
  defaultRepo?: string
  defaultQuery?: string
  onClose: () => void
}

type ClientTab = 'codex' | 'claude' | 'json'
type ModalTab = 'connect' | 'playground'
type ToolChoice = 'search_repositories' | 'extract_repo_blueprint'

function getMcpEndpointUrl(): string {
  const base = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/+$/, '')
  if (base) return `${base}/functions/v1/mcp`
  return 'https://ufyisopiajsapkiaftli.supabase.co/functions/v1/mcp'
}

export function McpModal({ open, defaultRepo, defaultQuery, onClose }: McpModalProps) {
  const mcpUrl = getMcpEndpointUrl()

  const [modalTab, setModalTab] = useState<ModalTab>('connect')
  const [clientTab, setClientTab] = useState<ClientTab>('codex')
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  // Live Playground state
  const [toolChoice, setToolChoice] = useState<ToolChoice>('search_repositories')
  const [searchInput, setSearchInput] = useState(
    defaultQuery || 'Next.js SaaS starter with Stripe billing, auth, and Postgres'
  )
  const [repoInput, setRepoInput] = useState(defaultRepo || 'midday-ai/midday')
  const [goalInput, setGoalInput] = useState(
    'Extract auth, billing, and dashboard patterns to adapt into my project'
  )
  const [modeInput, setModeInput] = useState<'new_project' | 'adapt_existing'>('adapt_existing')
  const [running, setRunning] = useState(false)
  const [toolOutput, setToolOutput] = useState<string | null>(null)
  const [toolLatency, setToolLatency] = useState<number | null>(null)
  const [toolError, setToolError] = useState<string | null>(null)

  if (!open) return null

  const snippets: Record<ClientTab, { label: string; subtitle: string; code: string }> = {
    codex: {
      label: 'Codex CLI',
      subtitle: 'Add RepoRadar directly to OpenAI Codex CLI',
      code: `codex mcp add reporadar --url ${mcpUrl}`,
    },
    claude: {
      label: 'Claude Code',
      subtitle: 'Connect via Streamable HTTP transport',
      code: `claude mcp add --transport http reporadar ${mcpUrl}`,
    },
    json: {
      label: 'Antigravity / Cursor / .mcp.json',
      subtitle: 'Drop into .mcp.json, Cursor MCP settings, or Antigravity MCP config',
      code: JSON.stringify(
        {
          mcpServers: {
            reporadar: {
              url: mcpUrl,
            },
          },
        },
        null,
        2
      ),
    },
  }

  const samplePrompt =
    'Usa el MCP de reporadar para buscar repositorios con auth multi-tenant, pagos con Stripe y Postgres. Muéstrame los datos y % de similitud, y luego extrae el blueprint técnico del mejor match para adaptarlo a mi proyecto.'

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000)
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  }

  async function runLiveMcpCall() {
    setRunning(true)
    setToolError(null)
    const startedAt = performance.now()

    try {
      const toolArgs =
        toolChoice === 'search_repositories'
          ? { query: searchInput.trim(), limit: 5 }
          : {
              repo_full_name: repoInput.trim(),
              target_goal: goalInput.trim(),
              mode: modeInput,
            }

      const res = await fetch(mcpUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: Date.now(),
          method: 'tools/call',
          params: {
            name: toolChoice,
            arguments: toolArgs,
          },
        }),
      })

      const json = await res.json()
      if (!res.ok || json.error) {
        throw new Error(json?.error?.message || `MCP HTTP ${res.status}`)
      }

      const text = json?.result?.content?.[0]?.text ?? JSON.stringify(json, null, 2)
      setToolOutput(text)
      setToolLatency(Math.round(performance.now() - startedAt))
    } catch (err) {
      setToolError(err instanceof Error ? err.message : 'MCP call failed')
    } finally {
      setRunning(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-emerald-500/30 bg-zinc-950 shadow-[0_0_60px_-15px_rgba(62,207,142,0.4)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-zinc-800/90 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-300">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-zinc-100">RepoRadar Remote MCP Server</h2>
                <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                  Streamable HTTP
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Connect Codex, Claude Code, Cursor, or Antigravity directly to RepoRadar&apos;s{' '}
                <span className="font-mono text-emerald-300">pgvector</span> search &amp; blueprint
                extractor.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="flex items-center gap-2 border-b border-zinc-800/80 bg-zinc-950/60 px-6 py-2.5">
          <button
            type="button"
            onClick={() => setModalTab('connect')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              modalTab === 'connect'
                ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
            }`}
          >
            <Terminal className="h-3.5 w-3.5" />
            Connect AI Client
          </button>
          <button
            type="button"
            onClick={() => setModalTab('playground')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              modalTab === 'playground'
                ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40'
                : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
            }`}
          >
            <Play className="h-3.5 w-3.5" />
            Live MCP Tester
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {modalTab === 'connect' ? (
            <div className="space-y-5">
              {/* Endpoint URL */}
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Remote MCP Endpoint (Supabase Edge Function — Zero Install)
                </label>
                <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/90 px-3 py-2">
                  <code className="flex-1 truncate font-mono text-xs text-emerald-300">
                    {mcpUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText('url', mcpUrl)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:border-emerald-500/50 hover:text-emerald-200"
                  >
                    {copiedKey === 'url' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy URL
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Client Snippet Tabs */}
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['codex', 'claude', 'json'] as ClientTab[]).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setClientTab(tab)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                        clientTab === tab
                          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {snippets[tab].label}
                    </button>
                  ))}
                </div>

                <div className="mt-2.5 rounded-xl border border-zinc-800 bg-[#0b100e] p-3.5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-zinc-400">{snippets[clientTab].subtitle}</span>
                    <button
                      type="button"
                      onClick={() => copyText(clientTab, snippets[clientTab].code)}
                      className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:border-emerald-500/40 hover:text-emerald-200"
                    >
                      {copiedKey === clientTab ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-emerald-200">
                    {snippets[clientTab].code}
                  </pre>
                </div>
              </div>

              {/* 4 MCP Tools Grid */}
              <div>
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  <Layers className="h-3.5 w-3.5 text-emerald-400" />
                  Exposed MCP Tools (4)
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {[
                    {
                      name: 'search_repositories',
                      desc: 'Semantic + Hybrid RRF search returning repo metadata and exact % similarity.',
                    },
                    {
                      name: 'extract_repo_blueprint',
                      desc: 'Pulls live folder tree, dependencies & README to extract/adapt features into your project.',
                    },
                    {
                      name: 'find_similar_repositories',
                      desc: 'Repo-to-repo pgvector lookup to discover semantic alternatives.',
                    },
                    {
                      name: 'index_github_repository',
                      desc: 'Indexes any public GitHub repo live with gte-small and broadcasts via Realtime.',
                    },
                  ].map((tool) => (
                    <div
                      key={tool.name}
                      className="rounded-xl border border-zinc-800/90 bg-zinc-900/50 p-3"
                    >
                      <code className="font-mono text-xs font-semibold text-emerald-300">
                        {tool.name}
                      </code>
                      <p className="mt-1 text-xs leading-relaxed text-zinc-400">{tool.desc}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Example Prompt */}
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    Try this prompt in your AI agent once connected
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('prompt', samplePrompt)}
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-200 hover:bg-emerald-500/20"
                  >
                    {copiedKey === 'prompt' ? (
                      <>
                        <Check className="h-3 w-3" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy Prompt
                      </>
                    )}
                  </button>
                </div>
                <p className="mt-2 text-xs italic leading-relaxed text-zinc-300">
                  &ldquo;{samplePrompt}&rdquo;
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Tool Picker */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setToolChoice('search_repositories')}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                    toolChoice === 'search_repositories'
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  1. search_repositories
                </button>
                <button
                  type="button"
                  onClick={() => setToolChoice('extract_repo_blueprint')}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                    toolChoice === 'extract_repo_blueprint'
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  2. extract_repo_blueprint
                </button>
              </div>

              {toolChoice === 'search_repositories' ? (
                <div>
                  <label className="text-xs font-medium text-zinc-300">
                    Describe what features the repository should have
                  </label>
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-100 focus:border-emerald-500/60 focus:outline-none"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="text-xs font-medium text-zinc-300">
                        Repository (owner/repo)
                      </label>
                      <input
                        type="text"
                        value={repoInput}
                        onChange={(e) => setRepoInput(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100 focus:border-emerald-500/60 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-zinc-300">Adaptation Mode</label>
                      <select
                        value={modeInput}
                        onChange={(e) =>
                          setModeInput(e.target.value as 'new_project' | 'adapt_existing')
                        }
                        className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 focus:border-emerald-500/60 focus:outline-none"
                      >
                        <option value="adapt_existing">Adapt features into existing project</option>
                        <option value="new_project">Start new project from blueprint</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-zinc-300">
                      Features to extract or target goal
                    </label>
                    <input
                      type="text"
                      value={goalInput}
                      onChange={(e) => setGoalInput(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 focus:border-emerald-500/60 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={runLiveMcpCall}
                  disabled={running}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-60"
                >
                  {running ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  Execute Live MCP Tool (JSON-RPC 2.0)
                </button>

                {toolLatency !== null && (
                  <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 font-mono text-[11px] text-emerald-300">
                    {toolLatency}ms live response
                  </span>
                )}
              </div>

              {toolError && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                  {toolError}
                </div>
              )}

              {toolOutput && (
                <div className="rounded-xl border border-zinc-800 bg-[#0b100e] p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono text-[11px] text-zinc-400">
                      MCP Tool Text Payload (returned to AI agent)
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText('output', toolOutput)}
                      className="inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:border-emerald-500/40"
                    >
                      {copiedKey === 'output' ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Copy Blueprint
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="max-h-80 overflow-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-zinc-200">
                    {toolOutput}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
