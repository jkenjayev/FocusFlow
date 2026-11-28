import { useMemo, useState } from 'react';
import { QUOTES, authorOf, isLiked, likedQuotes, quoteText, searchQuotes, type Quote } from '../core/quotes';
import { IconHeart } from './Icons';
import { useApp, useController } from './context';
import { useLang, useT } from './useT';

/** The quote library and your liked quotes. */
export function QuotesView() {
  const c = useController();
  const t = useT();
  const lang = useLang();
  const likes = useApp((s) => s.likes);
  const [tab, setTab] = useState<'liked' | 'all'>('liked');
  const [query, setQuery] = useState('');

  const liked = useMemo(() => likedQuotes(likes), [likes]);
  const list: Quote[] = useMemo(() => {
    const base = tab === 'liked' ? liked : QUOTES;
    return searchQuotes(query, base, lang);
  }, [tab, liked, query, lang]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{t('shell.nav.quotes')}</h1>
          <p className="sub">{t('shell.quotes.subtitle')}</p>
        </div>
        <div className="seg" role="group" aria-label={t('shell.quotes.listAria')}>
          <button aria-pressed={tab === 'liked'} onClick={() => setTab('liked')}>{t('shell.quotes.likedTab', { count: liked.length })}</button>
          <button aria-pressed={tab === 'all'} onClick={() => setTab('all')}>{t('common.all')} ({QUOTES.length})</button>
        </div>
      </div>

      <input className="input" type="search" aria-label={t('shell.quotes.searchAria')} placeholder={t('shell.quotes.searchPlaceholder')} value={query} onChange={(e) => setQuery(e.target.value)} />

      {list.length === 0 ? (
        <div className="card empty">
          <b>{tab === 'liked' && query === '' ? t('shell.quotes.emptyTitle') : t('shell.quotes.noMatchTitle')}</b>
          {tab === 'liked' && query === '' ? t('shell.quotes.emptyHint') : t('shell.quotes.noMatchHint')}
        </div>
      ) : (
        <div className="card">
          {list.map((q) => {
            const on = isLiked(likes, q.id);
            const text = quoteText(q, lang);
            return (
              <div className="quote-row" key={q.id}>
                <div className="main">
                  <p>{t('shell.quote.wrap', { q: text })}</p>
                  <span className="muted small">— {authorOf(q, lang)}</span>
                </div>
                <button className={`btn sm like${on ? ' on' : ''}`} aria-pressed={on} aria-label={on ? t('shell.quotes.unlikeItem', { text }) : t('shell.quotes.likeItem', { text })} onClick={() => c.toggleLike(q.id)}>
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
