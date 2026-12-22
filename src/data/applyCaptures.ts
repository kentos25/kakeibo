import { parsePayPayNotification } from "../parse/paypayNotification.ts"
import { PAYPAY_PACKAGE, RAKUTEN_PACKAGE } from "../parse/packages.ts"
import { parseRakutenNotification } from "../parse/rakutenNotification.ts"
import { DEFAULT_CATEGORIES, fixedCategoryId } from "./categories.ts"
import { suggestCategory } from "./rules.ts"
import type { CapturedNotification, Category, CategoryTag, Entry, MerchantRule } from "./types.ts"

const SAME_AMOUNT_WINDOW_MS = 5 * 60 * 1000
const DUPLICATE_WINDOW_MS = 2 * 60 * 1000
const DETAIL_WINDOW_MS = 14 * 24 * 60 * 60 * 1000

function fallbackId(prefix: string, amount: number, merchant: string, postedAt: number): string {
  return `${prefix}:${amount}:${merchant}:${Math.floor(postedAt / 60_000)}`
}

function hasExternalId(entries: Entry[], externalId: string): boolean {
  return entries.some((entry) => entry.externalId === externalId)
}

function flagSameAmount(entries: Entry[], added: Entry): void {
  if (added.direction !== "expense") return
  const addedTime = Date.parse(added.occurredAt)
  for (const other of entries) {
    if (other.id === added.id || other.direction !== "expense") continue
    if (other.amount !== added.amount || other.method === added.method) continue
    if (Math.abs(Date.parse(other.occurredAt) - addedTime) > SAME_AMOUNT_WINDOW_MS) continue
    added.sameAmount = true
    other.sameAmount = true
  }
}

function recentCardEntry(entries: Entry[], amount: number, occurredAt: string): boolean {
  const time = Date.parse(occurredAt)
  return entries.some(
    (entry) =>
      entry.method === "card" &&
      entry.source === "notification" &&
      entry.amount === amount &&
      Math.abs(Date.parse(entry.occurredAt) - time) <= DUPLICATE_WINDOW_MS,
  )
}

function categoryForCapture(
  rules: MerchantRule[],
  method: Entry["method"],
  merchant: string,
  categories: CategoryTag[],
): Category | null {
  const suggested = suggestCategory(rules, method, merchant)
  if (!suggested || suggested === fixedCategoryId(categories)) return null
  return suggested
}

function entryFromCapture(input: {
  amount: number
  direction: Entry["direction"]
  method: Entry["method"]
  merchant: string
  occurredAt: string
  externalId: string
  rules: MerchantRule[]
  categories: CategoryTag[]
}): Entry {
  const suggested = suggestCategory(input.rules, input.method, input.merchant)
  return {
    id: crypto.randomUUID(),
    amount: input.amount,
    direction: input.direction,
    method: input.method,
    category: categoryForCapture(input.rules, input.method, input.merchant, input.categories),
    suggestedCategory: suggested,
    merchant: input.merchant,
    memo: "",
    occurredAt: input.occurredAt,
    status: "confirmed",
    source: "notification",
    externalId: input.externalId,
    sameAmount: false,
    fixedCustomized: false,
  }
}

function attachRakutenDetail(
  entries: Entry[],
  amount: number,
  merchant: string,
  occurredAt: string,
  rules: MerchantRule[],
  categories: CategoryTag[],
): boolean {
  const time = Date.parse(occurredAt)
  const target = entries
    .filter(
      (entry) =>
        entry.method === "card" &&
        entry.source === "notification" &&
        entry.amount === amount &&
        !entry.merchant &&
        time - Date.parse(entry.occurredAt) >= 0 &&
        time - Date.parse(entry.occurredAt) <= DETAIL_WINDOW_MS,
    )
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))[0]
  if (!target) return false
  target.merchant = merchant
  target.suggestedCategory = suggestCategory(rules, "card", merchant)
  if (!target.category) target.category = categoryForCapture(rules, "card", merchant, categories)
  return true
}

export function applyCaptures(
  entries: Entry[],
  rules: MerchantRule[],
  captures: CapturedNotification[],
  categories: CategoryTag[] = DEFAULT_CATEGORIES,
): Entry[] {
  const next = entries.map((entry) => ({ ...entry }))
  const ordered = [...captures].sort((a, b) => a.postedAt - b.postedAt)

  for (const capture of ordered) {
    if (capture.packageName === PAYPAY_PACKAGE) {
      const parsed = parsePayPayNotification(capture)
      if (!parsed) continue
      const externalId = parsed.externalId ?? fallbackId("paypay", parsed.amount, parsed.merchant, capture.postedAt)
      if (hasExternalId(next, externalId)) continue
      const entry = entryFromCapture({ ...parsed, method: "paypay", externalId, rules, categories })
      next.push(entry)
      flagSameAmount(next, entry)
      continue
    }

    if (capture.packageName !== RAKUTEN_PACKAGE) continue
    const parsed = parseRakutenNotification(capture)
    if (!parsed) continue
    if (parsed.kind === "detail" && parsed.merchant && attachRakutenDetail(next, parsed.amount, parsed.merchant, parsed.occurredAt, rules, categories)) {
      continue
    }
    const externalId = fallbackId("rakuten", parsed.amount, parsed.merchant, capture.postedAt)
    if (hasExternalId(next, externalId) || recentCardEntry(next, parsed.amount, parsed.occurredAt)) continue
    const entry = entryFromCapture({
      amount: parsed.amount,
      direction: "expense",
      method: "card",
      merchant: parsed.merchant,
      occurredAt: parsed.occurredAt,
      externalId,
      rules,
      categories,
    })
    next.push(entry)
    flagSameAmount(next, entry)
  }

  return next
}
