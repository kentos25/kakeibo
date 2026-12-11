import { entryInMonth } from "./dates.ts"
import type { Category, Entry } from "./types.ts"
import { CATEGORIES } from "./types.ts"

export type CategoryTotal = {
  category: Category
  net: number
}

export type MonthSummary = {
  expense: number
  refund: number
  net: number
  categories: CategoryTotal[]
  items: Entry[]
}

export function summarizeMonth(entries: Entry[], month: string): MonthSummary {
  const items = entries
    .filter((entry) => entry.status === "confirmed" && entryInMonth(entry.occurredAt, month))
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))

  let expense = 0
  let refund = 0
  const nets = new Map<Category, number>(CATEGORIES.map((category) => [category, 0]))

  for (const entry of items) {
    const category = entry.category ?? "その他"
    const current = nets.get(category) ?? 0
    if (entry.direction === "refund") {
      refund += entry.amount
      nets.set(category, current - entry.amount)
    } else {
      expense += entry.amount
      nets.set(category, current + entry.amount)
    }
  }

  return {
    expense,
    refund,
    net: expense - refund,
    categories: CATEGORIES.map((category) => ({ category, net: nets.get(category) ?? 0 })).filter(
      (item) => item.net !== 0,
    ),
    items,
  }
}
