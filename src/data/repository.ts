import { paymentsFromPayPayCsv } from "../parse/paypayCsv.ts"
import { applyCaptures } from "./applyCaptures.ts"
import {
  CATEGORY_LIMIT,
  DEFAULT_CATEGORIES,
  cleanCategoryName,
  fixedCategoryId,
  nextCategoryColor,
  nextCategoryOrder,
  resolveCategoryId,
  sortCategories,
} from "./categories.ts"
import { getDb, type KakeiboDatabase } from "./db.ts"
import { enrollFixedCost, parseFixedExternalId, skipFixedMonth, stopFixedCost, syncFixedEntries } from "./fixedCosts.ts"
import { suggestCategory, withRule } from "./rules.ts"
import type {
  CapturedNotification,
  Category,
  CategoryTag,
  CsvImportResult,
  Entry,
  FixedCost,
  MerchantRule,
  MetaRow,
  Method,
  Snapshot,
} from "./types.ts"
import { isCategory, METHODS } from "./types.ts"

const HINT_KEY = "notificationHintDismissed"
const MERCHANT_LIMIT = 40

export type ManualInput = {
  amount: number
  method: Method
  category: Category
  merchant: string
}

export type EntryEdit = {
  amount: number
  method: Method
  category: Category | null
  merchant: string
}

export type ImportOutcome = {
  snapshot: Snapshot
  result: CsvImportResult
}

let chain: Promise<unknown> = Promise.resolve()

function enqueue<T>(work: () => Promise<T>): Promise<T> {
  const run = chain.then(work, work)
  chain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

function fail(message: string): never {
  throw new Error(message)
}

function cleanAmount(amount: number): number {
  if (!Number.isInteger(amount) || amount <= 0 || amount > 9_999_999) {
    fail("金額は1円から9999999円にしてください")
  }
  return amount
}

function cleanMerchant(value: string): string {
  const merchant = value.trim()
  if (merchant.length > MERCHANT_LIMIT) fail(`店名は${MERCHANT_LIMIT}文字以内にしてください`)
  return merchant
}

function assertMethod(method: Method): void {
  if (!METHODS.includes(method)) fail("支払い方法が正しくありません")
}

function assertCategory(category: Category, categories: CategoryTag[]): void {
  if (!isCategory(category, categories)) fail("カテゴリが正しくありません")
}

function normalizeEntry(entry: Entry): Entry {
  return { ...entry, fixedCustomized: entry.fixedCustomized === true }
}

function sameEntry(before: Entry, after: Entry): boolean {
  return (
    before.amount === after.amount &&
    before.merchant === after.merchant &&
    before.method === after.method &&
    before.category === after.category &&
    before.occurredAt === after.occurredAt &&
    before.fixedCustomized === after.fixedCustomized &&
    before.direction === after.direction &&
    before.status === after.status &&
    before.memo === after.memo &&
    before.externalId === after.externalId &&
    before.source === after.source &&
    before.suggestedCategory === after.suggestedCategory &&
    before.sameAmount === after.sameAmount
  )
}

function sameCost(before: FixedCost, after: FixedCost): boolean {
  return (
    before.sourceEntryId === after.sourceEntryId &&
    before.name === after.name &&
    before.amount === after.amount &&
    before.method === after.method &&
    before.day === after.day &&
    before.startMonth === after.startMonth &&
    before.endMonth === after.endMonth &&
    before.skippedMonths.join() === after.skippedMonths.join()
  )
}

type EntryStore = {
  put(value: Entry): Promise<unknown>
}

type CostStore = {
  put(value: FixedCost): Promise<unknown>
  delete(key: string): Promise<unknown>
}

async function writeEntries(store: EntryStore, before: Entry[], after: Entry[]): Promise<void> {
  const previous = new Map(before.map((entry) => [entry.id, entry]))
  for (const entry of after) {
    const prior = previous.get(entry.id)
    if (!prior || !sameEntry(prior, entry)) await store.put(entry)
  }
}

async function writeCosts(store: CostStore, before: FixedCost[], after: FixedCost[]): Promise<void> {
  const afterIds = new Set(after.map((cost) => cost.id))
  for (const cost of before) {
    if (!afterIds.has(cost.id)) await store.delete(cost.id)
  }
  const previous = new Map(before.map((cost) => [cost.id, cost]))
  for (const cost of after) {
    const prior = previous.get(cost.id)
    if (!prior || !sameCost(prior, cost)) await store.put(cost)
  }
}

async function ensureCategories(db: KakeiboDatabase): Promise<CategoryTag[]> {
  const stored = await db.getAll("categories")
  if (stored.length === 0) {
    const tx = db.transaction("categories", "readwrite")
    for (const category of DEFAULT_CATEGORIES) await tx.store.put(category)
    await tx.done
    return DEFAULT_CATEGORIES
  }
  let categories = sortCategories(stored)
  if (!categories.some((category) => category.role === "fixed")) {
    const fallback = DEFAULT_CATEGORIES.find((category) => category.role === "fixed")
    if (fallback) {
      const restored = { ...fallback, order: nextCategoryOrder(categories) }
      await db.put("categories", restored)
      categories = sortCategories([...categories, restored])
    }
  }
  return categories
}

async function migrateCategoryRefs(db: KakeiboDatabase, categories: CategoryTag[]): Promise<void> {
  const [entries, rules] = await Promise.all([db.getAll("entries"), db.getAll("rules")])
  const tx = db.transaction(["entries", "rules"], "readwrite")
  for (const entry of entries) {
    const category = resolveCategoryId(categories, entry.category)
    const suggestedCategory = resolveCategoryId(categories, entry.suggestedCategory)
    if (category === entry.category && suggestedCategory === entry.suggestedCategory) continue
    await tx.objectStore("entries").put({ ...normalizeEntry(entry), category, suggestedCategory })
  }
  for (const rule of rules) {
    const category = resolveCategoryId(categories, rule.category)
    if (!category || category === rule.category) continue
    await tx.objectStore("rules").put({ ...rule, category })
  }
  await tx.done
}

function toSnapshot(
  entries: Entry[],
  rules: MerchantRule[],
  fixedCosts: FixedCost[],
  categories: CategoryTag[],
  meta: MetaRow[],
): Snapshot {
  return {
    entries: entries.map(normalizeEntry).sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt)),
    rules,
    fixedCosts,
    categories,
    notificationHintDismissed: meta.some((row) => row.key === HINT_KEY && row.value === "1"),
  }
}

async function readSnapshot(db: KakeiboDatabase): Promise<Snapshot> {
  const categories = await ensureCategories(db)
  await migrateCategoryRefs(db, categories)
  const [entries, rules, fixedCosts, meta] = await Promise.all([
    db.getAll("entries"),
    db.getAll("rules"),
    db.getAll("fixedCosts"),
    db.getAll("meta"),
  ])
  return toSnapshot(entries, rules, fixedCosts, categories, meta)
}

async function syncInDb(db: KakeiboDatabase): Promise<void> {
  const categories = await ensureCategories(db)
  const fixedId = fixedCategoryId(categories)
  const tx = db.transaction(["entries", "fixedCosts"], "readwrite")
  const entryStore = tx.objectStore("entries")
  const entries = (await entryStore.getAll()).map(normalizeEntry)
  const costs = await tx.objectStore("fixedCosts").getAll()
  await writeEntries(entryStore, entries, syncFixedEntries(entries, costs, new Date(), () => crypto.randomUUID(), fixedId))
  await tx.done
}

async function promoteDrafts(db: KakeiboDatabase): Promise<void> {
  const tx = db.transaction("entries", "readwrite")
  const entries = await tx.store.getAll()
  for (const entry of entries) {
    if (entry.status !== "draft") continue
    await tx.store.put({ ...normalizeEntry(entry), status: "confirmed" })
  }
  await tx.done
}

async function syncedSnapshot(db: KakeiboDatabase): Promise<Snapshot> {
  await promoteDrafts(db)
  await syncInDb(db)
  return readSnapshot(db)
}

function changed(before: Entry, after: Entry): boolean {
  return (
    before.merchant !== after.merchant ||
    before.suggestedCategory !== after.suggestedCategory ||
    before.sameAmount !== after.sameAmount ||
    before.status !== after.status ||
    before.category !== after.category ||
    before.memo !== after.memo
  )
}

function canRemoveCategory(categories: CategoryTag[], id: string): void {
  const current = categories.find((category) => category.id === id)
  if (!current) fail("分類が見つかりません")
  if (current.role === "fixed") fail("固定費は消せません")
  if (categories.length <= 1) fail("分類は1つ以上残してください")
  if (categories.filter((category) => category.role !== "fixed").length <= 1) {
    fail("固定費以外の分類は1つ以上残してください")
  }
}

export const repository = {
  load(): Promise<Snapshot> {
    return enqueue(async () => syncedSnapshot(await getDb()))
  },

  syncFixed(): Promise<Snapshot> {
    return enqueue(async () => syncedSnapshot(await getDb()))
  },

  addManual(input: ManualInput): Promise<Snapshot> {
    return enqueue(async () => {
      const amount = cleanAmount(input.amount)
      const merchant = cleanMerchant(input.merchant)
      assertMethod(input.method)
      const db = await getDb()
      const categories = await ensureCategories(db)
      assertCategory(input.category, categories)
      const fixedId = fixedCategoryId(categories)
      const entry: Entry = {
        id: crypto.randomUUID(),
        amount,
        direction: "expense",
        method: input.method,
        category: input.category,
        suggestedCategory: null,
        merchant,
        memo: "",
        occurredAt: new Date().toISOString(),
        status: "confirmed",
        source: "manual",
        externalId: null,
        sameAmount: false,
        fixedCustomized: false,
      }
      const tx = db.transaction(["entries", "rules", "fixedCosts"], "readwrite")
      await tx.objectStore("entries").put(entry)
      if (merchant && input.category !== fixedId) {
        const rules = await tx.objectStore("rules").getAll()
        for (const rule of withRule(rules, input.method, merchant, input.category)) {
          await tx.objectStore("rules").put(rule)
        }
      }
      if (input.category === fixedId) {
        const costStore = tx.objectStore("fixedCosts")
        const costs = await costStore.getAll()
        await writeCosts(costStore, costs, enrollFixedCost(costs, entry, new Date(), () => crypto.randomUUID(), fixedId))
      }
      await tx.done
      return syncedSnapshot(db)
    })
  },

  setCategory(id: string, category: Category | null): Promise<Snapshot> {
    return enqueue(async () => {
      const db = await getDb()
      const categories = await ensureCategories(db)
      if (category) assertCategory(category, categories)
      const fixedId = fixedCategoryId(categories)
      const tx = db.transaction(["entries", "rules", "fixedCosts"], "readwrite")
      const current = await tx.objectStore("entries").get(id)
      if (!current || current.status !== "confirmed") fail("記録が見つかりません")
      const entry = normalizeEntry(current)
      const generated = entry.source === "fixed"
      const next: Entry = { ...entry, category, fixedCustomized: generated ? true : entry.fixedCustomized }
      await tx.objectStore("entries").put(next)
      if (!generated && category && next.merchant && category !== fixedId) {
        const rules = await tx.objectStore("rules").getAll()
        for (const rule of withRule(rules, next.method, next.merchant, category)) {
          await tx.objectStore("rules").put(rule)
        }
      }
      const costStore = tx.objectStore("fixedCosts")
      const costs = await costStore.getAll()
      if (!generated && category === fixedId && next.direction === "expense") {
        await writeCosts(costStore, costs, enrollFixedCost(costs, next, new Date(), () => crypto.randomUUID(), fixedId))
      } else if (!generated && entry.category === fixedId && category !== fixedId) {
        await writeCosts(costStore, costs, stopFixedCost(costs, entry.id))
      }
      await tx.done
      return syncedSnapshot(db)
    })
  },

  updateEntry(id: string, edit: EntryEdit): Promise<Snapshot> {
    return enqueue(async () => {
      const nextAmount = cleanAmount(edit.amount)
      const name = cleanMerchant(edit.merchant)
      assertMethod(edit.method)
      const db = await getDb()
      const categories = await ensureCategories(db)
      if (edit.category) assertCategory(edit.category, categories)
      const fixedId = fixedCategoryId(categories)
      const tx = db.transaction(["entries", "rules", "fixedCosts"], "readwrite")
      const current = await tx.objectStore("entries").get(id)
      if (!current || current.status !== "confirmed") fail("記録が見つかりません")
      const entry = normalizeEntry(current)
      const generated = entry.source === "fixed"
      const edited =
        entry.amount !== nextAmount ||
        entry.method !== edit.method ||
        entry.merchant !== name ||
        entry.category !== edit.category
      const next: Entry = {
        ...entry,
        amount: nextAmount,
        method: edit.method,
        merchant: name,
        category: edit.category,
        fixedCustomized: generated && edited ? true : entry.fixedCustomized,
      }
      await tx.objectStore("entries").put(next)
      if (!generated && edit.category && name && edit.category !== fixedId) {
        const rules = await tx.objectStore("rules").getAll()
        for (const rule of withRule(rules, edit.method, name, edit.category)) {
          await tx.objectStore("rules").put(rule)
        }
      }
      if (!generated) {
        const costStore = tx.objectStore("fixedCosts")
        const costs = await costStore.getAll()
        let updated = costs
        if (edit.category === fixedId && next.direction === "expense" && entry.category !== fixedId) {
          updated = enrollFixedCost(updated, next, new Date(), () => crypto.randomUUID(), fixedId)
        } else if (entry.category === fixedId && edit.category !== fixedId) {
          updated = stopFixedCost(updated, entry.id)
        } else {
          updated = updated.map((cost) =>
            cost.sourceEntryId === entry.id && cost.endMonth === null
              ? { ...cost, name, amount: nextAmount, method: edit.method }
              : cost,
          )
        }
        await writeCosts(costStore, costs, updated)
      }
      await tx.done
      return syncedSnapshot(db)
    })
  },

  setMerchant(id: string, merchant: string): Promise<Snapshot> {
    return enqueue(async () => {
      const name = cleanMerchant(merchant)
      const db = await getDb()
      const categories = await ensureCategories(db)
      const fixedId = fixedCategoryId(categories)
      const tx = db.transaction(["entries", "rules", "fixedCosts"], "readwrite")
      const current = await tx.objectStore("entries").get(id)
      if (!current || current.status !== "confirmed") fail("記録が見つかりません")
      const entry = normalizeEntry(current)
      const generated = entry.source === "fixed"
      const next: Entry = { ...entry, merchant: name, fixedCustomized: generated ? true : entry.fixedCustomized }
      await tx.objectStore("entries").put(next)
      if (!generated && name && next.category && next.category !== fixedId) {
        const rules = await tx.objectStore("rules").getAll()
        for (const rule of withRule(rules, next.method, name, next.category)) {
          await tx.objectStore("rules").put(rule)
        }
      }
      if (!generated) {
        const costStore = tx.objectStore("fixedCosts")
        const costs = await costStore.getAll()
        const updated = costs.map((cost) =>
          cost.sourceEntryId === entry.id && cost.endMonth === null ? { ...cost, name } : cost,
        )
        await writeCosts(costStore, costs, updated)
      }
      await tx.done
      return syncedSnapshot(db)
    })
  },

  remove(id: string): Promise<Snapshot> {
    return enqueue(async () => {
      const db = await getDb()
      const tx = db.transaction(["entries", "fixedCosts"], "readwrite")
      const current = await tx.objectStore("entries").get(id)
      if (current) {
        const entry = normalizeEntry(current)
        const costStore = tx.objectStore("fixedCosts")
        const costs = await costStore.getAll()
        const parsed = entry.source === "fixed" ? parseFixedExternalId(entry.externalId) : null
        if (parsed) await writeCosts(costStore, costs, skipFixedMonth(costs, parsed.costId, parsed.month))
        else await writeCosts(costStore, costs, stopFixedCost(costs, entry.id))
        await tx.objectStore("entries").delete(id)
      }
      await tx.done
      return syncedSnapshot(db)
    })
  },

  importPayPayCsv(text: string): Promise<ImportOutcome> {
    return enqueue(async () => {
      const db = await getDb()
      const existing = await db.getAll("entries")
      const rules = await db.getAll("rules")
      const categories = await ensureCategories(db)
      const externalIds = new Set(existing.map((entry) => entry.externalId).filter((id): id is string => Boolean(id)))
      const imported = paymentsFromPayPayCsv(text, rules, externalIds, categories)
      const tx = db.transaction("entries", "readwrite")
      for (const entry of imported.entries) await tx.store.put(entry)
      await tx.done
      return { snapshot: await syncedSnapshot(db), result: imported.result }
    })
  },

  ingestCaptures(captures: CapturedNotification[]): Promise<Snapshot> {
    return enqueue(async () => {
      const db = await getDb()
      const existing = (await db.getAll("entries")).map(normalizeEntry)
      const rules = await db.getAll("rules")
      const categories = await ensureCategories(db)
      const next = applyCaptures(existing, rules, captures, categories)
      const previous = new Map(existing.map((entry) => [entry.id, entry]))
      const tx = db.transaction("entries", "readwrite")
      for (const entry of next) {
        const before = previous.get(entry.id)
        if (!before || changed(before, entry)) await tx.store.put(entry)
      }
      await tx.done
      return syncedSnapshot(db)
    })
  },

  dismissNotificationHint(): Promise<Snapshot> {
    return enqueue(async () => {
      const db = await getDb()
      await db.put("meta", { key: HINT_KEY, value: "1" })
      return syncedSnapshot(db)
    })
  },

  addCategory(name: string): Promise<Snapshot> {
    return enqueue(async () => {
      const db = await getDb()
      const categories = await ensureCategories(db)
      if (categories.length >= CATEGORY_LIMIT) fail("分類は12個までです")
      const cleaned = cleanCategoryName(name, categories)
      await db.put("categories", {
        id: crypto.randomUUID(),
        name: cleaned,
        color: nextCategoryColor(categories),
        order: nextCategoryOrder(categories),
      })
      return syncedSnapshot(db)
    })
  },

  renameCategory(id: string, name: string): Promise<Snapshot> {
    return enqueue(async () => {
      const db = await getDb()
      const categories = await ensureCategories(db)
      const current = categories.find((category) => category.id === id)
      if (!current) fail("分類が見つかりません")
      const cleaned = cleanCategoryName(name, categories, id)
      await db.put("categories", { ...current, name: cleaned })
      return syncedSnapshot(db)
    })
  },

  removeCategory(id: string): Promise<Snapshot> {
    return enqueue(async () => {
      const db = await getDb()
      const categories = await ensureCategories(db)
      canRemoveCategory(categories, id)
      const [entries, rules] = await Promise.all([db.getAll("entries"), db.getAll("rules")])
      const tx = db.transaction(["categories", "entries", "rules"], "readwrite")
      await tx.objectStore("categories").delete(id)
      for (const entry of entries) {
        if (entry.category !== id && entry.suggestedCategory !== id) continue
        await tx.objectStore("entries").put({
          ...normalizeEntry(entry),
          category: entry.category === id ? null : entry.category,
          suggestedCategory: entry.suggestedCategory === id ? null : entry.suggestedCategory,
        })
      }
      for (const rule of rules) {
        if (rule.category === id) await tx.objectStore("rules").delete(rule.id)
      }
      await tx.done
      return syncedSnapshot(db)
    })
  },

  suggestion(rules: MerchantRule[], method: Method, merchant: string): Category | null {
    return suggestCategory(rules, method, merchant)
  },
}
