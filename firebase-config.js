import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyAFacHS940Fx-jVSx8ovzjxhT7oTc5_I6U",
    authDomain: "donate-platform-a68d5.firebaseapp.com",
    projectId: "donate-platform-a68d5",
    storageBucket: "donate-platform-a68d5.firebasestorage.app",
    messagingSenderId: "389942243608",
    appId: "1:389942243608:web:cb7669ba23e88e88ffee6d",
    measurementId: "G-8WMWZCTC72"
  };

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);