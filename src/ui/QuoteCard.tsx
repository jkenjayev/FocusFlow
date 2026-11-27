import { authorOf, isLiked, quoteById } from '../core/quotes';
import { IconHeart } from './Icons';
import { useApp, useController } from './context';

/** The quote shown after a break, with a heart to keep it. */
export function QuoteCard() {
  const c = useController();
  const id = useApp((s) => s.quote.id);
  const likes = useApp((s) => s.likes);
  const q = quoteById(id);
  if (!q) return null;
  const liked = isLiked(likes, q.id);
  return (
    <section className="card quote" aria-label="Quote">
      <blockquote>“{q.text}”</blockquote>
      <div className="row between">
        <cite>— {authorOf(q)}</cite>
        <div className="row" style={{ gap: 6 }}>
          <button className={`btn sm like${liked ? ' on' : ''}`} aria-pressed={liked} aria-label={liked ? 'Remove from liked quotes' : 'Like this quote'} onClick={() => c.toggleLike(q.id)}>
            <IconHeart width={16} height={16} fill={liked ? 'currentColor' : 'none'} /> {liked ? 'Liked' : 'Like'}
          </button>
          <button className="btn sm" onClick={c.newQuote}>Another</button>
          <button className="btn sm ghost" aria-label="Dismiss quote" onClick={c.dismissQuote}>×</button>
        </div>
      </div>
    </section>
  );
}
