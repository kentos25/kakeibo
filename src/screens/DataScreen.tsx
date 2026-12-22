import { useState } from "react"
import { CATEGORY_LIMIT, CATEGORY_NAME_LIMIT, fallbackCategoryId, sortCategories } from "../data/categories.ts"
import type { CategoryTag, CsvImportResult } from "../data/types.ts"

type Props = {
  busy: boolean
  native: boolean
  accessEnabled: boolean
  categories: CategoryTag[]
  onOpenSettings: () => void
  onImport: (text: string, done: (result: CsvImportResult) => void) => void
  onExport: () => void
  onAddCategory: (name: string) => Promise<void>
  onRenameCategory: (id: string, name: string) => Promise<void>
  onRemoveCategory: (id: string) => Promise<void>
}

function PencilIcon() {
  return (
    <svg className="edit-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg className="edit-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 7h16" />
      <path d="M9 7V4h6v3" />
      <path d="M6 7l1 13h10l1-13" />
      <path d="M10 11v5" />
      <path d="M14 11v5" />
    </svg>
  )
}

export function DataScreen({
  busy,
  native,
  accessEnabled,
  categories,
  onOpenSettings,
  onImport,
  onExport,
  onAddCategory,
  onRenameCategory,
  onRemoveCategory,
}: Props) {
  const [message, setMessage] = useState("")
  const [draft, setDraft] = useState("")
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState("")
  const ordered = sortCategories(categories)
  const fallbackId = fallbackCategoryId(categories)
  const editable = ordered.filter((category) => category.role !== "fixed" && category.id !== fallbackId)
  const canAdd = ordered.length < CATEGORY_LIMIT

  return (
    <section className="panel data-panel">
      <div className="card">
        <h2>通知</h2>
        {native ? (
          <p>
            {accessEnabled
              ? "PayPayと楽天カードの支払いは、今月の支出に入ります。分類が空のものは未分類と出します。"
              : "通知へのアクセスはまだオフです。"}
          </p>
        ) : (
          <p>通知の自動取り込みは、Androidアプリで使えます。この画面では手入力とCSVが使えます。</p>
        )}
        {native && !accessEnabled ? (
          <button type="button" className="primary" onClick={onOpenSettings}>
            設定を開く
          </button>
        ) : null}
        <p className="hint">
          楽天カードは、店名が遅れたり通知が来ない支払いがあります。その分は手入力します。
        </p>
      </div>

      <div className="card">
        <h2>分類</h2>
        <p className="hint">追加、名前変更、削除ができます。</p>
        <ul className="category-edit-list">
          {editable.map((category) => (
            <li key={category.id}>
              <span className="category-swatch" style={{ background: category.color }} aria-hidden="true" />
              {editingId === category.id ? (
                <form
                  className="category-edit-form"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void onRenameCategory(category.id, editingName).then(
                      () => {
                        setEditingId(null)
                        setEditingName("")
                      },
                      () => undefined,
                    )
                  }}
                >
                  <input
                    value={editingName}
                    maxLength={CATEGORY_NAME_LIMIT}
                    disabled={busy}
                    aria-label={`${category.name}の新しい名前`}
                    onChange={(event) => setEditingName(event.target.value)}
                  />
                  <button type="submit" className="primary" disabled={busy}>
                    保存
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setEditingId(null)
                      setEditingName("")
                    }}
                  >
                    やめる
                  </button>
                </form>
              ) : (
                <>
                  <span className="category-edit-name">{category.name}</span>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={busy}
                    aria-label={`${category.name}の名前変更`}
                    onClick={() => {
                      setEditingId(category.id)
                      setEditingName(category.name)
                    }}
                  >
                    <PencilIcon />
                  </button>
                  {category.role === "fixed" ? null : (
                    <button
                      type="button"
                      className="quiet icon-btn"
                      disabled={busy}
                      aria-label={`${category.name}を削除`}
                      onClick={() => {
                        if (!window.confirm(`「${category.name}」を消しますか？使っている記録は未分類に戻ります。`)) return
                        void onRemoveCategory(category.id)
                      }}
                    >
                      <TrashIcon />
                    </button>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
        {canAdd ? (
          <form
            className="category-add"
            onSubmit={(event) => {
              event.preventDefault()
              void onAddCategory(draft).then(
                () => setDraft(""),
                () => undefined,
              )
            }}
          >
            <input
              value={draft}
              maxLength={CATEGORY_NAME_LIMIT}
              disabled={busy}
              placeholder="新しい分類"
              aria-label="新しい分類"
              onChange={(event) => setDraft(event.target.value)}
            />
            <button type="submit" className="primary" disabled={busy || !draft.trim()}>
              追加
            </button>
          </form>
        ) : (
          <p className="hint">分類は12個までです。</p>
        )}
      </div>

      <div className="card">
        <h2>CSV</h2>
        <p className="hint">PayPayの履歴を入れるか、記録を書き出します。</p>
        <div className="data-csv-actions">
          <label className="file">
            CSVを選ぶ
            <input
              type="file"
              accept=".csv,text/csv"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ""
                if (!file) return
                void file.text().then((text) => {
                  onImport(text, (result) => {
                    setMessage(`${result.added}件追加しました。対象外${result.ignored}件、重複${result.duplicates}件は入れていません。`)
                  })
                })
              }}
            />
          </label>
          <button type="button" className="export" disabled={busy} onClick={onExport}>
            CSVを書き出す
          </button>
        </div>
        {message ? <p role="status">{message}</p> : null}
      </div>
    </section>
  )
}
