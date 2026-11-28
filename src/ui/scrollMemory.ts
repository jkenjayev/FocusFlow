/**
 * Remembers how far each page of the main window was scrolled. The pages share one scrolling
 * container, so without this a page opens at whatever position the previous page was left at.
 * Every page keeps its own position; a page never visited starts at the top.
 */
export class ScrollMemory<K extends string> {
  private readonly tops = new Map<K, number>();

  save(key: K, top: number): void {
    this.tops.set(key, Number.isFinite(top) ? Math.max(0, Math.round(top)) : 0);
  }

  positionFor(key: K): number {
    return this.tops.get(key) ?? 0;
  }
}
