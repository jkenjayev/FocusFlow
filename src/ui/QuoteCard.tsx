import { authorOf, isLiked, quoteById, quoteText } from '../core/quotes';
import { IconHeart } from './Icons';
import { useApp, useController } from './context';
import { useLang, useT } from './useT';

/** The quote shown after a break, with a heart to keep it. */
export function QuoteCard() {
  const c = useController();
  const t = useT();
  const lang = useLang();
  const id = useApp((s) => s.quote.id);
  const likes = useApp((s) => s.likes);
  const q = quoteById(id);
  if (!q) return null;
  const liked = isLiked(likes, q.id);
  return (
    <section className="card quote" aria-label={t('shell.quote.aria')}>
      <blockquote>{t('shell.quote.wrap', { q: quoteText(q, lang) })}</blockquote>
      <div className="row between">
        <cite>— {authorOf(q, lang)}</cite>
        <div className="row" style={{ gap: 6 }}>
          <button className={`btn sm like${liked ? ' on' : ''}`} aria-pressed={liked} aria-label={liked ? t('shell.quote.removeAria') : t('shell.quote.likeAria')} onClick={() => c.toggleLike(q.id)}>
            <IconHeart width={16} height={16} fill={liked ? 'currentColor' : 'none'} /> {liked ? t('shell.quote.liked') : t('shell.quote.like')}
          </button>
          <button className="btn sm" onClick={c.newQuote}>{t('shell.quote.another')}</button>
          <button className="btn sm ghost" aria-label={t('shell.quote.dismiss')} onClick={c.dismissQuote}>×</button>
        </div>
      </div>
    </section>
  );
}
