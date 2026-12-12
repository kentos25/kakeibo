import { formatWhen, formatYen } from "../data/dates.ts"
import { FIXED_REPEAT_MESSAGE, repeatsFromFixedTag } from "../data/fixedCosts.ts"
import type { Category, Snapshot } from "../data/types.ts"
import { CATEGORIES, METHOD_LABEL } from "../data/types.ts"

type Props = {
  snapshot: Snapshot
  busy: boolean
  onConfirm: (id: string, category: Category) => void
  onDismiss: (id: string) => void
  onMemo: (id: string, memo: string) => void
}

export function DraftsScreen({ snapshot, busy, onConfirm, onDismiss, onMemo }: Props) {
  const drafts = snapshot.entries.filter((entry) => entry.status === "draft")

  if (drafts.length === 0) {
    return (
      <section className="panel">
        <p className="empty">下書きはありません。PayPayか楽天カードで支払うと、ここにたまります。</p>
      </section>
    )
  }

  return (
    <section className="panel">
      <ul className="drafts">
        {drafts.map((draft) => (
          <li key={draft.id}>
            <div className="draft-head">
              <p className="entry-title">{draft.merchant || "店名なし"}</p>
              <p className="money">{draft.direction === "refund" ? `返金 ${formatYen(draft.amount)}` : formatYen(draft.amount)}</p>
            </div>
            <p className="hint">
              {formatWhen(draft.occurredAt)} {METHOD_LABEL[draft.method]}
            </p>
            {draft.sameAmount ? <p className="hint">同じ金額の通知が、別の支払い方法でも届いています。</p> : null}
            {draft.method === "card" && !draft.merchant ? (
              <p className="hint">楽天カードの通知には、使った直後は店名が入りません。</p>
            ) : null}
            {draft.suggestedCategory && draft.merchant ? (
              <p className="hint">
                {draft.merchant}は、この前は{draft.suggestedCategory}でした。
              </p>
            ) : null}
            <label className="field">
              メモ
              <input
                key={`${draft.id}:${draft.memo}`}
                defaultValue={draft.memo}
                maxLength={80}
                disabled={busy}
                onBlur={(event) => {
                  if (event.target.value.trim() !== draft.memo) onMemo(draft.id, event.target.value)
                }}
              />
            </label>
            <div className="choices" role="group" aria-label="カテゴリを選んで確定">
              {CATEGORIES.map((category) => (
                <button
                  key={category}
                  type="button"
                  className={draft.suggestedCategory === category ? "choice suggested" : "choice"}
                  disabled={busy}
                  onClick={() => {
                    if (repeatsFromFixedTag(draft, category) && !window.confirm(FIXED_REPEAT_MESSAGE)) return
                    onConfirm(draft.id, category)
                  }}
                >
                  {category}
                </button>
              ))}
            </div>
            <button type="button" className="quiet" disabled={busy} onClick={() => onDismiss(draft.id)}>
              破棄
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
