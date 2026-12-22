/** Today's blocks as pips: filled ones are done. More than the goal still counts, so extra pips are added. */
export function Pips({ done, total, fresh }: { done: number; total: number; fresh?: boolean }) {
  const count = Math.min(24, Math.max(total, done));
  return (
    <span className="pips" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => <i key={i} className={i < done ? (fresh && i === done - 1 ? 'on fresh' : 'on') : ''} />)}
    </span>
  );
}
