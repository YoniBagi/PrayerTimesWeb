import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import styles from './NewsPage.module.css';
import { useNews } from '../data/hooks';
import type { NewsItem } from '../data/models';
import { LoadStateContent } from '../components/LoadStateContent';
import { PageHeader, SectionHeader } from '../components/PageHeader';
import { StatusPill } from '../components/StatusPill';
import { Icon } from '../components/Icon';
import { Card } from '../components/Card';
import { RainHomeCard } from '../components/rain/RainHomeCard';

export function NewsPage() {
  const newsState = useNews();
  const navigate = useNavigate();
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  return (
    <>
      <div className={styles.page}>
        <PageHeader
          title="לוח המודעות"
          subtitle="חדשות, הודעות ומודעות מהיישוב"
        />
        <div className={styles.sectionGap} />
        <RainHomeCard />
        <div className={styles.sectionGap} />
        <LoadStateContent
          state={newsState}
          emptyText="אין חדשות להציג"
          emptyMessage="הודעות ומודעות חדשות יופיעו כאן"
          emptyIcon="newspaper"
        >
          {news => {
            const articles = news.filter((n): n is Extract<NewsItem, { type: 'article' }> => n.type === 'article');
            const images = news.filter((n): n is Extract<NewsItem, { type: 'imageOnly' }> => n.type === 'imageOnly');
            const featured = articles[0];
            const rest = articles.slice(1);

            return (
              <>
              {/* Featured article */}
              {featured && (
                <FeaturedCard
                  article={featured}
                  onClick={() => navigate(`/news/${featured.id}`)}
                />
              )}

              {/* More articles */}
              {rest.length > 0 && (
                <>
                  <div className={styles.sectionGap} />
                  <SectionHeader title="עדכונים נוספים" />
                  <div className={styles.sectionGap} />
                  <div className={styles.articleGrid}>
                    {rest.map(article => (
                      <ArticleRow
                        key={article.id}
                        article={article}
                        onClick={() => navigate(`/news/${article.id}`)}
                      />
                    ))}
                  </div>
                </>
              )}

              {/* Image notices */}
              {images.length > 0 && (
                <>
                  <div className={styles.sectionGap} />
                  <SectionHeader title="מודעות" trailing={String(images.length)} />
                  <div className={styles.sectionGap} />
                  <div className={styles.masonry}>
                    {images.map(item => (
                      <NoticeImageCard
                        key={item.id}
                        item={item}
                        onClick={() => setLightboxUrl(item.imageUrl)}
                      />
                    ))}
                  </div>
                </>
              )}
              </>
            );
          }}
        </LoadStateContent>
      </div>

      {/* Lightbox */}
      {lightboxUrl && (
        <div
          className={styles.lightboxOverlay}
          onClick={() => setLightboxUrl(null)}
          role="dialog"
          aria-modal="true"
          aria-label="תצוגת תמונה מוגדלת"
        >
          <img src={lightboxUrl} alt="מודעה מוגדלת" className={styles.lightboxImg} />
          <button
            className={styles.lightboxClose}
            onClick={() => setLightboxUrl(null)}
            aria-label="סגור"
          >
            <Icon name="close" size={20} />
          </button>
        </div>
      )}
    </>
  );
}

function FeaturedCard({
  article,
  onClick,
}: {
  article: Extract<NewsItem, { type: 'article' }>;
  onClick: () => void;
}) {
  return (
    <div
      className={styles.featured}
      onClick={onClick}
      role="article"
      tabIndex={0}
      onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && onClick()}
      aria-label={`כתבה: ${article.title}`}
    >
      <div className={styles.featuredBg} />
      {article.imageUrl && (
        <>
          <img src={article.imageUrl} alt="" className={styles.featuredImg} loading="lazy" />
          <div className={styles.featuredOverlay} />
        </>
      )}
      <div className={styles.featuredContent}>
        <StatusPill
          text="העדכון האחרון"
          bgColor="var(--color-sun)"
          fgColor="var(--color-on-sun)"
        />
        <h2 className={styles.featuredTitle}>{article.title}</h2>
        {article.date && <span className={styles.featuredDate}>{article.date}</span>}
      </div>
    </div>
  );
}

function ArticleRow({
  article,
  onClick,
}: {
  article: Extract<NewsItem, { type: 'article' }>;
  onClick: () => void;
}) {
  return (
    <Card onClick={onClick}>
      <div className={styles.articleRow}>
        {article.imageUrl ? (
          <img src={article.imageUrl} alt="" className={styles.articleThumb} loading="lazy" />
        ) : (
          <div className={styles.articleThumbPlaceholder}>
            <Icon name="article" size={30} />
          </div>
        )}
        <div className={styles.articleInfo}>
          <span className={styles.articleTitle}>{article.title}</span>
          {article.date && (
            <span className={styles.articleDate}>
              <Icon name="calendar_today" size={13} />
              {article.date}
            </span>
          )}
        </div>
        <Icon name="chevron_left" size={22} style={{ color: 'var(--color-on-surface-variant)' }} />
      </div>
    </Card>
  );
}

function NoticeImageCard({
  item,
  onClick,
}: {
  item: Extract<NewsItem, { type: 'imageOnly' }>;
  onClick: () => void;
}) {
  return (
    <div
      className={styles.noticeCard}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && onClick()}
      aria-label="מודעה — לחץ להגדלה"
    >
      <img src={item.imageUrl} alt="מודעה" className={styles.noticeImg} loading="lazy" />
      <div className={styles.zoomBadge}>
        <Icon name="zoom_out_map" size={15} />
      </div>
    </div>
  );
}

export default NewsPage;
