export const CATEGORIES = ["食費", "日用品", "交通", "交際", "趣味", "固定費", "その他"] as const

export type Category = string

export type CategoryRole = "fixed"

export type CategoryTag = {
  id: string
  name: string
  color: string
  order: number
  role?: CategoryRole
}

export const METHODS = ["paypay", "cash", "card"] as const

export type Method = (typeof METHODS)[number]

export type Direction = "expense" | "refund"

export type EntryStatus = "draft" | "confirmed"

export type EntrySource = "manual" | "notification" | "csv" | "fixed"

export type Entry = {
  id: string
  amount: number
  direction: Direction
  method: Method
  category: Category | null
  suggestedCategory: Category | null
  merchant: string
  memo: string
  occurredAt: string
  status: EntryStatus
  source: EntrySource
  externalId: string | null
  sameAmount: boolean
  fixedCustomized: boolean
}

export type FixedCost = {
  id: string
  sourceEntryId: string
  name: string
  amount: number
  method: Method
  day: number
  startMonth: string
  endMonth: string | null
  skippedMonths: string[]
}

export type MerchantRule = {
  id: string
  method: Method
  merchant: string
  category: Category
}

export type MetaRow = {
  key: string
  value: string
}

export type CapturedNotification = {
  packageName: string
  title: string
  text: string
  postedAt: number
}

export type Snapshot = {
  entries: Entry[]
  rules: MerchantRule[]
  fixedCosts: FixedCost[]
  categories: CategoryTag[]
  notificationHintDismissed: boolean
}

export type CsvImportResult = {
  added: number
  duplicates: number
  ignored: number
}

export const METHOD_LABEL: Record<Method, string> = {
  paypay: "PayPay",
  cash: "現金",
  card: "楽天カード",
}

export function isCategory(value: string, categories: CategoryTag[]): boolean {
  return categories.some((category) => category.id === value)
}
