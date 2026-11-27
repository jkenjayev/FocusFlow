import { useMemo, useState } from 'react';
import { QUOTES, authorOf, isLiked, likedQuotes, searchQuotes, type Quote } from '../core/quotes';
import { IconHeart } from './Icons';
import { useApp, useController } from './context';

/** The quote library and your liked quotes. */
export function QuotesView() {
  const c = useController();
  const likes = useApp((s) => s.likes);
  const [tab, setTab] = useState<'liked' | 'all'>('liked');
  const [query, setQuery] = useState('');

  const liked = useMemo(() => likedQuotes(likes), [likes]);
  const list: Quote[] = useMemo(() => {
    const base = tab === 'liked' ? liked : QUOTES;
    return searchQuotes(query, base);
  }, [tab, liked, query]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Quotes</h1>
          <p className="sub">A thought after every break. Heart the ones you want to keep: they sync with Notion and Obsidian.</p>
        </div>
        <div className="seg" role="group" aria-label="Quotes list">
          <button aria-pressed={tab === 'liked'} onClick={() => setTab('liked')}>Liked ({liked.length})</button>
          <button aria-pressed={tab === 'all'} onClick={() => setTab('all')}>All ({QUOTES.length})</button>
        </div>
      </div>

      <input className="input" type="search" aria-label="Search quotes" placeholder="Search quotes or authors" value={query} onChange={(e) => setQuery(e.target.value)} />

      {list.length === 0 ? (
        <div className="card empty">
          <b>{tab === 'liked' && query === '' ? 'No liked quotes yet' : 'No quotes match'}</b>
          {tab === 'liked' && query === '' ? 'Tap the heart on a quote after a break, or browse All.' : 'Try a different search.'}
        </div>
      ) : (
        <div className="card">
          {list.map((q) => {
            const on = isLiked(likes, q.id);
            return (
              <div className="quote-row" key={q.id}>
                <div className="main">
                  <p>“{q.text}”</p>
                  <span className="muted small">— {authorOf(q)}</span>
                </div>
                <button className={`btn sm like${on ? ' on' : ''}`} aria-pressed={on} aria-label={on ? `Unlike: ${q.text}` : `Like: ${q.text}`} onClick={() => c.toggleLike(q.id)}>
                  <IconHeart width={16} height={16} fill={on ? 'currentColor' : 'none'} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
