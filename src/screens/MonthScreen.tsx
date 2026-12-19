import { useEffect, useRef, useState } from "react"
import { formatClock, formatDay, formatWhen, formatYen } from "../data/dates.ts"
import { FIXED_REPEAT_MESSAGE, isRepeatingSource, repeatsFromFixedTag } from "../data/fixedCosts.ts"
import type { EntryEdit } from "../data/repository.ts"
import { HISTORY_SORT_LABEL, HISTORY_SORTS, sortHistory, summarizeMonth, type HistorySort } from "../data/summary.ts"
import type { Category, Entry, Method, Snapshot } from "../data/types.ts"
import { CATEGORIES, isCategory, METHOD_LABEL, METHODS } from "../data/types.ts"
import { normalizeDigits } from "../parse/money.ts"

type Props = {
  snapshot: Snapshot
  month: string
  busy: boolean
  native: boolean
  accessEnabled: boolean
  onCategory: (id: string, category: Category | null) => void
  onAmount: (id: string, amount: number) => void
  onUpdate: (id: string, edit: EntryEdit) => Promise<void>
  onDelete: (id: string) => boolean
  onDismissHint: () => void
  onOpenSettings: () => void
  onEntry: () => void
}

export function MonthScreen({
  snapshot,
  month,
  busy,
  native,
  accessEnabled,
  onCategory,
  onAmount,
  onUpdate,
  onDelete,
  onDismissHint,
  onOpenSettings,
  onEntry,
}: Props) {
  const summary = summarizeMonth(snapshot.entries, month)
  const bars = [
    ...(summary.uncategorizedNet !== 0
      ? [{ key: "未分類", label: "未分類", net: summary.uncategorizedNet, open: true }]
      : []),
    ...summary.categories.map((item) => ({ key: item.category, label: item.category, net: item.net, open: false })),
  ].sort((a, b) => Number(a.open) - Number(b.open) || b.net - a.net)
  const widest = Math.max(...bars.map((item) => Math.abs(item.net)), 1)
  const showHint = !snapshot.notificationHintDismissed && !(native && accessEnabled)
  const [historySort, setHistorySort] = useState<HistorySort>("newest")
  const [editingId, setEditingId] = useState<string | null>(null)
  const history = sortHistory(summary.items, historySort)
  const editing = snapshot.entries.find((entry) => entry.id === editingId) ?? null

  return (
    <section className="panel">
      {showHint ? (
        <div className="banner">
          <p>
            PayPayと楽天カードの支払いは、そのまま今月の支出に入ります。分類が空のものは未分類と出します。Androidの設定で、家計簿に通知へのアクセスを一度許可してください。許可しなくても、手入力とCSVは使えます。
          </p>
          <div className="row">
            {native ? (
              <button type="button" className="primary" onClick={onOpenSettings}>
                設定を開く
              </button>
            ) : null}
            <button type="button" className="quiet" onClick={onDismissHint}>
              あとで
            </button>
          </div>
        </div>
      ) : null}

      <p className="total">
        <span>総支出</span>
        <strong>{formatYen(summary.net)}</strong>
      </p>
      {summary.refund > 0 ? <p className="hint">返金 {formatYen(summary.refund)} を引いています</p> : null}

      <ul className="bars">
        {bars.map((item) => (
          <li key={item.key}>
            <span>{item.label}</span>
            <span className={item.open ? "track open" : "track"} data-category={item.open ? undefined : item.key} aria-hidden="true">
              <span style={{ width: `${(Math.abs(item.net) / widest) * 100}%` }} />
            </span>
            <strong>{formatYen(item.net)}</strong>
          </li>
        ))}
      </ul>

      <div className="history-bar">
        <div className="history-title">
          <h2>記録</h2>
          <button type="button" className="history-add" aria-label="入力画面へ" onClick={onEntry}>
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 8v8M8 12h8" />
            </svg>
          </button>
        </div>
        {summary.items.length > 0 ? (
          <label>
            <span className="sr-only">並べ替え</span>
            <select value={historySort} onChange={(event) => setHistorySort(event.target.value as HistorySort)}>
              {HISTORY_SORTS.map((mode) => (
                <option key={mode} value={mode}>
                  {HISTORY_SORT_LABEL[mode]}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      {summary.items.length === 0 ? <p className="empty">この月の支出はまだありません</p> : null}
      <ul className="entries">
        {history.map((entry) => (
          <li key={entry.id} data-category={entry.category ?? ""}>
            {entry.sameAmount ? <p className="same-amount">同じ金額の通知が、別の支払い方法でも届いています。</p> : null}
            <div className="entry-row">
              <p className="hint entry-when">
                <span className="entry-date">{formatDay(entry.occurredAt)}</span>
                <span className="entry-clock">{formatClock(entry.occurredAt)}</span>
              </p>
              <div className="entry-main">
                <p className="entry-title">{entryTitle(entry)}</p>
                <span className="hint entry-method">
                  {METHOD_LABEL[entry.method]}
                  {entry.direction === "refund" ? " 返金" : ""}
                  {entry.source === "fixed" || isRepeatingSource(entry, snapshot.fixedCosts) ? " 毎月" : ""}
                </span>
              </div>
              <label className={entry.category ? "entry-category" : "entry-category needs-tag"} data-category={entry.category ?? ""}>
                <span className="sr-only">カテゴリ</span>
                <select
                  value={entry.category ?? ""}
                  disabled={busy}
                  onChange={(event) => {
                    const next = event.target.value === "" ? null : (event.target.value as Category)
                    if (next === entry.category) return
                    if (next && repeatsFromFixedTag(entry, next) && !window.confirm(FIXED_REPEAT_MESSAGE)) {
                      event.target.value = entry.category ?? ""
                      return
                    }
                    onCategory(entry.id, next)
                  }}
                >
                  <option value="">未分類</option>
                  {CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </label>
              <AmountField entry={entry} busy={busy} onAmount={onAmount} />
              <button type="button" className="entry-edit-open" aria-label="編集" disabled={busy} onClick={() => setEditingId(entry.id)}>
                <PencilIcon />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {editing ? (
        <EntryEditor
          entry={editing}
          repeating={editing.source === "fixed" || isRepeatingSource(editing, snapshot.fixedCosts)}
          busy={busy}
          onCancel={() => setEditingId(null)}
          onDelete={() => {
            if (onDelete(editing.id)) setEditingId(null)
          }}
          onSave={(edit) => onUpdate(editing.id, edit).then(() => setEditingId(null))}
        />
      ) : null}
    </section>
  )
}

function PencilIcon() {
  return (
    <svg className="edit-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
    </svg>
  )
}

function EntryEditor({
  entry,
  repeating,
  busy,
  onCancel,
  onDelete,
  onSave,
}: {
  entry: Entry
  repeating: boolean
  busy: boolean
  onCancel: () => void
  onDelete: () => void
  onSave: (edit: EntryEdit) => Promise<void>
}) {
  const [amount, setAmount] = useState(entry.amount)
  const [method, setMethod] = useState<Method>(entry.method)
  const [merchant, setMerchant] = useState(entry.merchant)
  const [category, setCategory] = useState<Category | null>(entry.category)

  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = previous
    }
  }, [])

  function changeAmount(value: string) {
    const digits = normalizeDigits(value).replace(/\D/g, "").replace(/^0+/, "").slice(0, 7)
    setAmount(digits ? Number(digits) : 0)
  }

  function save() {
    if (amount <= 0) return
    if (
      category === "固定費" &&
      entry.category !== "固定費" &&
      repeatsFromFixedTag(entry, "固定費") &&
      !window.confirm(FIXED_REPEAT_MESSAGE)
    ) {
      return
    }
    void onSave({ amount, method, merchant, category }).then(
      () => onCancel(),
      () => undefined,
    )
  }

  return (
    <div
      className="edit-dialog"
      role="dialog"
      aria-modal="true"
      aria-label="記録を編集"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !busy) onCancel()
      }}
    >
    <form
      className="entry-edit"
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <div className="edit-dialog-bar">
        <p className="hint">
          {formatWhen(entry.occurredAt)}
          {entry.direction === "refund" ? " 返金" : ""}
          {repeating ? " 毎月" : ""}
        </p>
        <button type="button" className="edit-dialog-close" aria-label="閉じる" disabled={busy} onClick={onCancel}>
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <circle cx="12" cy="12" r="9" />
            <path d="m8.5 8.5 7 7" />
            <path d="m15.5 8.5-7 7" />
          </svg>
        </button>
      </div>
      <label className="field">
        支払い
        <select
          value={method}
          disabled={busy}
          onChange={(event) => {
            const next = event.target.value
            if ((METHODS as readonly string[]).includes(next)) setMethod(next as Method)
          }}
        >
          {METHODS.map((item) => (
            <option key={item} value={item}>
              {METHOD_LABEL[item]}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        金額
        <input
          inputMode="numeric"
          disabled={busy}
          value={amount === 0 ? "" : String(amount)}
          onChange={(event) => changeAmount(event.target.value)}
        />
      </label>
      <label className="field">
        店名
        <input maxLength={40} disabled={busy} value={merchant} onChange={(event) => setMerchant(event.target.value)} />
      </label>
      <label className="field">
        分類
        <span className="cat-dot" data-category={category ?? ""}>
          <select
            value={category ?? ""}
            disabled={busy}
            onChange={(event) => {
              const next = event.target.value
              setCategory(next === "" ? null : isCategory(next) ? next : category)
            }}
          >
            <option value="">未分類</option>
            {CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </span>
      </label>
      <div className="entry-edit-actions">
        <button type="button" className="danger" aria-label="記録を削除" disabled={busy} onClick={onDelete}>
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 7h16" />
            <path d="M9 7V4h6v3" />
            <path d="M6 7l1 13h10l1-13" />
            <path d="M10 11v5" />
            <path d="M14 11v5" />
          </svg>
        </button>
        <button type="submit" className="primary" disabled={busy || amount <= 0}>
          保存
        </button>
      </div>
    </form>
    </div>
  )
}

function entryTitle(entry: Entry): string {
  if (entry.method === "card" && !entry.merchant) return "楽天カードの通知には、使った直後は店名が入りません。"
  return entry.merchant || "店名なし"
}

function formatEntryYen(entry: Entry): string {
  const yen = formatYen(entry.amount)
  return entry.direction === "refund" ? `-${yen}` : yen
}

function AmountField({ entry, busy, onAmount }: { entry: Entry; busy: boolean; onAmount: (id: string, amount: number) => void }) {
  const [editing, setEditing] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const closed = useRef(false)

  function finish(value: string) {
    if (closed.current) return
    closed.current = true
    const next = Number.parseInt(value.replace(/\D/g, ""), 10)
    if (Number.isInteger(next) && next !== entry.amount && next > 0 && next <= 9_999_999) onAmount(entry.id, next)
    setEditing(false)
  }

  useEffect(() => {
    if (!editing) return
    const close = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && inputRef.current?.contains(target)) return
      finish(inputRef.current?.value ?? "")
    }
    document.addEventListener("pointerdown", close)
    return () => document.removeEventListener("pointerdown", close)
  }, [editing, entry.amount, entry.id, onAmount])

  if (!editing) {
    return (
      <button
        type="button"
        className={entry.direction === "refund" ? "money money-edit refund" : "money money-edit"}
        disabled={busy}
        onClick={() => {
          closed.current = false
          setEditing(true)
        }}
      >
        {formatEntryYen(entry)}
      </button>
    )
  }
  return (
    <input
      ref={inputRef}
      className="money-input"
      aria-label="金額"
      inputMode="numeric"
      defaultValue={entry.amount}
      autoFocus
      disabled={busy}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur()
      }}
      onBlur={(event) => finish(event.target.value)}
    />
  )
}
