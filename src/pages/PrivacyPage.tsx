import styles from './PrivacyPage.module.css';

export function PrivacyPage() {
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>מדיניות פרטיות</h1>
        <p className={styles.updated}>עודכן לאחרונה: 23 בנובמבר 2026</p>
      </div>

      <div className={styles.section}>
        <h2 className={styles.sectionTitle}>מבוא</h2>
        <div className={styles.body}>
          <p>
            אפליקציית "קהילת שורק" ואתר האינטרנט המשויך אליה ("האפליקציה") מופעלים על ידי צוות הפיתוח של קהילת שורק.
            מדיניות פרטיות זו מסבירה כיצד אנו אוספים, משתמשים ומשמרים מידע בעת השימוש בשירות.
          </p>
        </div>
      </div>

      <div className={styles.section}>
        <h2 className={styles.sectionTitle}>מידע שאנו אוספים</h2>
        <div className={styles.body}>
          <p>האפליקציה עשויה לאסוף את המידע הבא:</p>
          <ul>
            <li>
              <strong>נתוני אימות:</strong> אם תבחרו להתחבר (דרך Google או כתובת דואר אלקטרוני), Firebase Authentication
              שומרת את פרטי הכניסה שלכם. נתונים אלו משמשים אך ורק לצורך זיהוי המשתמש.
            </li>
            <li>
              <strong>נתוני שימוש:</strong> Firebase Realtime Database מאחסנת את תוכן האפליקציה (זמני תפילות, שיעורים,
              מדריך עסקים וחדשות). אין אנו שומרים נתוני שימוש אישיים.
            </li>
          </ul>
        </div>
      </div>

      <div className={styles.section}>
        <h2 className={styles.sectionTitle}>שירותי צד שלישי</h2>
        <div className={styles.body}>
          <p>האפליקציה משתמשת בשירותי Firebase של Google (Realtime Database ו-Authentication).</p>
          <p>
            אין שימוש ב-AdMob, Analytics או שירותי פרסום אחרים שאוספים נתונים אישיים.
          </p>
          <p>
            מדיניות הפרטיות של Google: <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">policies.google.com/privacy</a>
          </p>
        </div>
      </div>

      <div className={styles.section}>
        <h2 className={styles.sectionTitle}>הרשאות</h2>
        <div className={styles.body}>
          <ul>
            <li><strong>אינטרנט:</strong> נדרש לטעינת נתוני האפליקציה מ-Firebase.</li>
            <li><strong>מיקום (אופציונלי):</strong> נדרש לפתיחת אפליקציית ניווט עם כתובת בית הכנסת הנבחר.</li>
          </ul>
          <p>האפליקציה אינה דורשת ואינה שומרת נתוני מיקום של המשתמש.</p>
        </div>
      </div>

      <div className={styles.section}>
        <h2 className={styles.sectionTitle}>אבטחת מידע</h2>
        <div className={styles.body}>
          <p>
            אנו משתמשים בכלי Firebase המובנים לאבטחת הנתונים. גישה לנתוני הניהול מוגבלת למפעילים מורשים בלבד.
            הנתונים הציבוריים (זמנים, שיעורים, חדשות) נגישים לכל משתמש ללא צורך בהתחברות.
          </p>
        </div>
      </div>

      <div className={styles.section}>
        <h2 className={styles.sectionTitle}>שינויים במדיניות</h2>
        <div className={styles.body}>
          <p>
            אנו עשויים לעדכן מדיניות פרטיות זו מעת לעת. נעדכן את תאריך "עודכן לאחרונה" בראש הדף בעת ביצוע שינויים.
          </p>
        </div>
      </div>

      <div className={styles.section}>
        <h2 className={styles.sectionTitle}>יצירת קשר</h2>
        <div className={styles.body}>
          <p>
            לכל שאלה בנושא הפרטיות ניתן לפנות אלינו בכתובת:{' '}
            <a href="mailto:yonibagi.app@gmail.com">yonibagi.app@gmail.com</a>
          </p>
        </div>
      </div>
    </div>
  );
}

export default PrivacyPage;
