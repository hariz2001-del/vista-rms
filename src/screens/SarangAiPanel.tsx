import { Bot, Copy, KeyRound, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Panel, SectionHeading } from '../components/primitives.tsx'
import { dateTimeText } from '../data/roster-api.ts'
import { errorText, useLoad } from '../data/team-api.ts'
import { apiRequest } from '../lib/http.ts'

type AgentRole = 'OWNER' | 'BOOKKEEPER' | 'VIEWER'
type AgentKey = { id: string; label: string; createdAt: string; lastUsedAt: string | null; revokedAt: string | null; directRole: AgentRole | null }
type AgentUser = { id: string; telegramUserId: string; name: string; role: AgentRole; isActive: boolean }
type AgentSetup = { keys: AgentKey[]; users: AgentUser[]; openReceipts: number }

const ROLES: Array<{ value: AgentRole; label: string; hint: string }> = [
  { value: 'BOOKKEEPER', label: 'Bookkeeper', hint: 'Send and sort receipts, post them to the books, ask anything' },
  { value: 'VIEWER', label: 'Viewer', hint: 'Ask questions and get reports; cannot change anything' },
  { value: 'OWNER', label: 'Owner', hint: 'Everything a bookkeeper can' },
]

const agentApi = {
  load: () => apiRequest<AgentSetup>('GET', '/rms/agent'),
  createDirectKey: (role: AgentRole) => apiRequest<{ id: string; key: string }>('POST', '/rms/agent/direct-key', { label: 'ChatGPT', role }),
  retireTelegram: () => apiRequest('POST', '/rms/agent/telegram/retire'),
  revokeKey: (id: string) => apiRequest('POST', `/rms/agent/keys/${id}/revoke`),
  addUser: (body: { telegramUserId: string; name: string; role: AgentRole }) => apiRequest('POST', '/rms/agent/users', body),
  updateUser: (id: string, body: Partial<Pick<AgentUser, 'name' | 'role' | 'isActive'>>) => apiRequest('PATCH', `/rms/agent/users/${id}`, body),
}

export function SarangAiPanel() {
  const { data, error, reload } = useLoad(agentApi.load)
  const [fresh, setFresh] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [telegramUserId, setTelegramUserId] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState<AgentRole>('BOOKKEEPER')
  const [directRole, setDirectRole] = useState<AgentRole>('BOOKKEEPER')
  const [creatingKey, setCreatingKey] = useState(false)
  const directKey = data?.keys.find((key) => key.directRole && !key.revokedAt)
  const hasActiveTelegram = data?.keys.some((key) => !key.directRole && !key.revokedAt)

  async function run(action: () => Promise<unknown>) {
    setProblem(null)
    try {
      await action()
      reload()
      return true
    } catch (caught) {
      setProblem(errorText(caught))
      return false
    }
  }

  async function makeKey() {
    setProblem(null)
    setCreatingKey(true)
    try {
      const made = await agentApi.createDirectKey(directRole)
      setFresh(made.key)
      setCopied(false)
      reload()
    } catch (caught) {
      setProblem(errorText(caught))
    } finally {
      setCreatingKey(false)
    }
  }

  async function addUser(event: FormEvent) {
    event.preventDefault()
    if (await run(() => agentApi.addUser({ telegramUserId: telegramUserId.trim(), name: name.trim(), role }))) {
      setTelegramUserId('')
      setName('')
    }
  }

  return (
    <Panel>
      <SectionHeading
        title="Agent connections"
        hint="Connect ChatGPT directly to Vista with a key tied to one role."
      />
      {error && !data ? <p className="text-sm font-bold text-serious">{error}</p> : null}
      {problem ? (
        <p role="alert" className="mb-3 text-sm font-bold text-serious">
          {problem}
        </p>
      ) : null}

      {data ? (
        <div className="space-y-6">
          {data.openReceipts > 0 ? (
            <p className="flex items-center gap-2 bg-canvas p-3 text-sm font-bold">
              <Bot aria-hidden="true" className="size-4" /> {data.openReceipts} receipt{data.openReceipts === 1 ? '' : 's'} waiting to be sorted.
            </p>
          ) : null}

          <section className="space-y-2">
            <h3 className="text-sm font-black uppercase tracking-wider text-muted">Access keys</h3>
            {fresh ? (
              <div className="space-y-2 border-2 border-rail bg-surface p-3">
                <p className="text-sm font-bold">Copy this key to the Codex Cloud vault as VISTA_DIRECT_AGENT_KEY. Vista shows it once.</p>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="min-w-0 flex-1 break-all bg-canvas px-2 py-1 font-mono text-xs">{fresh}</code>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(fresh).then(() => setCopied(true))
                    }}
                    className="vista-button-secondary flex min-h-10 items-center gap-2"
                  >
                    <Copy aria-hidden="true" className="size-4" /> {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button type="button" onClick={() => setFresh(null)} className="min-h-10 px-2 text-sm font-bold text-muted underline">
                    Done
                  </button>
                </div>
              </div>
            ) : null}
            <ul className="divide-y divide-slate-100">
              {data.keys.map((key) => (
                <li key={key.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <KeyRound aria-hidden="true" className="size-4 text-muted" />
                  <span className="min-w-0 flex-1">
                    <span className="font-bold">{key.label}</span>
                    <span className="block text-xs text-muted">{key.directRole ? `Direct · ${ROLES.find((option) => option.value === key.directRole)?.label}` : 'Telegram'}</span>
                    <span className="block text-xs text-muted">
                      Made {dateTimeText(key.createdAt)}
                      {key.lastUsedAt ? ` · last used ${dateTimeText(key.lastUsedAt)}` : ' · not used yet'}
                    </span>
                  </span>
                  {key.revokedAt ? (
                    <span className="text-xs font-bold text-muted">Revoked</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm('Revoke this key and disconnect every client using it?')) void run(() => agentApi.revokeKey(key.id))
                      }}
                      className="min-h-9 border border-critical/40 px-3 text-xs font-bold text-critical"
                    >
                      Revoke
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {directKey ? null : (
              <div className="flex flex-wrap items-end gap-2">
                <label>
                  <span className="vista-field-label">ChatGPT role</span>
                  <select value={directRole} onChange={(event) => setDirectRole(event.target.value as AgentRole)} className="vista-control mt-1 block min-h-11 px-2">
                    {ROLES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </label>
                <button type="button" disabled={creatingKey} onClick={() => void makeKey()} className="vista-button-secondary flex min-h-11 items-center gap-2 disabled:opacity-50">
                  <Plus aria-hidden="true" className="size-4" /> {creatingKey ? 'Creating…' : 'Create ChatGPT key'}
                </button>
              </div>
            )}
            {hasActiveTelegram && directKey?.lastUsedAt ? (
              <button type="button" className="min-h-9 border border-critical/40 px-3 text-xs font-bold text-critical" onClick={() => {
                if (window.confirm('Disconnect Chopper and all Telegram clients from this business? Finish any pending receipt work before continuing.')) void run(() => agentApi.retireTelegram())
              }}>
                Disconnect Telegram
              </button>
            ) : null}
          </section>

          {hasActiveTelegram ? <details className="space-y-2">
            <summary className="cursor-pointer text-sm font-black uppercase tracking-wider text-muted">Telegram access</summary>
            {data.users.length === 0 ? (
              <p className="text-sm text-muted">Nobody yet. Add your own Telegram account first (message @userinfobot on Telegram for your number).</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.users.map((user) => (
                  <li key={user.id} className={`flex flex-wrap items-center gap-3 py-2 text-sm ${user.isActive ? '' : 'opacity-60'}`}>
                    <span className="min-w-0 flex-1">
                      <span className="font-bold">{user.name}</span>
                      <span className="block font-mono text-xs text-muted">Telegram {user.telegramUserId}</span>
                    </span>
                    <select
                      value={user.role}
                      aria-label={`${user.name}'s role`}
                      onChange={(event) => void run(() => agentApi.updateUser(user.id, { role: event.target.value as AgentRole }))}
                      className="vista-control min-h-9 px-2 text-sm"
                    >
                      {ROLES.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => void run(() => agentApi.updateUser(user.id, { isActive: !user.isActive }))}
                      className="min-h-9 border border-line px-3 text-xs font-bold"
                    >
                      {user.isActive ? 'Turn off' : 'Turn on'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={(event) => void addUser(event)} className="grid gap-2 border border-line bg-canvas p-3 sm:grid-cols-[10rem_minmax(0,1fr)_10rem_auto] sm:items-end">
              <label className="block">
                <span className="vista-field-label">Telegram user id</span>
                <input
                  value={telegramUserId}
                  onChange={(event) => setTelegramUserId(event.target.value.replace(/\D/g, ''))}
                  inputMode="numeric"
                  placeholder="304348232"
                  className="vista-control mt-1 w-full px-2 font-mono"
                />
              </label>
              <label className="block">
                <span className="vista-field-label">Name</span>
                <input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} placeholder="Kirko" className="vista-control mt-1 w-full px-2" />
              </label>
              <label className="block">
                <span className="vista-field-label">Role</span>
                <select value={role} onChange={(event) => setRole(event.target.value as AgentRole)} className="vista-control mt-1 w-full px-2" title={ROLES.find((r) => r.value === role)?.hint}>
                  {ROLES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" disabled={!telegramUserId || !name.trim()} className="vista-button-primary min-h-11 px-4 disabled:opacity-50">
                Add
              </button>
            </form>
            <p className="text-xs text-muted">{ROLES.map((option) => `${option.label}: ${option.hint}.`).join(' ')}</p>
          </details> : null}
        </div>
      ) : null}
    </Panel>
  )
}
