import type { CategoryTag } from "./types.ts"

export const CATEGORY_LIMIT = 12
export const CATEGORY_NAME_LIMIT = 20

export const PASTEL_COLORS = ["#eea48c", "#7ec9b0", "#86bfe6", "#eba0c4", "#b8a4de", "#ebc97a", "#a8b6c4"] as const

export const DEFAULT_CATEGORIES: CategoryTag[] = [
  { id: "食費", name: "食費", color: PASTEL_COLORS[0], order: 0 },
  { id: "日用品", name: "日用品", color: PASTEL_COLORS[1], order: 1 },
  { id: "交通", name: "交通", color: PASTEL_COLORS[2], order: 2 },
  { id: "交際", name: "交際", color: PASTEL_COLORS[3], order: 3 },
  { id: "趣味", name: "趣味", color: PASTEL_COLORS[4], order: 4 },
  { id: "固定費", name: "固定費", color: PASTEL_COLORS[5], order: 5, role: "fixed" },
  { id: "その他", name: "その他", color: PASTEL_COLORS[6], order: 6 },
]

export function sortCategories(categories: CategoryTag[]): CategoryTag[] {
  return [...categories].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "ja"))
}

export function categoryById(categories: CategoryTag[], id: string | null | undefined): CategoryTag | undefined {
  if (!id) return undefined
  return categories.find((category) => category.id === id)
}

export function categoryName(categories: CategoryTag[], id: string | null | undefined): string {
  return categoryById(categories, id)?.name ?? "未分類"
}

export function categoryColor(categories: CategoryTag[], id: string | null | undefined): string | undefined {
  return categoryById(categories, id)?.color
}

export function isFixedCategory(categories: CategoryTag[], id: string | null | undefined): boolean {
  return categoryById(categories, id)?.role === "fixed"
}

export function fixedCategoryId(categories: CategoryTag[]): string {
  return categories.find((category) => category.role === "fixed")?.id ?? "固定費"
}

export function fallbackCategoryId(categories: CategoryTag[]): string | null {
  return categories.find((category) => category.name === "その他")?.id ?? null
}

export function nextCategoryColor(categories: CategoryTag[]): string {
  return PASTEL_COLORS[categories.length % PASTEL_COLORS.length]
}

export function nextCategoryOrder(categories: CategoryTag[]): number {
  return categories.reduce((max, category) => Math.max(max, category.order), -1) + 1
}

export function cleanCategoryName(value: string, categories: CategoryTag[], exceptId?: string): string {
  const name = value.trim()
  if (!name) throw new Error("分類名を入れてください")
  if (name === "未分類") throw new Error("未分類は使えません")
  if (name.length > CATEGORY_NAME_LIMIT) throw new Error(`分類名は${CATEGORY_NAME_LIMIT}文字以内にしてください`)
  if (categories.some((category) => category.name === name && category.id !== exceptId)) {
    throw new Error("同じ名前の分類があります")
  }
  return name
}

export function resolveCategoryId(categories: CategoryTag[], value: string | null | undefined): string | null {
  if (!value) return null
  if (categories.some((category) => category.id === value)) return value
  return categories.find((category) => category.name === value)?.id ?? value
}
