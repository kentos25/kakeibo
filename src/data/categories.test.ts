import { describe, expect, it } from "vitest"
import { DEFAULT_CATEGORIES, cleanCategoryName, fallbackCategoryId, fixedCategoryId } from "./categories.ts"
import { exportCsv } from "./exportCsv.ts"
import { enrollFixedCost } from "./fixedCosts.ts"
import type { Entry } from "./types.ts"

describe("categories", () => {
  it("keeps the original fixed tag id and finds その他 by name", () => {
    expect(fixedCategoryId(DEFAULT_CATEGORIES)).toBe("固定費")
    expect(fallbackCategoryId(DEFAULT_CATEGORIES)).toBe("その他")
    expect(fallbackCategoryId(DEFAULT_CATEGORIES.filter((category) => category.name !== "その他"))).toBeNull()
  })

  it("rejects empty, duplicate, and 未分類 names", () => {
    expect(() => cleanCategoryName("  ", DEFAULT_CATEGORIES)).toThrow(/分類名/)
    expect(() => cleanCategoryName("食費", DEFAULT_CATEGORIES)).toThrow(/同じ名前/)
    expect(() => cleanCategoryName("未分類", DEFAULT_CATEGORIES)).toThrow(/未分類/)
    expect(cleanCategoryName(" 医療 ", DEFAULT_CATEGORIES)).toBe("医療")
  })

  it("starts a monthly series from the fixed role id even after a rename", () => {
    const categories = DEFAULT_CATEGORIES.map((category) =>
      category.role === "fixed" ? { ...category, name: "毎月" } : category,
    )
    const source: Entry = {
      id: "rent",
      amount: 80000,
      direction: "expense",
      method: "cash",
      category: "固定費",
      suggestedCategory: null,
      merchant: "家賃",
      memo: "",
      occurredAt: new Date(2026, 9, 5, 12).toISOString(),
      status: "confirmed",
      source: "manual",
      externalId: null,
      sameAmount: false,
      fixedCustomized: false,
    }
    expect(enrollFixedCost([], source, new Date(2026, 11, 11, 9), () => "cost", fixedCategoryId(categories))).toHaveLength(1)
  })

  it("exports display names and writes 未分類 when a record has no tag", () => {
    const csv = exportCsv(
      [
        {
          id: "open",
          amount: 100,
          direction: "expense",
          method: "cash",
          category: null,
          suggestedCategory: null,
          merchant: "",
          memo: "",
          occurredAt: new Date(2026, 11, 9, 12).toISOString(),
          status: "confirmed",
          source: "manual",
          externalId: null,
          sameAmount: false,
          fixedCustomized: false,
        },
      ],
      DEFAULT_CATEGORIES,
    )
    expect(csv).toContain("未分類")
  })
})
