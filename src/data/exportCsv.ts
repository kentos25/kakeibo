import { categoryName, DEFAULT_CATEGORIES } from "./categories.ts"
import { formatDateTime } from "./dates.ts"
import type { CategoryTag, Entry } from "./types.ts"
import { METHOD_LABEL } from "./types.ts"
import { csvCell } from "../parse/csv.ts"

export function exportCsv(entries: Entry[], categories: CategoryTag[] = DEFAULT_CATEGORIES): string {
  const header = ["日付", "金額", "区分", "方法", "カテゴリ", "店名", "メモ", "取引番号"]
  const rows = entries
    .filter((entry) => entry.status === "confirmed")
    .sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt))
    .map((entry) =>
      [
        formatDateTime(entry.occurredAt),
        entry.direction === "refund" ? -entry.amount : entry.amount,
        entry.direction === "refund" ? "返金" : "支出",
        METHOD_LABEL[entry.method],
        entry.category ? categoryName(categories, entry.category) : "未分類",
        entry.merchant,
        entry.memo,
        entry.externalId ?? "",
      ]
        .map((value) => csvCell(value))
        .join(","),
    )
  return `\uFEFF${[header.join(","), ...rows].join("\n")}\n`
}
