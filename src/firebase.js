import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyC0qPnyeICshlkLWhsa-Lh4edOALqtTGQU",
  authDomain: "edutest-ai-ca2d3.firebaseapp.com",
  projectId: "edutest-ai-ca2d3",
  storageBucket: "edutest-ai-ca2d3.firebasestorage.app",
  messagingSenderId: "857028317147",
  appId: "1:857028317147:web:f2ebacea22f085d461a1fe",
  measurementId: "G-MMYYZFDTS4"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const appId = "edutest-ai-ca2d3";

export const ensureAuth = async () => {
  if (typeof auth.authStateReady === "function") await auth.authStateReady();
  if (!auth.currentUser) {
    await signInAnonymously(auth);
  }
  return auth.currentUser;
};
