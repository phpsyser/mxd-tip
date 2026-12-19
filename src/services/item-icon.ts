import missing from '../generated/missing-item-icons.json'
import { assetUrl } from './assets'
const missingIcons = new Set(missing)
export function itemIcon(id: number): string | null {
  return missingIcons.has(id) ? null : assetUrl(`/catalog/icons/items/${id}.png`)
}
