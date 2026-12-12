import { useCallback, useEffect, useState } from "react"
import { monthKey } from "./data/dates.ts"
import { exportCsv } from "./data/exportCsv.ts"
import { repository } from "./data/repository.ts"
import type { Snapshot } from "./data/types.ts"
import { saveCsv } from "./native/exportFile.ts"
import { drainNotifications, listenForCaptures, notificationAccessEnabled, onAndroid, openNotificationSettings } from "./native/notifications.ts"
import { DataScreen } from "./screens/DataScreen.tsx"
import { DraftsScreen } from "./screens/DraftsScreen.tsx"
import { EntryScreen } from "./screens/EntryScreen.tsx"
import { MonthScreen } from "./screens/MonthScreen.tsx"

const TABS = [
  { id: "month", label: "今月" },
  { id: "drafts", label: "下書き" },
  { id: "entry", label: "入力" },
  { id: "data", label: "データ" },
] as const

type TabId = (typeof TABS)[number]["id"]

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
    work().then(
      (next) => {
        setSnapshot(next)
        setBusy(false)
      },
      (reason: unknown) => {
        setError(errorMessage(reason))
        setBusy(false)
      },
    )
  }, [])

  const draftCount = snapshot?.entries.filter((entry) => entry.status === "draft").length ?? 0

  return (
    <div className="app">
      <header>
        <p className="eyebrow">このスマホの中だけ</p>
        <h1>家計簿</h1>
      </header>
      <main>
        {error ? <p className="error" role="alert">{error}</p> : null}
        {!snapshot ? <p className="loading">読み込み中です</p> : null}
        {snapshot && tab === "month" ? (
          <MonthScreen
            snapshot={snapshot}
            month={month}
            busy={busy}
            native={native}
            accessEnabled={accessEnabled}
            onMonth={setMonth}
            onCategory={(id, category) => commit(() => repository.setCategory(id, category))}
            onAmount={(id, amount) => commit(() => repository.setAmount(id, amount))}
            onDelete={(id) => {
              if (window.confirm("この記録を削除しますか？")) commit(() => repository.remove(id))
            }}
            onDismissHint={() => commit(() => repository.dismissNotificationHint())}
            onOpenSettings={() => {
              void openNotificationSettings()
            }}
          />
        ) : null}
        {snapshot && tab === "drafts" ? (
          <DraftsScreen
            snapshot={snapshot}
            busy={busy}
            onConfirm={(id, category) => commit(() => repository.confirmDraft(id, category))}
            onDismiss={(id) => {
              if (window.confirm("この下書きを破棄しますか？")) commit(() => repository.dismissDraft(id))
            }}
            onMemo={(id, memo) => commit(() => repository.setDraftMemo(id, memo))}
          />
        ) : null}
        {snapshot && tab === "entry" ? (
          <EntryScreen
            rules={snapshot.rules}
            busy={busy}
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
              void saveCsv(`kakeibo-${today}.csv`, exportCsv(snapshot.entries)).catch((reason: unknown) => {
                setError(errorMessage(reason))
              })
            }}
          />
        ) : null}
      </main>
      <nav>
        {TABS.map((item) => (
          <button key={item.id} type="button" aria-current={tab === item.id ? "page" : undefined} onClick={() => setTab(item.id)}>
            {item.label}
            {item.id === "drafts" && draftCount > 0 ? <span className="badge">{draftCount}</span> : null}
          </button>
        ))}
      </nav>
    </div>
  )
}
