import { useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import DOMPurify from 'dompurify';
import styles from './ArticlePage.module.css';
import { useNews } from '../data/hooks';
import { LoadStateContent } from '../components/LoadStateContent';
import { Icon } from '../components/Icon';

export function ArticlePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const newsState = useNews();

  return (
    <LoadStateContent
      state={newsState}
      emptyText="הכתבה לא נמצאה"
      emptyIcon="article"
    >
      {news => {
        const article = news.find(
          (item): item is Extract<typeof item, { type: 'article' }> =>
            item.type === 'article' && item.id === id
        );

        if (!article) {
          return (
            <div className={styles.page}>
              <button className={styles.back} onClick={() => navigate(-1)}>
                <Icon name="arrow_forward" size={18} />
                חזרה
              </button>
              <p style={{ color: 'var(--color-on-surface-variant)', textAlign: 'center', paddingTop: 32 }}>
                הכתבה לא נמצאה
              </p>
            </div>
          );
        }

        return <ArticleContent article={article} onBack={() => navigate(-1)} />;
      }}
    </LoadStateContent>
  );
}

function ArticleContent({
  article,
  onBack,
}: {
  article: { title: string; contentHtml: string; date: string; imageUrl?: string };
  onBack: () => void;
}) {
  const sanitized = useMemo(() => DOMPurify.sanitize(article.contentHtml), [article.contentHtml]);

  return (
    <div className={styles.page}>
      <button className={styles.back} onClick={onBack}>
        <Icon name="arrow_forward" size={18} />
        חזרה ללוח המודעות
      </button>

      {article.imageUrl && (
        <img src={article.imageUrl} alt="" className={styles.hero} />
      )}

      {article.date && (
        <div className={styles.meta}>
          <Icon name="calendar_today" size={14} />
          <span>{article.date}</span>
        </div>
      )}

      <h1 className={styles.title}>{article.title}</h1>
      <div className={styles.divider} />
      <div
        className={styles.content}
        dangerouslySetInnerHTML={{ __html: sanitized }}
      />
    </div>
  );
}

export default ArticlePage;
