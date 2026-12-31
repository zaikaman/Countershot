import type { WishSummary } from './WishStatus';

export function wishLabel(wish: WishSummary, recipient: string, sample: boolean) {
  if (sample && wish.canSave) return 'No other angle yet';
  return wish.statusMessage.replace(/\bJo\b/g, () => recipient);
}
