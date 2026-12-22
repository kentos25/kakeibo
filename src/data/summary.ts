import { DEFAULT_CATEGORIES, sortCategories } from "./categories.ts"
import { entryInMonth } from "./dates.ts"
import type { Category, CategoryTag, Entry } from "./types.ts"

export type CategoryTotal = {
  category: Category
  net: number
}

export const HISTORY_SORTS = ["newest", "oldest", "amountDesc", "amountAsc", "category", "open"] as const

export type HistorySort = (typeof HISTORY_SORTS)[number]

export const HISTORY_SORT_LABEL: Record<HistorySort, string> = {
  newest: "新しい順",
  oldest: "古い順",
  amountDesc: "金額が高い順",
  amountAsc: "金額が低い順",
  category: "分類順",
  open: "未分類",
}

function signedAmount(entry: Entry): number {
  return entry.direction === "refund" ? -entry.amount : entry.amount
}

function byNewest(a: Entry, b: Entry): number {
  return Date.parse(b.occurredAt) - Date.parse(a.occurredAt)
}

function categoryRank(entry: Entry, categories: CategoryTag[]): number {
  if (!entry.category) return categories.length
  const index = categories.findIndex((category) => category.id === entry.category)
  return index === -1 ? categories.length : index
}

export function sortHistory(items: Entry[], mode: HistorySort, categories: CategoryTag[] = DEFAULT_CATEGORIES): Entry[] {
  const ordered = sortCategories(categories)
  return [...items].sort((a, b) => {
    if (mode === "oldest") return -byNewest(a, b)
    if (mode === "amountDesc") return signedAmount(b) - signedAmount(a) || byNewest(a, b)
    if (mode === "amountAsc") return signedAmount(a) - signedAmount(b) || byNewest(a, b)
    if (mode === "category") return categoryRank(a, ordered) - categoryRank(b, ordered) || byNewest(a, b)
    if (mode === "open") return Number(a.category !== null) - Number(b.category !== null) || byNewest(a, b)
    return byNewest(a, b)
  })
}

export type MonthSummary = {
  expense: number
  refund: number
  net: number
  uncategorized: number
  uncategorizedNet: number
  categories: CategoryTotal[]
  items: Entry[]
}

export function summarizeMonth(
  entries: Entry[],
  month: string,
  categories: CategoryTag[] = DEFAULT_CATEGORIES,
): MonthSummary {
  const ordered = sortCategories(categories)
  const items = entries
    .filter((entry) => entry.status === "confirmed" && entryInMonth(entry.occurredAt, month))
    .sort(byNewest)

  let expense = 0
  let refund = 0
  let uncategorized = 0
  let uncategorizedNet = 0
  const nets = new Map<Category, number>(ordered.map((category) => [category.id, 0]))

  for (const entry of items) {
    const signed = entry.direction === "refund" ? -entry.amount : entry.amount
    if (entry.direction === "refund") refund += entry.amount
    else expense += entry.amount
    if (!entry.category) {
      uncategorized += 1
      uncategorizedNet += signed
      continue
    }
    const current = nets.get(entry.category) ?? 0
    nets.set(entry.category, current + signed)
  }

  return {
    expense,
    refund,
    net: expense - refund,
    uncategorized,
    uncategorizedNet,
    categories: ordered.map((category) => ({ category: category.id, net: nets.get(category.id) ?? 0 })).filter(
      (item) => item.net !== 0,
    ),
    items,
  }
}
