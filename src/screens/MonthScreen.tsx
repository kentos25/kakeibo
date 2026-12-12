import { formatMonthLabel, formatWhen, formatYen, isFutureMonth, shiftMonth } from "../data/dates.ts"
import { canEditMonthlyAmount, FIXED_REPEAT_MESSAGE, isRepeatingSource, repeatsFromFixedTag } from "../data/fixedCosts.ts"
import { summarizeMonth } from "../data/summary.ts"
import type { Category, Entry, Snapshot } from "../data/types.ts"
import { CATEGORIES, METHOD_LABEL } from "../data/types.ts"

type Props = {
  snapshot: Snapshot
  month: string
  busy: boolean
  native: boolean
  accessEnabled: boolean
  onMonth: (month: string) => void
  onCategory: (id: string, category: Category) => void
  onAmount: (id: string, amount: number) => void
  onDelete: (id: string) => void
  onDismissHint: () => void
  onOpenSettings: () => void
}

export function MonthScreen({
  snapshot,
  month,
  busy,
  native,
  accessEnabled,
  onMonth,
  onCategory,
  onAmount,
  onDelete,
  onDismissHint,
  onOpenSettings,
}: Props) {
  const summary = summarizeMonth(snapshot.entries, month)
  const widest = Math.max(...summary.categories.map((item) => Math.abs(item.net)), 1)
  const showHint = !snapshot.notificationHintDismissed && !(native && accessEnabled)

  return (
    <section className="panel">
      {showHint ? (
        <div className="banner">
          <p>
            PayPayと楽天カードの支払い通知を、下書きとして取り込めます。Androidの設定で、家計簿に通知へのアクセスを一度許可してください。許可しなくても、手入力とCSVは使えます。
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

      <div className="month-bar">
        <button type="button" onClick={() => onMonth(shiftMonth(month, -1))} aria-label="前の月">
          前へ
        </button>
        <h2>{formatMonthLabel(month)}</h2>
        <button type="button" onClick={() => onMonth(shiftMonth(month, 1))} disabled={isFutureMonth(shiftMonth(month, 1))} aria-label="次の月">
          次へ
        </button>
      </div>

      <p className="total">
        <span>支出</span>
        <strong>{formatYen(summary.net)}</strong>
      </p>
      {summary.refund > 0 ? <p className="hint">返金 {formatYen(summary.refund)} を引いています</p> : null}

      {summary.categories.length === 0 ? <p className="empty">この月の支出はまだありません</p> : null}
      <ul className="bars">
        {summary.categories.map((item) => (
          <li key={item.category}>
            <span>{item.category}</span>
            <span className="track" aria-hidden="true">
              <span style={{ width: `${(Math.abs(item.net) / widest) * 100}%` }} />
            </span>
            <strong>{formatYen(item.net)}</strong>
          </li>
        ))}
      </ul>

      <ul className="entries">
        {summary.items.map((entry) => (
          <li key={entry.id}>
            <div>
              <p className="entry-title">{entry.merchant || METHOD_LABEL[entry.method]}</p>
              <p className="hint">
                {formatWhen(entry.occurredAt)} {METHOD_LABEL[entry.method]}
                {entry.direction === "refund" ? " 返金" : ""}
                {entry.source === "fixed" || isRepeatingSource(entry, snapshot.fixedCosts) ? " 毎月" : ""}
              </p>
            </div>
            {canEditMonthlyAmount(entry, snapshot.fixedCosts) ? (
              <AmountField entry={entry} busy={busy} onAmount={onAmount} />
            ) : (
              <p className={entry.direction === "refund" ? "money refund" : "money"}>
                {entry.direction === "refund" ? `-${formatYen(entry.amount)}` : formatYen(entry.amount)}
              </p>
            )}
            <label>
              <span className="sr-only">カテゴリ</span>
              <select
                value={entry.category ?? "その他"}
                disabled={busy}
                onChange={(event) => {
                  const next = event.target.value as Category
                  const current = entry.category ?? "その他"
                  if (next === current) return
                  if (repeatsFromFixedTag(entry, next) && !window.confirm(FIXED_REPEAT_MESSAGE)) {
                    event.target.value = current
                    return
                  }
                  onCategory(entry.id, next)
                }}
              >
                {CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="quiet" disabled={busy} onClick={() => onDelete(entry.id)}>
              削除
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function AmountField({ entry, busy, onAmount }: { entry: Entry; busy: boolean; onAmount: (id: string, amount: number) => void }) {
  return (
    <label>
      <span className="sr-only">金額</span>
      <input
        className="money-input"
        inputMode="numeric"
        defaultValue={entry.amount}
        key={`${entry.id}:${entry.amount}`}
        disabled={busy}
        onBlur={(event) => {
          const next = Number.parseInt(event.target.value.replace(/\D/g, ""), 10)
          if (!Number.isInteger(next) || next === entry.amount || next <= 0 || next > 9_999_999) {
            event.target.value = String(entry.amount)
            return
          }
          onAmount(entry.id, next)
        }}
      />
    </label>
  )
}
