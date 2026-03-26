'use client'

import { useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { login, register, isAuthenticated } from '@/lib/api'
import { ArrowLeft, Zap } from 'lucide-react'
import { Suspense } from 'react'

function AuthForm() {
  const router = useRouter()
  const params = useSearchParams()
  const [mode, setMode] = useState<'login' | 'register'>(
    params.get('mode') === 'register' ? 'register' : 'login'
  )
  const [form, setForm] = useState({ email: '', password: '', name: '' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (isAuthenticated()) router.push('/dashboard')
  }, [])

  const handleSubmit = async () => {
    setLoading(true)
    setError('')
    try {
      if (mode === 'login') {
        await login(form.email, form.password)
      } else {
        if (!form.name.trim()) { setError('Name is required'); setLoading(false); return }
        await register(form.email, form.password, form.name)
      }
      router.push('/dashboard')
    } catch (e: any) {
      setError(e.message || 'Something went wrong')
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#07080d] flex flex-col items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <Link href="/" className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-300 transition-colors mb-8">
          <ArrowLeft className="w-4 h-4" /> Back to home
        </Link>

        <div className="flex items-center gap-2 mb-8">
          <div className="w-8 h-8 rounded bg-[#00e5ff]/10 border border-[#00e5ff]/30 flex items-center justify-center">
            <span className="text-[#00e5ff] text-sm font-mono font-bold">✓</span>
          </div>
          <span className="font-display font-semibold text-white">checkmate.ai</span>
        </div>

        <h1 className="font-display text-2xl font-bold text-white mb-1">
          {mode === 'login' ? 'Welcome back' : 'Create an account'}
        </h1>
        <p className="text-sm text-gray-500 mb-8">
          {mode === 'login' ? "Don't have an account? " : "Already have an account? "}
          <button
            onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}
            className="text-[#00e5ff] hover:underline"
          >
            {mode === 'login' ? 'Sign up free' : 'Sign in'}
          </button>
        </p>

        <div className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="block text-xs text-gray-500 font-mono mb-1.5 uppercase tracking-wider">Name</label>
              <input
                type="text"
                value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })}
                placeholder="Your name"
                className="w-full bg-[#0d0f1a] border border-[#1a1d2e] rounded-lg px-4 py-3 text-sm text-white placeholder-gray-600 outline-none focus:border-[#00e5ff]/50 transition-colors"
              />
            </div>
          )}

          <div>
            <label className="block text-xs text-gray-500 font-mono mb-1.5 uppercase tracking-wider">Email</label>
            <input
              type="email"
              value={form.email}
              onChange={e => setForm({ ...form, email: e.target.value })}
              onKeyDown={e => e.key === 'Enter' && handleSubmit()}
              placeholder="you@example.com"
              className="w-full bg-[#0d0f1a] border border-[#1a1d2e] rounded-lg px-4 py-3 text-sm text-white placeholder-gray-600 outline-none focus:border-[#00e5ff]/50 transition-colors"
            />
          </div>

          <div>
            <label className="block text-xs text-gray-500 font-mono mb-1.5 uppercase tracking-wider">Password</label>
            <input
              type="password"
              value={form.password}
              onChange={e => setForm({ ...form, password: e.target.value })}
              onKeyDown={e => e.key === 'Enter' && handleSubmit()}
              placeholder="••••••••"
              className="w-full bg-[#0d0f1a] border border-[#1a1d2e] rounded-lg px-4 py-3 text-sm text-white placeholder-gray-600 outline-none focus:border-[#00e5ff]/50 transition-colors"
            />
          </div>

          {error && (
            <div className="p-3 bg-red-400/10 border border-red-400/30 rounded-lg text-red-400 text-sm font-mono">
              {error}
            </div>
          )}

          <button
            onClick={handleSubmit}
            disabled={loading || !form.email || !form.password}
            className="w-full flex items-center justify-center gap-2 py-3 bg-[#00e5ff] text-black font-semibold rounded-lg hover:bg-[#00b8cc] disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-display"
          >
            {loading ? (
              <span className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin" />
            ) : (
              <><Zap className="w-4 h-4" /> {mode === 'login' ? 'Sign in' : 'Create account'}</>
            )}
          </button>
        </div>

        <p className="text-xs text-gray-700 text-center mt-6">
          Free tier includes unlimited quick scans
        </p>
      </div>
    </div>
  )
}

export default function AuthPage() {
  return (
    <Suspense>
      <AuthForm />
    </Suspense>
  )
}
