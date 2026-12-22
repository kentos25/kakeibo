import { useCallback, useEffect, useState } from "react"
import { formatMonthLabel, isFutureMonth, monthKey, shiftMonth } from "./data/dates.ts"
import { exportCsv } from "./data/exportCsv.ts"
import { repository } from "./data/repository.ts"
import type { Snapshot } from "./data/types.ts"
import { saveCsv } from "./native/exportFile.ts"
import { drainNotifications, listenForCaptures, notificationAccessEnabled, onAndroid, openNotificationSettings } from "./native/notifications.ts"
import { DataScreen } from "./screens/DataScreen.tsx"
import { EntryScreen } from "./screens/EntryScreen.tsx"
import { MonthScreen } from "./screens/MonthScreen.tsx"

const TABS = [
  { id: "month", label: "今月" },
  { id: "entry", label: "入力" },
  { id: "data", label: "データ" },
] as const

type TabId = (typeof TABS)[number]["id"]

function TabGlyph({ id }: { id: TabId }) {
  const common = {
    className: "tab-icon",
    viewBox: "0 0 24 24",
    "aria-hidden": true as const,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  }
  if (id === "month") {
    return (
      <svg {...common}>
        <path fillRule="evenodd" d="M12 1.3 23 10.9h-3.4v11.4H4.4V10.9H1Zm-2.7 21v-6.3h5.5v6.3Z" />
      </svg>
    )
  }
  if (id === "entry") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="10" />
        <path className="tab-cut" d="M12 8v8M8 12h8" />
      </svg>
    )
  }
  return (
    <svg {...common} className="tab-icon tab-gear">
      <path className="tab-line" d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      <circle className="tab-line" cx="12" cy="12" r="3" />
      <path className="tab-fill" fillRule="evenodd" d="M10.02 5.18 10.28 2.56h3.44l.26 2.62 1.44.6 2.04-1.68 2.44 2.44-1.68 2.04.6 1.44 2.62.26v3.44l-2.62.26-.6 1.44 1.68 2.04-2.44 2.44-2.04-1.68-1.44.6-.26 2.62h-3.44l-.26-2.62-1.44-.6-2.04 1.68-2.44-2.44 1.68-2.04-.6-1.44-2.62-.26v-3.44l2.62-.26.6-1.44-1.68-2.04 2.44-2.44 2.04 1.68zM8.9 12a3.1 3.1 0 1 0 6.2 0 3.1 3.1 0 1 0-6.2 0z" />
    </svg>
  )
}

function errorMessage(reason: unknown): string {
  if (reason instanceof Error && reason.message) return reason.message
  return "保存に失敗しました。もう一度試してください。"
}

export default function App() {
  const [tab, setTab] = useState<TabId>("month")
  const [month, setMonth] = useState(() => monthKey(new Date()))
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [native] = useState(onAndroid)
  const [accessEnabled, setAccessEnabled] = useState(false)

  const refreshAccess = useCallback(() => {
    if (!native) return
    void notificationAccessEnabled().then(setAccessEnabled, () => setAccessEnabled(false))
  }, [native])

  const ingest = useCallback(async () => {
    const items = await drainNotifications()
    if (items.length === 0) return null
    return repository.ingestCaptures(items)
  }, [])

  useEffect(() => {
    let cancelled = false
    repository.load().then(
      async (loaded) => {
        let next = loaded
        try {
          next = (await ingest()) ?? loaded
        } catch (reason: unknown) {
          if (!cancelled) setError(errorMessage(reason))
        }
        if (!cancelled) setSnapshot(next)
      },
      (reason: unknown) => {
        if (!cancelled) setError(errorMessage(reason))
      },
    )
    refreshAccess()
    return () => {
      cancelled = true
    }
  }, [ingest, refreshAccess])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return
      refreshAccess()
      void ingest()
        .catch((reason: unknown) => {
          setError(errorMessage(reason))
          return null
        })
        .then(() => repository.syncFixed())
        .then((next) => setSnapshot(next))
        .catch((reason: unknown) => setError(errorMessage(reason)))
    }
    document.addEventListener("visibilitychange", onVisible)
    return () => document.removeEventListener("visibilitychange", onVisible)
  }, [ingest, refreshAccess])

  useEffect(() => {
    let cancelled = false
    let remove = () => {}
    void listenForCaptures(() => {
      void ingest().then((next) => {
        if (!cancelled && next) setSnapshot(next)
      }, (reason: unknown) => {
        if (!cancelled) setError(errorMessage(reason))
      })
    }).then((unsubscribe) => {
      if (cancelled) unsubscribe()
      else remove = unsubscribe
    })
    return () => {
      cancelled = true
      remove()
    }
  }, [ingest])

  const commit = useCallback((work: () => Promise<Snapshot>) => {
    setBusy(true)
    setError(null)
    return work().then(
      (next) => {
        setSnapshot(next)
        setBusy(false)
      },
      (reason: unknown) => {
        setError(errorMessage(reason))
        setBusy(false)
        throw reason
      },
    )
  }, [])

  const uncategorizedCount = snapshot?.entries.filter((entry) => entry.category === null).length ?? 0

  return (
    <div className="app">
      {tab === "data" ? null : (
        <header>
          <div className="month-bar">
            <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="前の月">
              ◀
            </button>
            <h1>{formatMonthLabel(month)}</h1>
            <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} disabled={isFutureMonth(shiftMonth(month, 1))} aria-label="次の月">
              ▶
            </button>
          </div>
        </header>
      )}
      <main className={tab === "data" ? "data-main" : undefined}>
        {error ? <p className="error" role="alert">{error}</p> : null}
        {!snapshot ? <p className="loading">読み込み中です</p> : null}
        {snapshot && tab === "month" ? (
          <MonthScreen
            snapshot={snapshot}
            month={month}
            busy={busy}
            native={native}
            accessEnabled={accessEnabled}
            onCategory={(id, category) => commit(() => repository.setCategory(id, category))}
            onUpdate={(id, edit) => commit(() => repository.updateEntry(id, edit))}
            onDelete={(id) => {
              if (!window.confirm("この記録を削除しますか？")) return false
              void commit(() => repository.remove(id))
              return true
            }}
            onDismissHint={() => commit(() => repository.dismissNotificationHint())}
            onOpenSettings={() => {
              void openNotificationSettings()
            }}
            onEntry={() => setTab("entry")}
          />
        ) : null}
        {snapshot && tab === "entry" ? (
          <EntryScreen
            rules={snapshot.rules}
            categories={snapshot.categories}
            busy={busy}
            onHome={() => setTab("month")}
            onSave={(input, saved) => {
              setBusy(true)
              setError(null)
              repository.addManual(input).then(
                (next) => {
                  setSnapshot(next)
                  setBusy(false)
                  saved()
                },
                (reason: unknown) => {
                  setError(errorMessage(reason))
                  setBusy(false)
                },
              )
            }}
          />
        ) : null}
        {snapshot && tab === "data" ? (
          <DataScreen
            busy={busy}
            native={native}
            accessEnabled={accessEnabled}
            categories={snapshot.categories}
            onOpenSettings={() => {
              void openNotificationSettings()
            }}
            onImport={(text, done) => {
              setBusy(true)
              setError(null)
              repository.importPayPayCsv(text).then(
                (outcome) => {
                  setSnapshot(outcome.snapshot)
                  setBusy(false)
                  done(outcome.result)
                },
                (reason: unknown) => {
                  setError(errorMessage(reason))
                  setBusy(false)
                },
              )
            }}
            onExport={() => {
              const today = monthKey(new Date())
              void saveCsv(`kakeibo-${today}.csv`, exportCsv(snapshot.entries, snapshot.categories)).catch((reason: unknown) => {
                setError(errorMessage(reason))
              })
            }}
            onAddCategory={(name) => commit(() => repository.addCategory(name))}
            onRenameCategory={(id, name) => commit(() => repository.renameCategory(id, name))}
            onRemoveCategory={(id) => commit(() => repository.removeCategory(id))}
          />
        ) : null}
      </main>
      <nav>
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-label={item.id === "month" && uncategorizedCount > 0 ? `今月 ${uncategorizedCount}` : item.label}
            aria-current={tab === item.id ? "page" : undefined}
            onClick={() => setTab(item.id)}
          >
            <TabGlyph id={item.id} />
            {item.id === "month" && uncategorizedCount > 0 ? <span className="badge">{uncategorizedCount}</span> : null}
          </button>
        ))}
      </nav>
    </div>
  )
}
