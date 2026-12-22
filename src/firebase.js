import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import {
  initializeAuth,
  getAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  updateProfile,
  setPersistence,
} from 'firebase/auth';

// Remplace uniquement ce bloc firebaseConfig par celui de ton ancien firebase.js
const firebaseConfig = {
  apiKey: 'COLLE_TON_API_KEY',
  authDomain: 'COLLE_TON_AUTH_DOMAIN',
  projectId: 'COLLE_TON_PROJECT_ID',
  storageBucket: 'COLLE_TON_STORAGE_BUCKET',
  messagingSenderId: 'COLLE_TON_MESSAGING_SENDER_ID',
  appId: 'COLLE_TON_APP_ID',
};

const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.projectId &&
  !firebaseConfig.apiKey.startsWith('COLLE_')
);

let app = null;
let auth = null;
let db = null;

if (isFirebaseConfigured) {
  app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  db = getFirestore(app);

  // Priorité à IndexedDB (plus fiable sur iPhone / écran d'accueil), repli sur localStorage
  try {
    auth = initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
    });
  } catch {
    auth = getAuth(app);
  }
}

export {
  isFirebaseConfigured,
  auth,
  db,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  updateProfile,
  setPersistence,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
};
