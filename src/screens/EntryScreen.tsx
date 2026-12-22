import { useEffect, useState } from "react"
import { categoryColor, isFixedCategory, sortCategories } from "../data/categories.ts"
import { FIXED_REPEAT_MESSAGE } from "../data/fixedCosts.ts"
import type { ManualInput } from "../data/repository.ts"
import { suggestCategory } from "../data/rules.ts"
import type { Category, CategoryTag, MerchantRule, Method } from "../data/types.ts"
import { isCategory, METHOD_LABEL, METHODS } from "../data/types.ts"
import { normalizeDigits } from "../parse/money.ts"

const MAX_AMOUNT_DIGITS = 7

type Props = {
  rules: MerchantRule[]
  categories: CategoryTag[]
  busy: boolean
  onHome: () => void
  onSave: (input: ManualInput, saved: () => void) => void
}

export function EntryScreen({ rules, categories, busy, onHome, onSave }: Props) {
  const ordered = sortCategories(categories)
  const fallback = ordered[0]?.id ?? ""
  const [amount, setAmount] = useState(0)
  const [method, setMethod] = useState<Method>("cash")
  const [category, setCategory] = useState<Category>(fallback)
  const [merchant, setMerchant] = useState("")
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (!isCategory(category, categories) && fallback) setCategory(fallback)
  }, [categories, category, fallback])

  function chooseMethod(next: Method) {
    setMethod(next)
    const suggested = suggestCategory(rules, next, merchant)
    if (suggested && isCategory(suggested, ordered)) setCategory(suggested)
  }

  function changeMerchant(value: string) {
    setMerchant(value)
    const suggested = suggestCategory(rules, method, value)
    if (suggested && isCategory(suggested, ordered)) setCategory(suggested)
  }

  function changeAmount(value: string) {
    setSaved(false)
    const digits = normalizeDigits(value).replace(/\D/g, "").replace(/^0+/, "").slice(0, MAX_AMOUNT_DIGITS)
    setAmount(digits ? Number(digits) : 0)
  }

  function save() {
    if (amount <= 0 || !isCategory(category, ordered)) return
    if (isFixedCategory(ordered, category) && !window.confirm(FIXED_REPEAT_MESSAGE)) return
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
        <label className="field">
          支払い
          <select
            value={method}
            onChange={(event) => {
              const next = event.target.value
              if ((METHODS as readonly string[]).includes(next)) chooseMethod(next as Method)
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
            value={amount === 0 ? "" : String(amount)}
            onChange={(event) => changeAmount(event.target.value)}
          />
        </label>
        <label className="field">
          店名
          <input value={merchant} maxLength={40} onChange={(event) => changeMerchant(event.target.value)} />
        </label>
        <label className="field">
          分類
          <span
            className="cat-dot"
            data-category={category}
            style={category ? { ["--cat-color" as string]: categoryColor(ordered, category) } : undefined}
          >
            <select
              value={category}
              onChange={(event) => {
                const next = event.target.value
                if (isCategory(next, ordered)) setCategory(next)
              }}
            >
              {ordered.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </span>
        </label>
        <button type="submit" className="primary" disabled={busy || amount <= 0 || !category}>
          記録する
        </button>
        {saved ? (
          <div className="saved-note">
            <p className="hint" role="status">記録しました</p>
            <button type="button" className="home-check" onClick={onHome}>
              ←ホーム画面を確認
            </button>
          </div>
        ) : null}
      </form>
    </section>
  )
}
