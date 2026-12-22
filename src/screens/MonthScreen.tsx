import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { categoryColor, categoryName, fixedCategoryId, isFixedCategory, sortCategories } from "../data/categories.ts"
import { formatClock, formatDay, formatYen } from "../data/dates.ts"
import { FIXED_REPEAT_MESSAGE, isRepeatingSource, repeatsFromFixedTag } from "../data/fixedCosts.ts"
import type { EntryEdit } from "../data/repository.ts"
import { HISTORY_SORT_LABEL, HISTORY_SORTS, sortHistory, summarizeMonth, type HistorySort } from "../data/summary.ts"
import type { Category, CategoryTag, Entry, Method, Snapshot } from "../data/types.ts"
import { isCategory, METHOD_LABEL, METHODS } from "../data/types.ts"
import { normalizeDigits } from "../parse/money.ts"

const HISTORY_PAGE_SIZE = 8

type Props = {
  snapshot: Snapshot
  month: string
  busy: boolean
  native: boolean
  accessEnabled: boolean
  onCategory: (id: string, category: Category | null) => void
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
  onUpdate,
  onDelete,
  onDismissHint,
  onOpenSettings,
  onEntry,
}: Props) {
  const categories = sortCategories(snapshot.categories)
  const summary = summarizeMonth(snapshot.entries, month, categories)
  const bars = [
    ...(summary.uncategorizedNet !== 0
      ? [{ key: "未分類", label: "未分類", net: summary.uncategorizedNet, open: true, color: undefined as string | undefined }]
      : []),
    ...summary.categories.map((item) => ({
      key: item.category,
      label: categoryName(categories, item.category),
      net: item.net,
      open: false,
      color: categoryColor(categories, item.category),
    })),
  ].sort((a, b) => Number(a.open) - Number(b.open) || b.net - a.net)
  const widest = Math.max(...bars.map((item) => Math.abs(item.net)), 1)
  const showHint = !snapshot.notificationHintDismissed && !(native && accessEnabled)
  const [historySort, setHistorySort] = useState<HistorySort>("newest")
  const [historyPage, setHistoryPage] = useState(0)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [pickingId, setPickingId] = useState<string | null>(null)
  const history = sortHistory(summary.items, historySort, categories)
  const pageCount = Math.max(1, Math.ceil(history.length / HISTORY_PAGE_SIZE))
  const page = Math.min(historyPage, pageCount - 1)
  const pageItems = history.slice(page * HISTORY_PAGE_SIZE, (page + 1) * HISTORY_PAGE_SIZE)
  const openBefore = history.slice(0, page * HISTORY_PAGE_SIZE).some((entry) => entry.category === null)
  const openAfter = history.slice((page + 1) * HISTORY_PAGE_SIZE).some((entry) => entry.category === null)
  const editing = snapshot.entries.find((entry) => entry.id === editingId) ?? null
  const picking = snapshot.entries.find((entry) => entry.id === pickingId) ?? null

  useEffect(() => {
    setHistoryPage(0)
  }, [month, historySort])

  useEffect(() => {
    setHistoryPage((current) => Math.min(current, pageCount - 1))
  }, [pageCount])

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
        <strong><Yen amount={summary.net} /></strong>
      </p>
      {summary.refund > 0 ? <p className="hint">返金 {formatYen(summary.refund)} を引いています</p> : null}

      <ul className="bars">
        {bars.map((item) => (
          <li key={item.key}>
            <span className="bar-label">{item.label}</span>
            <BarTrack
              open={item.open}
              category={item.open ? undefined : item.key}
              color={item.color}
              fill={(Math.abs(item.net) / widest) * 100}
              amount={item.net}
            />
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
            <select
              value={historySort}
              onChange={(event) => {
                setHistorySort(event.target.value as HistorySort)
                setHistoryPage(0)
              }}
            >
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
      {summary.items.length > 0 ? (
        <ul className="entries">
          {pageItems.map((entry) => (
            <li
              key={entry.id}
              data-category={entry.category ?? ""}
              style={entry.category ? { ["--cat-color" as string]: categoryColor(categories, entry.category) } : undefined}
            >
              {entry.sameAmount ? <p className="same-amount">同じ金額の通知が、別の支払い方法でも届いています。</p> : null}
              <div className="entry-row">
                <p className="hint entry-when">
                  <span className="entry-date">{formatDay(entry.occurredAt)}</span>
                  <span className="entry-clock">{formatClock(entry.occurredAt)}</span>
                </p>
                <div className="entry-main">
                  <button
                    type="button"
                    className={entry.category ? "entry-title" : "entry-title needs-tag"}
                    disabled={busy}
                    aria-label={`分類 ${categoryName(categories, entry.category)}`}
                    onClick={() => setPickingId(entry.id)}
                  >
                    {categoryName(categories, entry.category)}
                  </button>
                  <p className="hint entry-sub">
                    <span>
                      {METHOD_LABEL[entry.method]}
                      {entry.direction === "refund" ? " 返金" : ""}
                      {entry.source === "fixed" || isRepeatingSource(entry, snapshot.fixedCosts) ? " 毎月" : ""}
                    </span>
                    {entry.merchant ? <span className="entry-merchant">{entry.merchant}</span> : null}
                  </p>
                </div>
                <p className={entry.direction === "refund" ? "money refund" : "money"}>
                  <Yen amount={entry.direction === "refund" ? -entry.amount : entry.amount} />
                </p>
                <button type="button" className="entry-edit-open" aria-label="編集" disabled={busy} onClick={() => setEditingId(entry.id)}>
                  <PencilIcon />
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {history.length > HISTORY_PAGE_SIZE ? (
        <div className="history-pager">
          <button
            type="button"
            className={openBefore ? "needs-tag" : undefined}
            disabled={page === 0}
            aria-label={openBefore ? "前へ 未分類あり" : "前へ"}
            onClick={() => setHistoryPage(page - 1)}
          >
            前へ
          </button>
          <p>
            {page + 1} / {pageCount}
          </p>
          <button
            type="button"
            className={openAfter ? "needs-tag" : undefined}
            disabled={page >= pageCount - 1}
            aria-label={openAfter ? "次へ 未分類あり" : "次へ"}
            onClick={() => setHistoryPage(page + 1)}
          >
            次へ
          </button>
        </div>
      ) : null}
      {picking ? (
        <CategoryPicker
          entry={picking}
          categories={categories}
          busy={busy}
          onCancel={() => setPickingId(null)}
          onPick={(category) => {
            if (category === picking.category) {
              setPickingId(null)
              return
            }
            if (category && repeatsFromFixedTag(picking, category, fixedCategoryId(categories)) && !window.confirm(FIXED_REPEAT_MESSAGE)) return
            onCategory(picking.id, category)
            setPickingId(null)
          }}
        />
      ) : null}
      {editing ? (
        <EntryEditor
          entry={editing}
          categories={categories}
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

function CategoryPicker({
  entry,
  categories,
  busy,
  onCancel,
  onPick,
}: {
  entry: Entry
  categories: CategoryTag[]
  busy: boolean
  onCancel: () => void
  onPick: (category: Category | null) => void
}) {
  useEffect(() => {
    const previous = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = previous
    }
  }, [])

  return (
    <div
      className="edit-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="category-picker-title"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !busy) onCancel()
      }}
    >
      <div className="category-picker">
        <div className="edit-dialog-bar">
          <div className="edit-dialog-heading">
            <h2 id="category-picker-title">分類</h2>
          </div>
          <button type="button" className="edit-dialog-close" aria-label="閉じる" disabled={busy} onClick={onCancel}>
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <circle cx="12" cy="12" r="9" />
              <path d="m8.5 8.5 7 7" />
              <path d="m15.5 8.5-7 7" />
            </svg>
          </button>
        </div>
        {entry.category ? null : <p className="category-picker-note">まだ分類されていません。分類を選んでください。</p>}
        <div className="category-picker-list">
          <button
            type="button"
            className={entry.category ? "category-pick" : "category-pick current"}
            disabled={busy}
            onClick={() => onPick(null)}
          >
            未分類
          </button>
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              className={entry.category === category.id ? "category-pick current" : "category-pick"}
              disabled={busy}
              onClick={() => onPick(category.id)}
            >
              {category.name}
            </button>
          ))}
        </div>
      </div>
    </div>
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
  categories,
  busy,
  onCancel,
  onDelete,
  onSave,
}: {
  entry: Entry
  categories: CategoryTag[]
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
      isFixedCategory(categories, category) &&
      !isFixedCategory(categories, entry.category) &&
      category &&
      repeatsFromFixedTag(entry, category, fixedCategoryId(categories)) &&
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
      aria-labelledby="entry-edit-title"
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
        <div className="edit-dialog-heading">
          <h2 id="entry-edit-title">編集</h2>
        </div>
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
        <span
          className="cat-dot"
          data-category={category ?? ""}
          style={category ? { ["--cat-color" as string]: categoryColor(categories, category) } : undefined}
        >
          <select
            value={category ?? ""}
            disabled={busy}
            onChange={(event) => {
              const next = event.target.value
              setCategory(next === "" ? null : isCategory(next, categories) ? next : category)
            }}
          >
            <option value="">未分類</option>
            {categories.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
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

function BarTrack({
  open,
  category,
  color,
  fill,
  amount,
}: {
  open: boolean
  category?: string
  color?: string
  fill: number
  amount: number
}) {
  const trackRef = useRef<HTMLSpanElement>(null)
  const amountRef = useRef<HTMLElement>(null)
  const [onFill, setOnFill] = useState(false)

  useLayoutEffect(() => {
    const track = trackRef.current
    const amountEl = amountRef.current
    if (!track || !amountEl) return

    const update = () => {
      const fillEl = track.querySelector(".bar-fill")
      if (!(fillEl instanceof HTMLElement)) return
      setOnFill(!open && amountEl.getBoundingClientRect().right + 4 <= fillEl.getBoundingClientRect().right)
    }

    update()
    const observer = new ResizeObserver(update)
    observer.observe(track)
    return () => observer.disconnect()
  }, [amount, fill, open])

  return (
    <span
      ref={trackRef}
      className={open ? "track open" : "track"}
      data-category={category}
      style={color ? { ["--cat-color" as string]: color } : undefined}
    >
      <span className="bar-fill" style={{ width: `${fill}%` }} aria-hidden="true" />
      <strong ref={amountRef} className={onFill ? "on-fill" : undefined}>
        <Yen amount={amount} />
      </strong>
    </span>
  )
}

function Yen({ amount }: { amount: number }) {
  return (
    <>
      {amount < 0 ? "-" : ""}
      {Math.abs(amount).toLocaleString("ja-JP")}
      <span className="yen">円</span>
    </>
  )
}
