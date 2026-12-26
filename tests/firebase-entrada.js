export { initializeApp } from 'firebase/app';
export { getAuth, onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signOut, connectAuthEmulator, signInWithCredential } from 'firebase/auth';
export { getFirestore, connectFirestoreEmulator, collection, doc, setDoc, getDoc, getDocs, query, where, orderBy, limit, startAfter, serverTimestamp, Timestamp } from 'firebase/firestore/lite';
