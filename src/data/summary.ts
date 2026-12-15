import { entryInMonth } from "./dates.ts"
import type { Category, Entry } from "./types.ts"
import { CATEGORIES } from "./types.ts"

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

function categoryRank(entry: Entry): number {
  if (!entry.category) return CATEGORIES.length
  return CATEGORIES.indexOf(entry.category)
}

export function sortHistory(items: Entry[], mode: HistorySort): Entry[] {
  return [...items].sort((a, b) => {
    if (mode === "oldest") return -byNewest(a, b)
    if (mode === "amountDesc") return signedAmount(b) - signedAmount(a) || byNewest(a, b)
    if (mode === "amountAsc") return signedAmount(a) - signedAmount(b) || byNewest(a, b)
    if (mode === "category") return categoryRank(a) - categoryRank(b) || byNewest(a, b)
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

export function summarizeMonth(entries: Entry[], month: string): MonthSummary {
  const items = entries
    .filter((entry) => entry.status === "confirmed" && entryInMonth(entry.occurredAt, month))
    .sort(byNewest)

  let expense = 0
  let refund = 0
  let uncategorized = 0
  let uncategorizedNet = 0
  const nets = new Map<Category, number>(CATEGORIES.map((category) => [category, 0]))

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
    categories: CATEGORIES.map((category) => ({ category, net: nets.get(category) ?? 0 })).filter(
      (item) => item.net !== 0,
    ),
    items,
  }
}
