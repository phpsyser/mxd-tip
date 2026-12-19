import missing from '../generated/missing-item-icons.json'
const missingIcons = new Set(missing)
export function itemIcon(id: number): string | null {
  return missingIcons.has(id) ? null : `/catalog/icons/items/${id}.png`
}
