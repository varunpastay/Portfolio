/* ============================================================
   FIREBASE CONFIG — fill this in from your own Firebase project.
   Console → Project settings → General → Your apps → SDK setup.
   These values identify your project; they are not secret and
   are safe to ship in client-side code (Firestore security rules
   are what actually protect the data).
   ============================================================ */
export const firebaseConfig = {
  apiKey: "AIzaSyDkzyc7sx4aoOAHbtro6qBzX4KNS-4rfNo",
  authDomain: "portfolio-13af5.firebaseapp.com",
  projectId: "portfolio-13af5",
  storageBucket: "portfolio-13af5.firebasestorage.app",
  messagingSenderId: "1011309995892",
  appId: "1:1011309995892:web:addc69360caeb9cbaf6e21",
};

// The only email allowed to sign in to admin.html and approve/deny requests.
export const ADMIN_EMAIL = "varunvarunpastay@gmail.com";

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
