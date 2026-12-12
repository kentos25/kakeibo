import { useState } from "react"
import { formatYen } from "../data/dates.ts"
import { FIXED_REPEAT_MESSAGE } from "../data/fixedCosts.ts"
import type { ManualInput } from "../data/repository.ts"
import { suggestCategory } from "../data/rules.ts"
import type { Category, MerchantRule, Method } from "../data/types.ts"
import { CATEGORIES, METHOD_LABEL, METHODS } from "../data/types.ts"
import { backspaceDigits, pushDigits } from "../parse/money.ts"

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "消す"] as const

type Props = {
  rules: MerchantRule[]
  busy: boolean
  onSave: (input: ManualInput, saved: () => void) => void
}

export function EntryScreen({ rules, busy, onSave }: Props) {
  const [amount, setAmount] = useState(0)
  const [method, setMethod] = useState<Method>("cash")
  const [category, setCategory] = useState<Category>("食費")
  const [merchant, setMerchant] = useState("")
  const [saved, setSaved] = useState(false)

  function chooseMethod(next: Method) {
    setMethod(next)
    const suggested = suggestCategory(rules, next, merchant)
    if (suggested) setCategory(suggested)
  }

  function changeMerchant(value: string) {
    setMerchant(value)
    const suggested = suggestCategory(rules, method, value)
    if (suggested) setCategory(suggested)
  }

  function save() {
    if (amount <= 0) return
    if (category === "固定費" && !window.confirm(FIXED_REPEAT_MESSAGE)) return
    onSave({ amount, method, category, merchant }, () => {
      setAmount(0)
      setMerchant("")
      setSaved(true)
    })
  }

  return (
    <section className="panel">
      <form
        className="entry-form"
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}
      >
        <div role="group" aria-label="支払い方法" className="methods">
          {METHODS.map((item) => (
            <button key={item} type="button" aria-pressed={method === item} onClick={() => chooseMethod(item)}>
              {METHOD_LABEL[item]}
            </button>
          ))}
        </div>
        <p className="amount" aria-live="polite">
          {formatYen(amount)}
        </p>
        <div className="keypad">
          {KEYS.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setSaved(false)
                if (key === "消す") setAmount((current) => backspaceDigits(current))
                else setAmount((current) => pushDigits(current, key))
              }}
            >
              {key}
            </button>
          ))}
        </div>
        <label className="field">
          店名（空でも記録できます）
          <input value={merchant} maxLength={40} onChange={(event) => changeMerchant(event.target.value)} />
        </label>
        <div role="group" aria-label="カテゴリ" className="choices">
          {CATEGORIES.map((item) => (
            <button
              key={item}
              type="button"
              className={category === item ? "choice selected" : "choice"}
              aria-pressed={category === item}
              onClick={() => setCategory(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <button type="submit" className="primary" disabled={busy || amount <= 0}>
          記録する
        </button>
        {saved ? <p className="hint" role="status">記録しました</p> : null}
      </form>
    </section>
  )
}
