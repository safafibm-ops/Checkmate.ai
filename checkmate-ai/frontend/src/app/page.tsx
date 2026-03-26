'use client'

import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import { startQuickScan, ScanEvent, Issue, isAuthenticated } from '@/lib/api'
import { ArrowRight, Zap, CheckCircle2, AlertTriangle, ChevronDown, ChevronUp, Terminal, Code, Eye } from 'lucide-react'

const SEVERITY_CONFIG = {
  critical: { color: 'text-red', bg: 'bg-red/10', border: 'border-red/30', icon: '🔴', label: 'Critical' },
  high: { color: 'text-yellow', bg: 'bg-yellow/10', border: 'border-yellow/30', icon: '🟠', label: 'High' },
  medium: { color: 'text-accent', bg: 'bg-accent/10', border: 'border-accent/30', icon: '🔵', label: 'Medium' },
  low: { color: 'text-text-dim', bg: 'bg-text-dim/10', border: 'border-text-dim/30', icon: '⚪', label: 'Low' },
  info: { color: 'text-text-dim', bg: 'bg-text-dim/10', border: 'border-text-dim/30', icon: 'ℹ️', label: 'Info' },
}

function ScoreRing({ score, title, grade }: { score: number, title: string, grade?: string }) {
  const radius = 54
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (score / 100) * circumference
  
  let color = '#10B981' // Green
  if (score < 60) color = '#EF4444' // Red
  else if (score < 80) color = '#F59E0B' // Yellow

  let computedGrade = grade
  if (!computedGrade && title !== 'Total Issues') {
    computedGrade = score < 60 ? 'F' : score < 70 ? 'D' : score < 80 ? 'C' : score < 90 ? 'B' : 'A'
  }

  return (
    <div className="flex flex-col items-center">
      <div className="relative flex items-center justify-center w-36 h-36">
        <svg className="absolute inset-0 w-full h-full -rotate-90">
          <circle cx="72" cy="72" r={radius} fill="none" stroke="#E2E8F0" strokeWidth="8" />
          <circle
            cx="72" cy="72" r={radius}
            fill="none" stroke={color} strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={title === 'Total Issues' ? 0 : offset}
            style={{ transition: 'stroke-dashoffset 1.2s cubic-bezier(0.4, 0, 0.2, 1)' }}
          />
        </svg>
        <div className="text-center z-10 flex flex-col items-center justify-center">
          <div className="text-3xl font-bold font-display" style={{ color }}>{score}</div>
        </div>
      </div>
      <div className="mt-4 text-center">
        <div className="text-sm font-semibold text-text">{title}</div>
        {computedGrade && <div className="text-xs font-bold mt-1 uppercase" style={{ color }}>Grade {computedGrade}</div>}
      </div>
    </div>
  )
}

function IssueCard({ issue }: { issue: Issue }) {
  const [expanded, setExpanded] = useState(false)
  const cfg = SEVERITY_CONFIG[issue.severity] || SEVERITY_CONFIG.info

  const renderSteps = (stepsStr: string) => {
    const steps = stepsStr.split('\n').filter(s => s.trim())
    return (
      <div className="bg-[#1A1A2E] text-[#F8FAFC] p-4 rounded-xl font-mono text-sm shadow-inner overflow-hidden border border-[#2D3348]">
         {steps.map((s, i) => {
             const cleanStep = s.replace(/^\d+\.\s*/, '')
             return (
               <div key={i} className="flex gap-3 mb-1.5 last:mb-0">
                  <span className="text-[#5E6AD2] select-none opacity-80">{i + 1}.</span>
                  <span className="text-blue-300 select-none">{'>'}</span>
                  <span className="text-gray-200">{cleanStep}</span>
               </div>
             )
         })}
      </div>
    )
  }

  const iconColor = cfg.color === 'text-red' ? '#EF4444' : cfg.color === 'text-yellow' ? '#F59E0B' : cfg.color === 'text-accent' ? '#5E6AD2' : '#64748B'

  return (
    <div className="bg-white rounded-xl shadow-card overflow-hidden transition-all duration-300 mb-3 border border-border hover:shadow-md">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between p-4 text-left hover:bg-muted/50 transition-colors"
      >
        <div className="flex items-center gap-4 flex-1 pr-4">
          <div className={`flex items-center px-3 py-1 rounded-full border ${cfg.bg} ${cfg.border} shrink-0`}>
             <span className="text-[10px] uppercase font-bold tracking-wider" style={{ color: iconColor }}>
               {cfg.label} · {issue.category.replace('-', ' ')}
             </span>
          </div>
          <p className="text-base font-semibold text-text truncate">{issue.title}</p>
        </div>
        <div className="flex items-center gap-4 shrink-0">
           {issue.url && <span className="text-xs text-text-dim font-mono hidden md:block max-w-[200px] truncate">{new URL(issue.url).pathname}</span>}
           {expanded ? <ChevronUp className="w-5 h-5 text-text-dim" /> : <ChevronDown className="w-5 h-5 text-text-dim" />}
        </div>
      </button>

      {expanded && (
        <div className="px-5 pb-5 border-t border-border pt-4 space-y-5 bg-white">
          <p className="text-sm text-text leading-relaxed font-sans">{issue.description}</p>
          
          {issue.reproduction_steps && (
            <div>
              <p className="text-xs font-semibold text-text uppercase tracking-widest mb-3">Reproduction Steps</p>
              {renderSteps(issue.reproduction_steps)}
            </div>
          )}

          {issue.suggested_fix_code && (
            <div className="mt-4 pt-4 border-t border-border">
              <p className="text-xs font-semibold text-text uppercase tracking-widest mb-3 flex items-center gap-2">
                <Code className="w-4 h-4 text-accent" /> Suggested Fix
              </p>
              <div className="bg-[#1A1A2E] rounded-xl border border-[#2D3348] overflow-hidden">
                <div className="flex items-center px-3 py-2 bg-[#0D1117] border-b border-[#2D3348]">
                  <div className="flex gap-2">
                    <div className="w-3 h-3 rounded-full bg-red-500" />
                    <div className="w-3 h-3 rounded-full bg-yellow-500" />
                    <div className="w-3 h-3 rounded-full bg-green-500" />
                  </div>
                </div>
                <pre className="text-xs text-blue-300 p-4 whitespace-pre-wrap font-mono leading-relaxed overflow-x-auto">
                  {issue.suggested_fix_code}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function TerminalLog({ lines }: { lines: string[] }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight
  }, [lines])

  return (
    <div ref={ref} className="bg-[#1A1A2E] rounded-xl border border-[#2D3348] p-4 h-44 overflow-y-auto font-mono text-sm shadow-inner">
      {lines.map((line, i) => (
        <div key={i} className="text-[#5E6AD2] leading-6">
          <span className="text-text-dim select-none">{'>'} </span>{line}
        </div>
      ))}
      <div className="text-[#5E6AD2] leading-6 cursor-blink" />
    </div>
  )
}

export default function LandingPage() {
  const [url, setUrl] = useState('')
  const [scanning, setScanning] = useState(false)
  const [progress, setProgress] = useState(0)
  const [logs, setLogs] = useState<string[]>([])
  const [result, setResult] = useState<ScanEvent | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [expandedScreenshot, setExpandedScreenshot] = useState(false)
  const stopRef = useRef<(() => void) | null>(null)
  const authed = isAuthenticated()

  const handleScan = () => {
    if (!url.trim()) return
    let scanUrl = url.trim()
    if (!scanUrl.startsWith('http')) scanUrl = 'https://' + scanUrl

    setScanning(true)
    setProgress(0)
    setLogs([`Initializing scan for ${scanUrl}`])
    setResult(null)
    setError(null)

    const stop = startQuickScan(
      scanUrl,
      (event) => {
        if (event.type === 'status') {
          setProgress(event.progress || 0)
          setLogs(prev => [...prev, event.message || ''])
        } else if (event.type === 'complete') {
          setResult(event)
          setScanning(false)
          setProgress(100)
        } else if (event.type === 'error') {
          setError(event.message || 'Scan failed')
          setScanning(false)
        }
      },
      () => setScanning(false),
      (e) => { setError(e); setScanning(false) }
    )
    stopRef.current = stop
  }

  const issueCounts = result?.issues ? {
    critical: result.issues.filter(i => i.severity === 'critical').length,
    high: result.issues.filter(i => i.severity === 'high').length,
    medium: result.issues.filter(i => i.severity === 'medium').length,
    low: result.issues.filter(i => i.severity === 'low').length,
  } : null

  let secScore = 100
  let totalIssues = 0
  if (result?.issues) {
      const secIssues = result.issues.filter(i => i.category === 'security')
      const criticalSec = secIssues.filter(i => i.severity === 'critical').length
      const highSec = secIssues.filter(i => i.severity === 'high').length
      const medSec = secIssues.filter(i => i.severity === 'medium').length
      secScore = Math.max(0, 100 - (criticalSec * 25 + highSec * 15 + medSec * 5))
      totalIssues = result.issues.length
  }
  
  let totalIssuesGrade = 'A+'
  if (totalIssues >= 15) totalIssuesGrade = 'F'
  else if (totalIssues >= 10) totalIssuesGrade = 'D'
  else if (totalIssues >= 5) totalIssuesGrade = 'C'
  else if (totalIssues > 0) totalIssuesGrade = 'B'

  return (
    <div className="min-h-screen bg-bg text-text selection:bg-accent/20">
      {/* Nav */}
      <nav className="fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-6 md:px-10 py-5 bg-white/80 backdrop-blur-lg border-b border-border transition-all">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded shrink-0 bg-text text-white flex items-center justify-center shadow-sm">
            <span className="text-sm font-mono font-bold">✓</span>
          </div>
          <span className="font-display font-bold text-xl text-text tracking-tight">checkmate.ai</span>
        </div>
        <div className="flex items-center gap-6">
          {authed ? (
             <Link href="/dashboard" className="text-sm font-medium text-text hover:text-accent transition-colors flex items-center gap-2">
                Dashboard <ArrowRight className="w-4 h-4" />
             </Link>
          ) : (
            <>
              <Link href="/auth" className="text-sm text-text-dim hover:text-text transition-colors font-medium hidden md:block">Sign in</Link>
              <Link href="/auth?mode=register" className="text-sm font-semibold px-5 py-2.5 bg-text text-white rounded-xl hover:opacity-90 transition-all shadow-card hover:shadow-md">
                Get started free 
              </Link>
            </>
          )}
        </div>
      </nav>

      <main className="pt-40 pb-24 px-4 relative overflow-hidden">
        <div className="max-w-4xl mx-auto text-center relative z-10">
          <h1 className="font-display text-5xl md:text-7xl font-bold text-text leading-[1.05] tracking-tight mb-6">
            Your web app has bugs.<br />
            <span className="text-accent mt-2 block font-extrabold">Find and fix them first.</span>
          </h1>

          <p className="text-lg md:text-xl text-text-dim leading-relaxed max-w-2xl mx-auto mb-14 font-medium">
            Drop in a URL. Checkmate's elite QA agent explores your app like a real user — finding visual bugs, broken flows, and providing <strong className="text-text font-semibold">instant code fixes</strong> before your customers arrive.
          </p>

          <div className="relative max-w-2xl mx-auto transform transition-transform duration-300 hover:scale-[1.01]">
            <div className="flex gap-0 bg-white rounded-2xl overflow-hidden border border-border shadow-card focus-within:ring-2 focus-within:ring-accent/20 transition-all">
              <div className="flex items-center pl-6 text-text-dim">
                <span className="font-mono text-lg">{'>_'}</span>
              </div>
              <input
                type="text"
                value={url}
                onChange={e => setUrl(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && !scanning && handleScan()}
                placeholder="https://yourapp.com"
                className="flex-1 bg-transparent px-5 py-5 text-text placeholder-text-dim/60 outline-none font-mono text-base"
              />
              <button
                onClick={handleScan}
                disabled={scanning || !url.trim()}
                className="px-8 py-5 bg-accent text-white font-bold text-base hover:bg-accent-dim disabled:opacity-50 transition-colors flex items-center gap-2 font-display min-w-[170px] justify-center"
              >
                {scanning ? (
                  <span className="flex items-center gap-2">
                    <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Scanning...
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <Zap className="w-5 h-5" /> Run Free Scan
                  </span>
                )}
              </button>
            </div>
            <p className="text-sm text-text-dim mt-4 text-center font-mono">No login required for quick scan</p>
          </div>

          {scanning && (
            <div className="max-w-xl mx-auto mt-8 animate-fade-in">
              <div className="h-1.5 bg-muted rounded-full overflow-hidden border border-border">
                <div
                  className="h-full bg-accent rounded-full transition-all duration-500"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div className="mt-4"><TerminalLog lines={logs} /></div>
            </div>
          )}

          {error && (
            <div className="max-w-xl mx-auto mt-6 p-4 bg-red-50 border border-red-200 rounded-xl text-red-600 font-mono animate-fade-in shadow-card">
              ⚠ {error}
            </div>
          )}

          {result && (
            <div className="max-w-4xl mx-auto mt-14 text-left animate-slide-up space-y-8 bg-white/50 p-6 md:p-8 rounded-3xl border border-border shadow-sm">
              
              <div className="p-6 md:p-8 bg-[#0D1117] rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between shadow-lg border border-[#1E2336] gap-4">
                  <div className="flex items-start md:items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-green-500/10 flex items-center justify-center border border-green-500/20 shrink-0">
                      <CheckCircle2 className="w-6 h-6 text-green-400" />
                    </div>
                    <div>
                       <h2 className="font-display text-xl leading-tight font-bold text-white flex items-center gap-2">
                         <a href={result.url || url} target="_blank" rel="noreferrer" className="hover:underline">{result.page_title || url}</a>
                       </h2>
                       <p className="text-sm text-gray-400 mt-1.5 font-mono">{result.summary}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 bg-green-500/10 border border-green-500/20 px-4 py-2 rounded-full shrink-0">
                     <div className="w-2.5 h-2.5 rounded-full bg-green-500 animate-pulse" />
                     <span className="text-xs font-bold text-green-400 uppercase tracking-wider">Scan Complete</span>
                  </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-8 py-8 border-b border-border">
                <ScoreRing score={secScore} title="Security Score" />
                <ScoreRing score={result.score || 0} title="Bug-Free Score" />
                <ScoreRing score={totalIssues} title="Total Issues Found" grade={totalIssuesGrade} />
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 py-2">
                  <div className="px-5 py-2.5 rounded-full border border-red-200 bg-red-50 flex items-center gap-2.5 shadow-sm">
                     <span className="w-2.5 h-2.5 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]"></span>
                     <span className="text-sm font-bold text-red-700 uppercase tracking-widest">Critical ({issueCounts?.critical || 0})</span>
                  </div>
                  <div className="px-5 py-2.5 rounded-full border border-amber-200 bg-amber-50 flex items-center gap-2.5 shadow-sm">
                     <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.5)]"></span>
                     <span className="text-sm font-bold text-amber-700 uppercase tracking-widest">High ({issueCounts?.high || 0})</span>
                  </div>
                  <div className="px-5 py-2.5 rounded-full border border-indigo-200 bg-indigo-50 flex items-center gap-2.5 shadow-sm">
                     <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 shadow-[0_0_8px_rgba(99,102,241,0.5)]"></span>
                     <span className="text-sm font-bold text-indigo-700 uppercase tracking-widest">Medium ({issueCounts?.medium || 0})</span>
                  </div>
                  <div className="px-5 py-2.5 rounded-full border border-teal-200 bg-teal-50 flex items-center gap-2.5 shadow-sm">
                     <span className="w-2.5 h-2.5 rounded-full bg-teal-500 shadow-[0_0_8px_rgba(20,184,166,0.5)]"></span>
                     <span className="text-sm font-bold text-teal-700 uppercase tracking-widest">Low ({issueCounts?.low || 0})</span>
                  </div>
              </div>

              {result.screenshot_b64 && (
                <div className="mt-8">
                  <button
                    onClick={() => setExpandedScreenshot(!expandedScreenshot)}
                    className="flex items-center gap-2 text-sm text-text-dim hover:text-text font-semibold mb-3 transition-colors bg-white px-4 py-2 border border-border rounded-lg shadow-sm"
                  >
                    <Eye className="w-4 h-4" />
                    {expandedScreenshot ? 'Hide' : 'Show'} screenshot
                  </button>
                  {expandedScreenshot && (
                    <div className="rounded-xl overflow-hidden border border-border shadow-card bg-white p-2">
                      <img
                        src={`data:image/png;base64,${result.screenshot_b64}`}
                        alt="Page screenshot"
                        className="w-full rounded-lg border border-muted"
                      />
                    </div>
                  )}
                </div>
              )}

              {result.issues && result.issues.length > 0 ? (
                <div className="mt-10">
                  <h3 className="font-display font-bold text-xl text-text mb-6 flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-yellow" />
                    Detailed Findings
                  </h3>
                  <div className="space-y-3">
                    {result.issues.map((issue, i) => (
                      <IssueCard key={i} issue={issue} />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-center p-12 bg-green-50 border border-green-200 rounded-2xl mt-8">
                  <CheckCircle2 className="w-12 h-12 text-green-500 mx-auto mb-4" />
                  <p className="font-display font-bold text-xl text-green-800">No issues found!</p>
                  <p className="text-sm text-green-600 mt-2 font-medium">Your app looks incredibly clean. Great job securely building it.</p>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      <footer className="py-10 px-6 border-t border-border mt-10">
        <p className="text-sm text-text-dim font-medium text-center">
          checkmate.ai · built by Team Brute Force
        </p>
      </footer>
    </div>
  )
}
