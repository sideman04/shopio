import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, CheckCheck, ExternalLink, LoaderCircle, MessageSquare, RefreshCw, Search, Send, Store } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button, PageHeader } from '@/components/ui'
import { useAuthStore } from '@/context/authStore'
import { formatDate } from '@/lib/utils'
import { errorMessage } from '@/services/apiClient'
import { marketplaceService, type Conversation, type ConversationThread } from '@/services/marketplaceService'

type Scope = 'customer' | 'seller'
type Filter = 'all' | 'unread'

function threadPath(scope: Scope, id?: number) {
  const base = scope === 'seller' ? '/seller/messages' : '/account/messages'
  return id ? `${base}/${id}` : base
}

function statusLabel(status: Conversation['status'], t: (key: string) => string) {
  return t(`messaging.${status}`)
}

export function ConversationInbox({ scope }: { scope: Scope }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { conversationId } = useParams<{ conversationId?: string }>()
  const user = useAuthStore((state) => state.session?.user ?? null)
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [thread, setThread] = useState<ConversationThread | null>(null)
  const [listLoading, setListLoading] = useState(true)
  const [threadLoading, setThreadLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [statusSaving, setStatusSaving] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [draft, setDraft] = useState('')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [threadError, setThreadError] = useState('')
  const messageEnd = useRef<HTMLDivElement>(null)
  const selectedId = Number(conversationId) || 0
  const selected = conversations.find((conversation) => conversation.id === selectedId) ?? null

  const loadConversations = async () => {
    setLoadError('')
    setListLoading(true)
    try {
      setConversations(await marketplaceService.getConversations(scope))
    } catch (error) {
      setLoadError(errorMessage(error, t('messaging.loadError')))
    } finally {
      setListLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    setListLoading(true)
    setLoadError('')
    void marketplaceService.getConversations(scope)
      .then((items) => {
        if (active) setConversations(items)
      })
      .catch((error: unknown) => {
        if (active) setLoadError(errorMessage(error, t('messaging.loadError')))
      })
      .finally(() => {
        if (active) setListLoading(false)
      })
    return () => { active = false }
  }, [scope, t])

  useEffect(() => {
    if (!selectedId) {
      setThread(null)
      setThreadError('')
      return
    }
    let active = true
    setThread(null)
    setThreadError('')
    setDraft('')
    setThreadLoading(true)
    void marketplaceService.getConversation(selectedId)
      .then((result) => {
        if (!active) return
        setThread(result)
        setConversations((items) => items.map((item) => item.id === selectedId
          ? { ...item, unreadCount: 0 }
          : item))
      })
      .catch((error: unknown) => {
        if (active) setThreadError(errorMessage(error, t('messaging.threadError')))
      })
      .finally(() => {
        if (active) setThreadLoading(false)
      })
    return () => { active = false }
  }, [selectedId, t])

  useEffect(() => {
    messageEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [thread?.messages.length])

  const visibleConversations = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return conversations.filter((conversation) => {
      if (filter === 'unread' && conversation.unreadCount === 0) return false
      if (!query) return true
      const participant = scope === 'seller' ? conversation.customerName : conversation.storeName
      return `${participant} ${conversation.productName}`.toLocaleLowerCase().includes(query)
    })
  }, [conversations, filter, scope, search])

  const send = async () => {
    const message = draft.trim()
    if (!selectedId || !message || sending || thread?.conversation.status !== 'open') return
    setSending(true)
    try {
      const updated = await marketplaceService.sendMessage(selectedId, message)
      setThread(updated)
      setDraft('')
      setConversations((items) => items.map((item) => item.id === selectedId
        ? updated.conversation
        : item))
    } catch (error) {
      setThreadError(errorMessage(error, t('messaging.sendError')))
    } finally {
      setSending(false)
    }
  }

  const toggleStatus = async () => {
    if (!selected || statusSaving || scope !== 'seller') return
    setStatusSaving(true)
    try {
      const updated = await marketplaceService.setConversationStatus(
        selected.id,
        selected.status === 'open' ? 'closed' : 'open',
      )
      setThread(updated)
      setConversations((items) => items.map((item) => item.id === selected.id
        ? updated.conversation
        : item))
    } catch (error) {
      setThreadError(errorMessage(error, t('messaging.threadError')))
    } finally {
      setStatusSaving(false)
    }
  }

  const title = t('messaging.title')
  const description = t(scope === 'seller' ? 'messaging.sellerDescription' : 'messaging.customerDescription')
  const participant = selected
    ? scope === 'seller' ? selected.customerName : selected.storeName
    : thread
      ? scope === 'seller' ? thread.conversation.customerName : thread.conversation.storeName
      : ''

  return (
    <div className="space-y-5">
      <PageHeader title={title} description={description} />
      <div className="grid min-h-[min(68vh,680px)] overflow-hidden rounded-lg border border-line bg-white lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className={`${selectedId ? 'hidden lg:flex' : 'flex'} min-h-[520px] flex-col border-line lg:border-r`}>
          <div className="border-b border-line p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-ink">{t('messaging.conversations')}</h2>
              <button
                type="button"
                onClick={() => void loadConversations()}
                title={t('messaging.refresh')}
                aria-label={t('messaging.refresh')}
                className="rounded-md p-2 text-ink-500 hover:bg-surface-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
              >
                <RefreshCw className={`h-4 w-4 ${listLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden="true" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('messaging.search')}
                aria-label={t('messaging.search')}
                className="h-10 w-full rounded-md border border-line bg-white pl-9 pr-3 text-sm text-ink placeholder:text-ink-400 focus:border-ink-400 focus:outline-none focus:ring-2 focus:ring-ink/15"
              />
            </label>
            <div className="mt-3 flex gap-1" role="group" aria-label={t('messaging.conversations')}>
              {(['all', 'unread'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFilter(value)}
                  aria-pressed={filter === value}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${filter === value ? 'bg-ink text-white' : 'text-ink-500 hover:bg-surface-100 hover:text-ink'}`}
                >
                  {t(`messaging.${value}`)}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {listLoading ? (
              <div className="flex items-center justify-center gap-2 p-8 text-sm text-ink-500">
                <LoaderCircle className="h-4 w-4 animate-spin" />{t('messaging.loading')}
              </div>
            ) : loadError ? (
              <div className="space-y-3 p-5 text-sm text-danger-700" role="alert">
                <p>{loadError}</p>
                <Button size="sm" variant="outline" onClick={() => void loadConversations()}>{t('messaging.retry')}</Button>
              </div>
            ) : conversations.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <MessageSquare className="mx-auto h-7 w-7 text-ink-300" />
                <h3 className="mt-3 text-sm font-semibold text-ink">{t('messaging.emptyTitle')}</h3>
                <p className="mt-1 text-sm leading-5 text-ink-500">
                  {t(scope === 'seller' ? 'messaging.emptySeller' : 'messaging.emptyCustomer')}
                </p>
                {scope === 'customer' && (
                  <Link to="/shop" className="mt-4 inline-block text-sm font-semibold text-ink underline underline-offset-4">
                    {t('messaging.shopNow')}
                  </Link>
                )}
              </div>
            ) : visibleConversations.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-ink-500">{t('messaging.noResults')}</p>
            ) : visibleConversations.map((conversation) => {
              const name = scope === 'seller' ? conversation.customerName : conversation.storeName
              const lastActivity = conversation.lastMessageAt || conversation.createdAt
              const active = selectedId === conversation.id
              return (
                <button
                  key={conversation.id}
                  type="button"
                  onClick={() => navigate(threadPath(scope, conversation.id))}
                  aria-current={active ? 'true' : undefined}
                  className={`flex w-full gap-3 border-b border-line px-4 py-4 text-left transition-colors hover:bg-surface-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink ${active ? 'bg-surface-100' : ''}`}
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink-100 text-ink-700">
                    {scope === 'seller' ? <span className="text-sm font-semibold">{name.charAt(0).toUpperCase() || '?'}</span> : <Store className="h-4 w-4" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-ink">{name || t('messaging.unknownParticipant')}</span>
                      <span className="shrink-0 text-[11px] text-ink-400">{lastActivity ? formatDate(lastActivity, 'short') : ''}</span>
                    </span>
                    <span className="mt-1 block truncate text-xs text-ink-500">{conversation.lastMessage || conversation.productName}</span>
                    {conversation.lastMessage && <span className="mt-1 block truncate text-[11px] text-ink-400">{conversation.productName}</span>}
                    <span className="mt-2 flex items-center justify-between gap-2">
                      <span className={`text-[11px] ${conversation.status === 'open' ? 'text-success-700' : 'text-ink-400'}`}>
                        {statusLabel(conversation.status, t)}
                      </span>
                      {conversation.unreadCount > 0 && (
                        <span className="grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1 text-[10px] font-semibold text-white">
                          {conversation.unreadCount}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </aside>

        <section className={`${selectedId ? 'flex' : 'hidden lg:flex'} min-h-[520px] min-w-0 flex-col`} aria-label={t('messaging.title')}>
          {!selectedId ? (
            <div className="hidden flex-1 flex-col items-center justify-center px-6 text-center lg:flex">
              <MessageSquare className="h-8 w-8 text-ink-300" />
              <h2 className="mt-4 text-base font-semibold text-ink">{t('messaging.selectTitle')}</h2>
              <p className="mt-1 max-w-sm text-sm text-ink-500">{t('messaging.selectDescription')}</p>
            </div>
          ) : threadLoading ? (
            <div className="flex flex-1 items-center justify-center gap-2 text-sm text-ink-500">
              <LoaderCircle className="h-4 w-4 animate-spin" />{t('messaging.loading')}
            </div>
          ) : threadError ? (
            <div className="m-auto max-w-md space-y-3 px-6 text-center" role="alert">
              <p className="text-sm text-danger-700">{threadError}</p>
              <Button variant="outline" onClick={() => void loadConversations()}>{t('messaging.retry')}</Button>
            </div>
          ) : thread ? (
            <>
              <header className="flex items-start gap-3 border-b border-line px-4 py-3 sm:px-6">
                <button
                  type="button"
                  onClick={() => navigate(threadPath(scope))}
                  title={t('messaging.back')}
                  aria-label={t('messaging.back')}
                  className="mt-1 rounded-md p-1.5 text-ink-500 hover:bg-surface-100 lg:hidden"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-sm font-semibold text-ink">{participant || t('messaging.unknownParticipant')}</h2>
                  <p className="mt-0.5 truncate text-xs text-ink-500">
                    {t('messaging.product')}: {thread.conversation.productName}
                    {thread.conversation.productSlug && (
                      <Link
                        to={`/product/${thread.conversation.productSlug}`}
                        className="ml-2 inline-flex items-center gap-1 font-medium text-ink underline underline-offset-2"
                      >
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    )}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className={`hidden rounded-full px-2.5 py-1 text-xs font-medium sm:inline-flex ${thread.conversation.status === 'open' ? 'bg-success-50 text-success-700' : 'bg-surface-100 text-ink-500'}`}>
                    {statusLabel(thread.conversation.status, t)}
                  </span>
                  {scope === 'seller' && thread.conversation.status !== 'blocked' && (
                    <Button size="sm" variant="outline" loading={statusSaving} onClick={() => void toggleStatus()}>
                      {thread.conversation.status === 'open' ? t('messaging.close') : t('messaging.reopen')}
                    </Button>
                  )}
                </div>
              </header>

              <div className="flex-1 space-y-4 overflow-y-auto bg-surface-50/60 px-4 py-5 sm:px-6">
                {thread.messages.length === 0 ? (
                  <p className="py-10 text-center text-sm text-ink-500">{t('messaging.selectDescription')}</p>
                ) : thread.messages.map((message) => {
                  const own = message.senderId === user?.id
                  return (
                    <div key={message.id} className={`flex ${own ? 'justify-end' : 'justify-start'}`}>
                      <article className={`max-w-[min(86%,560px)] rounded-lg px-4 py-3 ${own ? 'bg-ink text-white' : 'border border-line bg-white text-ink'}`}>
                        <div className={`mb-1 flex items-center gap-2 text-[11px] ${own ? 'text-white/70' : 'text-ink-400'}`}>
                          <span className="font-medium">{own ? t('messaging.you') : message.senderName || participant}</span>
                          {message.createdAt && <time dateTime={message.createdAt}>{formatDate(message.createdAt, 'short')}</time>}
                        </div>
                        <p className="whitespace-pre-wrap break-words text-sm leading-6">{message.body}</p>
                      </article>
                    </div>
                  )
                })}
                <div ref={messageEnd} />
              </div>

              <footer className="border-t border-line bg-white p-3 sm:p-4">
                {thread.conversation.status !== 'open' ? (
                  <div className="flex items-center gap-2 rounded-md bg-surface-100 px-3 py-3 text-sm text-ink-500">
                    <CheckCheck className="h-4 w-4 shrink-0" />{t('messaging.closedNotice')}
                  </div>
                ) : (
                  <form
                    className="flex items-end gap-2"
                    onSubmit={(event) => { event.preventDefault(); void send() }}
                  >
                    <label className="sr-only" htmlFor="conversation-reply">{t('messaging.writeMessage')}</label>
                    <textarea
                      id="conversation-reply"
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && !event.shiftKey) {
                          event.preventDefault()
                          void send()
                        }
                      }}
                      maxLength={5000}
                      rows={2}
                      placeholder={t('messaging.writeMessage')}
                      className="max-h-32 min-h-11 flex-1 resize-y rounded-md border border-line px-3 py-2.5 text-sm text-ink placeholder:text-ink-400 focus:border-ink-400 focus:outline-none focus:ring-2 focus:ring-ink/15"
                    />
                    <Button type="submit" size="icon" aria-label={t('messaging.send')} title={t('messaging.send')} loading={sending} disabled={!draft.trim()}>
                      <Send className="h-4 w-4" />
                    </Button>
                  </form>
                )}
                {threadError && <p className="mt-2 text-xs text-danger-700" role="alert">{threadError}</p>}
              </footer>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
              <MessageSquare className="h-8 w-8 text-ink-300" />
              <h2 className="mt-4 text-base font-semibold text-ink">{t('messaging.selectTitle')}</h2>
              <p className="mt-1 text-sm text-ink-500">{t('messaging.selectDescription')}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}