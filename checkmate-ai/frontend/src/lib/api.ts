const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

function getToken(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem('checkmate_token')
}

function setToken(token: string) {
  localStorage.setItem('checkmate_token', token)
}

function clearToken() {
  localStorage.removeItem('checkmate_token')
  localStorage.removeItem('checkmate_user')
}

async function apiFetch(path: string, options: RequestInit = {}) {
  const token = getToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  }
  if (token) headers['Authorization'] = `Bearer ${token}`

  const res = await fetch(`${API_URL}${path}`, { ...options, headers })

  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Request failed' }))
    throw new Error(err.detail || 'Request failed')
  }
  return res.json()
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

export async function register(email: string, password: string, name: string) {
  const data = await apiFetch('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, name }),
  })
  setToken(data.access_token)
  localStorage.setItem('checkmate_user', JSON.stringify(data.user))
  return data
}

export async function login(email: string, password: string) {
  const data = await apiFetch('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
  setToken(data.access_token)
  localStorage.setItem('checkmate_user', JSON.stringify(data.user))
  return data
}

export function logout() {
  clearToken()
}

export function getCurrentUser() {
  if (typeof window === 'undefined') return null
  const u = localStorage.getItem('checkmate_user')
  return u ? JSON.parse(u) : null
}

export function isAuthenticated() {
  return !!getToken()
}

// ─── Projects ────────────────────────────────────────────────────────────────

export async function getProjects() {
  return apiFetch('/projects/')
}

export async function createProject(name: string, url: string, description?: string) {
  return apiFetch('/projects/', {
    method: 'POST',
    body: JSON.stringify({ name, url, description }),
  })
}

export async function deleteProject(id: number) {
  return apiFetch(`/projects/${id}`, { method: 'DELETE' })
}

// ─── Test Runs ────────────────────────────────────────────────────────────────

export async function getTestRun(id: number) {
  return apiFetch(`/test-runs/${id}`)
}

export async function getProjectRuns(projectId: number) {
  return apiFetch(`/test-runs/project/${projectId}`)
}

// ─── Scans (SSE streaming) ───────────────────────────────────────────────────

export function startQuickScan(
  url: string,
  onEvent: (event: ScanEvent) => void,
  onDone: () => void,
  onError: (e: string) => void
): () => void {
  const controller = new AbortController()

  fetch(`${API_URL}/scan/quick/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
    signal: controller.signal,
  }).then(async (res) => {
    if (!res.ok || !res.body) {
      onError('Failed to start scan')
      return
    }
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) { onDone(); break }
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''
      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const data = JSON.parse(line.slice(6))
            onEvent(data)
            if (data.type === 'complete' || data.type === 'error') {
              onDone()
            }
          } catch {}
        }
      }
    }
  }).catch((e) => {
    if (e.name !== 'AbortError') onError(e.message)
  })

  return () => controller.abort()
}

export function startDeepScan(
  url: string,
  projectId: number | null,
  customScenario: string | null,
  onEvent: (event: ScanEvent) => void,
  onDone: () => void,
  onError: (e: string) => void
): () => void {
  const controller = new AbortController()
  const token = getToken()

  fetch(`${API_URL}/scan/deep/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ url, project_id: projectId, custom_scenario: customScenario }),
    signal: controller.signal,
  }).then(async (res) => {
    if (!res.ok || !res.body) {
      onError('Failed to start deep scan')
      return
    }
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) { onDone(); break }
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''
      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const data = JSON.parse(line.slice(6))
            onEvent(data)
            if (data.type === 'complete' || data.type === 'error') onDone()
          } catch {}
        }
      }
    }
  }).catch((e) => {
    if (e.name !== 'AbortError') onError(e.message)
  })

  return () => controller.abort()
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ScanEvent {
  type: 'status' | 'complete' | 'error' | 'scenarios' | 'scenario_complete'
  message?: string
  progress?: number
  score?: number
  issues?: Issue[]
  summary?: string
  screenshot_b64?: string
  page_title?: string
  load_time?: number
  scenarios?: any[]
  scenario?: string
  issues_found?: number
  count?: number
}

export interface Issue {
  id?: number
  title: string
  description: string
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info'
  category: string
  reproduction_steps?: string
  suggested_fix_code?: string
  screenshot_b64?: string
  url?: string
  created_at?: string
}

export interface Project {
  id: number
  name: string
  url: string
  description?: string
  created_at: string
  webhook_secret?: string
  total_runs: number
  last_score?: number
}

export { API_URL }
