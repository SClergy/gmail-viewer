import React, { useEffect, useState } from 'react'

const BACKEND_URL = 'http://localhost:3001'

const formatDate = (rawDate) => {
  const parsed = new Date(rawDate)
  if (Number.isNaN(parsed.getTime())) return rawDate || ''
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  })
}

export default function App() {
  const [connected, setConnected] = useState(false)
  const [checkingStatus, setCheckingStatus] = useState(true)
  const [emails, setEmails] = useState([])
  const [loadingEmails, setLoadingEmails] = useState(false)
  const [error, setError] = useState('')

  const loadEmails = async () => {
    setLoadingEmails(true)
    setError('')
    try {
      const response = await fetch(`${BACKEND_URL}/api/emails`)
      const data = await response.json()
      if (!response.ok) {
        if (response.status === 401) setConnected(false)
        setError(data?.error || 'Could not load emails.')
        setLoadingEmails(false)
        return
      }
      setEmails(data.emails || [])
    } catch (err) {
      setError('Could not reach the backend. Is the server running on port 3001?')
    }
    setLoadingEmails(false)
  }

  useEffect(() => {
    // Surface anything the OAuth callback redirect attached to the URL,
    // then clean the URL up so a refresh doesn't re-trigger this logic.
    const params = new URLSearchParams(window.location.search)
    const oauthError = params.get('gmail_error')
    if (oauthError) {
      setError(`Google connection failed: ${oauthError}`)
    }
    if (params.has('connected') || params.has('gmail_error')) {
      window.history.replaceState({}, '', window.location.pathname)
    }

    const checkStatusThenLoad = async () => {
      try {
        const response = await fetch(`${BACKEND_URL}/api/status`)
        const data = await response.json()
        setConnected(Boolean(data.connected))
        if (data.connected) await loadEmails()
      } catch (err) {
        setError('Could not reach the backend. Is the server running on port 3001?')
      }
      setCheckingStatus(false)
    }

    void checkStatusThenLoad()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleConnect = () => {
    window.location.href = `${BACKEND_URL}/auth/google`
  }

  return (
    <main style={{ maxWidth: '720px', margin: '0 auto', padding: '2rem 1.25rem', fontFamily: 'system-ui, sans-serif', color: '#1a1a1a' }}>
      <header style={{ marginBottom: '1.75rem' }}>
        <h1 style={{ fontSize: '1.6rem', margin: 0 }}>📧 Gmail Viewer</h1>
        <p style={{ color: '#666', marginTop: '0.4rem' }}>Connect your Gmail account to see your most recent messages.</p>
      </header>

      {checkingStatus && <p style={{ color: '#666' }}>Checking connection…</p>}

      {!checkingStatus && !connected && (
        <button
          type="button"
          onClick={handleConnect}
          style={{ padding: '0.75rem 1.5rem', fontSize: '1rem', fontWeight: 600, background: '#1a73e8', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer' }}
        >
          Connect Gmail
        </button>
      )}

      {error && (
        <div style={{ marginTop: '1rem', padding: '0.85rem 1rem', background: '#fdecea', color: '#611a15', borderRadius: '8px' }}>
          {error}
        </div>
      )}

      {!checkingStatus && connected && (
        <div style={{ marginTop: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <span style={{ color: '#1e8e3e', fontWeight: 600 }}>✅ Connected to Gmail</span>
            <button
              type="button"
              onClick={loadEmails}
              disabled={loadingEmails}
              style={{ padding: '0.5rem 1rem', background: '#f1f3f4', border: 'none', borderRadius: '6px', cursor: loadingEmails ? 'default' : 'pointer' }}
            >
              {loadingEmails ? 'Refreshing…' : '↻ Refresh'}
            </button>
          </div>

          {loadingEmails && emails.length === 0 && <p style={{ color: '#666' }}>Loading your recent emails…</p>}

          {!loadingEmails && emails.length === 0 && !error && (
            <p style={{ color: '#666' }}>No messages found.</p>
          )}

          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '0.75rem' }}>
            {emails.map((email) => (
              <li key={email.id} style={{ border: '1px solid #e0e0e0', borderRadius: '10px', padding: '0.9rem 1.1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 700 }}>{email.from}</span>
                  <span style={{ color: '#888', fontSize: '0.85rem', whiteSpace: 'nowrap' }}>{formatDate(email.date)}</span>
                </div>
                <div style={{ fontWeight: 600, marginTop: '0.3rem' }}>{email.subject}</div>
                <div style={{ color: '#666', marginTop: '0.25rem', fontSize: '0.92rem' }}>{email.snippet}</div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </main>
  )
}
