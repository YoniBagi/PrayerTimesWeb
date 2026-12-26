import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, getAuth, setPersistence } from 'firebase/auth';
import { getDatabase } from 'firebase/database';

const firebaseConfig = {
  // These values are from the shared Firebase project (timesprayersdb).
  // The API key is a client-side identifier — it is intentionally public
  // (Firebase restricts access via Security Rules, not by hiding the key).
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyBdg-tzj4x6O15ZuQsGoYcuCyh-p5MbiXI',
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL || 'https://timesprayersdb.firebaseio.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'timesprayersdb',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'timesprayersdb.firebaseapp.com',
  storageBucket: 'timesprayersdb.firebasestorage.app',
  messagingSenderId: '910950546248',
  ...(import.meta.env.VITE_FIREBASE_APP_ID ? { appId: import.meta.env.VITE_FIREBASE_APP_ID } : {}),
};

const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);
export const auth = getAuth(app);
auth.languageCode = 'he';

// Signed-in users stay signed in after the browser closes, matching Android.
void setPersistence(auth, browserLocalPersistence);
