import { DEFAULT_CATEGORIES, fallbackCategoryId } from "../data/categories.ts"
import type { CategoryTag, CsvImportResult, Entry, MerchantRule } from "../data/types.ts"
import { suggestCategory } from "../data/rules.ts"
import { columnIndex, parseCsv, yenCell } from "./csv.ts"

export type PayPayCsvImport = {
  entries: Entry[]
  result: CsvImportResult
}

function requireColumn(header: string[], names: string[]): number {
  const index = columnIndex(header, names)
  if (index < 0) throw new Error("PayPayの取引履歴CSVではありません")
  return index
}

function parseOccurredAt(value: string): string | null {
  const match = value.trim().match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?/)
  if (!match) return null
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4] ?? 0),
    Number(match[5] ?? 0),
  )
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString()
}

function cell(row: string[], index: number): string {
  return (row[index] ?? "").trim()
}

export function paymentsFromPayPayCsv(
  text: string,
  rules: MerchantRule[],
  existingExternalIds: ReadonlySet<string>,
  categories: CategoryTag[] = DEFAULT_CATEGORIES,
): PayPayCsvImport {
  const rows = parseCsv(text)
  if (rows.length === 0) throw new Error("CSVが空です")
  const header = rows[0]
  const dateIndex = requireColumn(header, ["取引日"])
  const outIndex = requireColumn(header, ["出金金額（円）", "出金金額(円)"])
  const inIndex = requireColumn(header, ["入金金額（円）", "入金金額(円)"])
  const kindIndex = requireColumn(header, ["取引内容"])
  const merchantIndex = requireColumn(header, ["取引先"])
  const idIndex = requireColumn(header, ["取引番号"])

  const entries: Entry[] = []
  const seen = new Set(existingExternalIds)
  const result: CsvImportResult = { added: 0, duplicates: 0, ignored: 0 }

  for (const row of rows.slice(1)) {
    const kind = cell(row, kindIndex)
    const externalId = cell(row, idIndex)
    const occurredAt = parseOccurredAt(cell(row, dateIndex))
    const merchant = cell(row, merchantIndex)
    const withdrawal = yenCell(cell(row, outIndex))
    const deposit = yenCell(cell(row, inIndex))
    const refund = kind.includes("返金")
    const payment = kind.includes("支払") && !refund

    if (!refund && !payment) {
      result.ignored += 1
      continue
    }
    const amount = refund ? deposit || withdrawal : withdrawal
    if (!occurredAt || !externalId || amount <= 0) {
      result.ignored += 1
      continue
    }
    if (seen.has(externalId)) {
      result.duplicates += 1
      continue
    }
    seen.add(externalId)
    const category = suggestCategory(rules, "paypay", merchant) ?? fallbackCategoryId(categories)
    entries.push({
      id: crypto.randomUUID(),
      amount,
      direction: refund ? "refund" : "expense",
      method: "paypay",
      category,
      suggestedCategory: null,
      merchant,
      memo: "",
      occurredAt,
      status: "confirmed",
      source: "csv",
      externalId,
      sameAmount: false,
      fixedCustomized: false,
    })
    result.added += 1
  }

  return { entries, result }
}
