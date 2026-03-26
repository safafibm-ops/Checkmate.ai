'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  getProjects, createProject, deleteProject, startDeepScan,
  getCurrentUser, logout, isAuthenticated,
  Project, ScanEvent, Issue
} from '@/lib/api'
import {
  Plus, LogOut, ExternalLink, Trash2, Zap, Activity,
  ChevronDown, ChevronUp, AlertTriangle, CheckCircle2,
  Terminal, Eye, ArrowRight, GitBranch, BookOpen
} from 'lucide-react'

const SEVERITY_CONFIG = {
  critical: { color: 'text-red-400', bg: 'bg-red-400/10', border: 'border-red-400/30', label: 'Critical' },
  high: { color: 'text-orange-400', bg: 'bg-orange-400/10', border: 'border-orange-400/30', label: 'High' },
  medium: { color: 'text-yellow-400', bg: 'bg-yellow-400/10', border: 'border-yellow-400/30', label: 'Medium' },
  low: { color: 'text-blue-400', bg: 'bg-blue-400/10', border: 'border-blue-400/30', label: 'Low' },
  info: { color: 'text-gray-400', bg: 'bg-gray-400/10', border: 'border-gray-400/30', label: 'Info' },
}

function ScoreBar({ score }: { score: number | null | undefined }) {
  if (score == null) return <span className="text-gray-600 text-xs font-mono">No runs yet</span>
  const color = score >= 80 ? 'bg-[#00ff88]' : score >= 60 ? 'bg-yellow-400' : 'bg-red-400'
  const textColor = score >= 80 ? 'text-[#00ff88]' : score >= 60 ? 'text-yellow-400' : 'text-red-400'
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-[#1a1d2e] rounded-full overflow-hidden">
        <div className={`h-full ${color} rounded-full transition-all`} style={{ width: `${score}%` }} />
      </div>
      <span className={`text-xs font-mono font-bold ${textColor}`}>{score}</span>
    </div>
  )
}

function IssueCard({ issue }: { issue: Issue }) {
  const [expanded, setExpanded] = useState(false)
  const cfg = SEVERITY_CONFIG[issue.severity] || SEVERITY_CONFIG.info
  return (
    <div className={`rounded-lg border ${cfg.border} ${cfg.bg}`}>
      <button onClick={() => setExpanded(!expanded)} className="w-full flex items-start gap-3 p-3 text-left hover:bg-white/5 transition-colors">
        <span className={`text-xs font-mono font-semibold px-2 py-0.5 rounded border ${cfg.color} ${cfg.border} flex-shrink-0 mt-0.5`}>{cfg.label}</span>
        <p className="text-sm text-gray-200 flex-1 text-left">{issue.title}</p>
        {expanded ? <ChevronUp className="w-4 h-4 text-gray-600 flex-shrink-0 mt-0.5" /> : <ChevronDown className="w-4 h-4 text-gray-600 flex-shrink-0 mt-0.5" />}
      </button>
      {expanded && (
        <div className="px-3 pb-3 pt-2 border-t border-white/5 space-y-2">
          <p className="text-sm text-gray-300">{issue.description}</p>
          {issue.reproduction_steps && (
            <pre className="text-xs text-gray-400 bg-black/30 rounded p-2.5 whitespace-pre-wrap font-mono">{issue.reproduction_steps}</pre>
          )}
          {issue.screenshot_b64 && (
            <img src={`data:image/png;base64,${issue.screenshot_b64}`} alt="Screenshot" className="rounded border border-[#1a1d2e] w-full" />
          )}
        </div>
      )}
    </div>
  )
}

export default function DashboardPage() {
  const router = useRouter()
  const [user, setUser] = useState<any>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)

  // New project modal
  const [showNewProject, setShowNewProject] = useState(false)
  const [newProject, setNewProject] = useState({ name: '', url: '', description: '' })
  const [creating, setCreating] = useState(false)

  // Deep scan state
  const [scanProjectId, setScanProjectId] = useState<number | null>(null)
  const [scanUrl, setScanUrl] = useState('')
  const [customScenario, setCustomScenario] = useState('')
  const [scanning, setScanning] = useState(false)
  const [scanLogs, setScanLogs] = useState<string[]>([])
  const [scanProgress, setScanProgress] = useState(0)
  const [scanResult, setScanResult] = useState<ScanEvent | null>(null)
  const [scenarios, setScenarios] = useState<any[]>([])
  const stopRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (!isAuthenticated()) { router.push('/auth'); return }
    setUser(getCurrentUser())
    loadProjects()
  }, [])

  const loadProjects = async () => {
    try {
      const data = await getProjects()
      setProjects(data)
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  const handleCreateProject = async () => {
    if (!newProject.name || !newProject.url) return
    setCreating(true)
    try {
      let url = newProject.url
      if (!url.startsWith('http')) url = 'https://' + url
      await createProject(newProject.name, url, newProject.description)
      setShowNewProject(false)
      setNewProject({ name: '', url: '', description: '' })
      await loadProjects()
    } catch (e: any) {
      alert(e.message)
    } finally {
      setCreating(false)
    }
  }

  const handleDeleteProject = async (id: number) => {
    if (!confirm('Delete this project?')) return
    await deleteProject(id)
    await loadProjects()
  }

  const handleDeepScan = () => {
    if (!scanUrl.trim()) return
    let url = scanUrl.trim()
    if (!url.startsWith('http')) url = 'https://' + url

    setScanning(true)
    setScanLogs([`Starting deep scan for ${url}...`])
    setScanProgress(0)
    setScanResult(null)
    setScenarios([])

    const stop = startDeepScan(
      url,
      scanProjectId,
      customScenario.trim() || null,
      (event) => {
        if (event.type === 'status') {
          setScanProgress(event.progress || 0)
          setScanLogs(prev => [...prev, event.message || ''])
        } else if (event.type === 'scenarios') {
          setScenarios(event.scenarios || [])
          setScanLogs(prev => [...prev, `📋 ${event.count} test scenarios planned`])
        } else if (event.type === 'scenario_complete') {
          setScanLogs(prev => [...prev, `✓ ${event.scenario} — ${event.issues_found} issue(s)`])
        } else if (event.type === 'complete') {
          setScanResult(event)
          setScanning(false)
          loadProjects()
        } else if (event.type === 'error') {
          setScanLogs(prev => [...prev, `❌ Error: ${event.message}`])
          setScanning(false)
        }
      },
      () => setScanning(false),
      (e) => { setScanLogs(prev => [...prev, `❌ ${e}`]); setScanning(false) }
    )
    stopRef.current = stop
  }

  const handleLogout = () => {
    logout()
    router.push('/')
  }

  return (
    <div className="min-h-screen bg-[#07080d] text-gray-200">
      {/* Sidebar */}
      <div className="fixed left-0 top-0 bottom-0 w-56 bg-[#0d0f1a] border-r border-[#1a1d2e] flex flex-col z-40">
        <div className="p-4 border-b border-[#1a1d2e]">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-7 h-7 rounded bg-[#00e5ff]/10 border border-[#00e5ff]/30 flex items-center justify-center">
              <span className="text-[#00e5ff] text-xs font-mono font-bold">✓</span>
            </div>
            <span className="font-display font-semibold text-white text-sm">checkmate.ai</span>
          </Link>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#00e5ff]/5 border border-[#00e5ff]/10 text-[#00e5ff] text-sm">
            <Activity className="w-4 h-4" /> Dashboard
          </div>
          <button
            onClick={() => setScanProjectId(null)}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-gray-400 hover:text-white hover:bg-white/5 text-sm transition-colors"
          >
            <Zap className="w-4 h-4" /> New Scan
          </button>
          <Link href="/" className="flex items-center gap-2 px-3 py-2 rounded-lg text-gray-400 hover:text-white hover:bg-white/5 text-sm transition-colors">
            <Terminal className="w-4 h-4" /> Quick Scan
          </Link>
        </nav>

        <div className="p-3 border-t border-[#1a1d2e]">
          <div className="px-3 py-2 mb-1">
            <p className="text-xs text-gray-300 font-medium truncate">{user?.name}</p>
            <p className="text-xs text-gray-600 truncate">{user?.email}</p>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-gray-500 hover:text-red-400 hover:bg-red-400/5 text-sm transition-colors"
          >
            <LogOut className="w-4 h-4" /> Sign out
          </button>
        </div>
      </div>

      {/* Main content */}
      <div className="ml-56 p-8">
        <div className="max-w-4xl">
          {/* Header */}
          <div className="flex items-center justify-between mb-8">
            <div>
              <h1 className="font-display text-2xl font-bold text-white">Dashboard</h1>
              <p className="text-sm text-gray-500 mt-0.5">Manage your projects and run AI-powered tests</p>
            </div>
            <button
              onClick={() => setShowNewProject(true)}
              className="flex items-center gap-2 px-4 py-2 bg-[#00e5ff] text-black rounded-lg font-semibold text-sm hover:bg-[#00b8cc] transition-colors font-display"
            >
              <Plus className="w-4 h-4" /> New Project
            </button>
          </div>

          {/* Deep Scan Panel */}
          <div className="bg-[#0d0f1a] rounded-xl border border-[#1a1d2e] p-5 mb-8">
            <div className="flex items-center gap-2 mb-4">
              <Zap className="w-4 h-4 text-[#00e5ff]" />
              <h2 className="font-display font-semibold text-white text-sm">Deep AI Scan</h2>
              <span className="text-xs text-gray-600">— Claude plans & Playwright executes</span>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <label className="block text-xs text-gray-600 font-mono mb-1.5 uppercase tracking-wider">URL to test</label>
                <input
                  type="text"
                  value={scanUrl}
                  onChange={e => setScanUrl(e.target.value)}
                  placeholder="https://yourapp.com"
                  className="w-full bg-black/40 border border-[#1a1d2e] rounded-lg px-3 py-2.5 text-sm text-white placeholder-gray-700 outline-none focus:border-[#00e5ff]/40 transition-colors font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-600 font-mono mb-1.5 uppercase tracking-wider">Project (optional)</label>
                <select
                  value={scanProjectId ?? ''}
                  onChange={e => setScanProjectId(e.target.value ? parseInt(e.target.value) : null)}
                  className="w-full bg-black/40 border border-[#1a1d2e] rounded-lg px-3 py-2.5 text-sm text-gray-300 outline-none focus:border-[#00e5ff]/40 transition-colors"
                >
                  <option value="">No project</option>
                  {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
            </div>

            <div className="mb-3">
              <label className="block text-xs text-gray-600 font-mono mb-1.5 uppercase tracking-wider">
                Custom scenario (optional — natural language)
              </label>
              <input
                type="text"
                value={customScenario}
                onChange={e => setCustomScenario(e.target.value)}
                placeholder='e.g. "Log in with test@test.com, add item to cart, proceed to checkout"'
                className="w-full bg-black/40 border border-[#1a1d2e] rounded-lg px-3 py-2.5 text-sm text-white placeholder-gray-700 outline-none focus:border-[#00e5ff]/40 transition-colors"
              />
            </div>

            <button
              onClick={handleDeepScan}
              disabled={scanning || !scanUrl.trim()}
              className="flex items-center gap-2 px-5 py-2.5 bg-[#00e5ff] text-black rounded-lg font-semibold text-sm hover:bg-[#00b8cc] disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-display"
            >
              {scanning ? (
                <><span className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin" /> Running...</>
              ) : (
                <><Zap className="w-4 h-4" /> Start Deep Scan</>
              )}
            </button>

            {/* Progress */}
            {(scanning || scanLogs.length > 0) && (
              <div className="mt-4 space-y-3">
                {scanning && (
                  <div className="h-1 bg-[#1a1d2e] rounded-full overflow-hidden">
                    <div className="h-full bg-[#00e5ff] rounded-full transition-all duration-500" style={{ width: `${scanProgress}%` }} />
                  </div>
                )}
                <div className="bg-black/60 rounded-lg border border-[#1a1d2e] p-3 h-36 overflow-y-auto">
                  {scanLogs.map((l, i) => (
                    <div key={i} className="text-xs font-mono text-[#00e5ff] leading-5">
                      <span className="text-gray-700 select-none">{'>'} </span>{l}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Scan result */}
            {scanResult && (
              <div className="mt-4 space-y-3 animate-slide-up">
                <div className="flex items-center gap-4 p-4 bg-black/30 rounded-lg border border-[#1a1d2e]">
                  <div className="text-center">
                    <div className={`text-3xl font-bold font-mono ${(scanResult.score || 0) >= 80 ? 'text-[#00ff88]' : (scanResult.score || 0) >= 60 ? 'text-yellow-400' : 'text-red-400'}`}>
                      {scanResult.score}
                    </div>
                    <div className="text-xs text-gray-600">score</div>
                  </div>
                  <p className="text-sm text-gray-300 flex-1">{scanResult.summary}</p>
                </div>

                {scanResult.issues && scanResult.issues.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-mono text-gray-500 uppercase tracking-wider">Issues found ({scanResult.issues.length})</p>
                    {scanResult.issues.map((issue, i) => <IssueCard key={i} issue={issue} />)}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Projects */}
          <div>
            <h2 className="font-display font-semibold text-white mb-4 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-gray-500" />
              Projects ({projects.length})
            </h2>

            {loading ? (
              <div className="space-y-3">
                {[1, 2].map(i => (
                  <div key={i} className="h-20 bg-[#0d0f1a] rounded-xl border border-[#1a1d2e] animate-pulse" />
                ))}
              </div>
            ) : projects.length === 0 ? (
              <div className="text-center py-12 bg-[#0d0f1a] rounded-xl border border-[#1a1d2e]">
                <GitBranch className="w-8 h-8 text-gray-700 mx-auto mb-3" />
                <p className="text-gray-500 text-sm">No projects yet</p>
                <button onClick={() => setShowNewProject(true)} className="mt-3 text-sm text-[#00e5ff] hover:underline">
                  Create your first project →
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {projects.map(p => (
                  <div key={p.id} className="flex items-center gap-4 p-4 bg-[#0d0f1a] rounded-xl border border-[#1a1d2e] hover:border-[#2a2d3e] transition-colors group">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-display font-semibold text-white text-sm">{p.name}</span>
                        <a href={p.url} target="_blank" rel="noopener" className="text-gray-600 hover:text-[#00e5ff] transition-colors">
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                      <p className="text-xs text-gray-600 font-mono truncate">{p.url}</p>
                      <div className="mt-2 w-32">
                        <ScoreBar score={p.last_score} />
                      </div>
                    </div>
                    <div className="text-right text-xs text-gray-600">
                      <p>{p.total_runs} run{p.total_runs !== 1 ? 's' : ''}</p>
                    </div>
                    <button
                      onClick={() => {
                        setScanProjectId(p.id)
                        setScanUrl(p.url)
                        window.scrollTo({ top: 0, behavior: 'smooth' })
                      }}
                      className="px-3 py-1.5 text-xs text-[#00e5ff] border border-[#00e5ff]/30 rounded-lg hover:bg-[#00e5ff]/10 transition-colors opacity-0 group-hover:opacity-100 font-mono"
                    >
                      Scan
                    </button>
                    <button
                      onClick={() => handleDeleteProject(p.id)}
                      className="p-1.5 text-gray-600 hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* New Project Modal */}
      {showNewProject && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-[#0d0f1a] rounded-xl border border-[#1a1d2e] p-6 w-full max-w-md animate-slide-up">
            <h2 className="font-display font-bold text-white mb-5">New Project</h2>

            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-xs text-gray-500 font-mono mb-1.5 uppercase tracking-wider">Project name</label>
                <input
                  type="text"
                  value={newProject.name}
                  onChange={e => setNewProject({ ...newProject, name: e.target.value })}
                  placeholder="My App"
                  className="w-full bg-black/40 border border-[#1a1d2e] rounded-lg px-4 py-3 text-sm text-white placeholder-gray-700 outline-none focus:border-[#00e5ff]/50 transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 font-mono mb-1.5 uppercase tracking-wider">URL</label>
                <input
                  type="text"
                  value={newProject.url}
                  onChange={e => setNewProject({ ...newProject, url: e.target.value })}
                  placeholder="https://myapp.com"
                  className="w-full bg-black/40 border border-[#1a1d2e] rounded-lg px-4 py-3 text-sm text-white placeholder-gray-700 outline-none focus:border-[#00e5ff]/50 transition-colors font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 font-mono mb-1.5 uppercase tracking-wider">Description (optional)</label>
                <input
                  type="text"
                  value={newProject.description}
                  onChange={e => setNewProject({ ...newProject, description: e.target.value })}
                  placeholder="Production app for..."
                  className="w-full bg-black/40 border border-[#1a1d2e] rounded-lg px-4 py-3 text-sm text-white placeholder-gray-700 outline-none focus:border-[#00e5ff]/50 transition-colors"
                />
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setShowNewProject(false)}
                className="flex-1 py-2.5 text-sm text-gray-400 border border-[#1a1d2e] rounded-lg hover:border-[#2a2d3e] transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateProject}
                disabled={creating || !newProject.name || !newProject.url}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-[#00e5ff] text-black text-sm font-semibold rounded-lg hover:bg-[#00b8cc] disabled:opacity-50 transition-colors font-display"
              >
                {creating ? <span className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin" /> : 'Create Project'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
