// firebase.ts
import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  initializeAuth,
  browserLocalPersistence,
  indexedDBLocalPersistence,
  GoogleAuthProvider, 
  FacebookAuthProvider, 
  signInWithPopup, 
  signOut, 
  RecaptchaVerifier, 
  signInWithPhoneNumber, 
  setPersistence, 
  browserSessionPersistence, 
  ConfirmationResult,
  browserPopupRedirectResolver,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile
} from 'firebase/auth';
import { initializeFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseAppletConfig from './firebase-applet-config.json';

// Use the provisioned config directly.
const firebaseConfig = {
  ...firebaseAppletConfig
};

const app = initializeApp(firebaseConfig);

// CRITICAL: Initialize Auth with explicit persistence and resolver for iframe support
export const auth = initializeAuth(app, {
  persistence: [browserLocalPersistence, indexedDBLocalPersistence],
  popupRedirectResolver: browserPopupRedirectResolver
});

// Extract firestoreDatabaseId from the configuration safely
const firestoreDbId = 
  firebaseAppletConfig.firestoreDatabaseId || 
  (firebaseAppletConfig as any).default?.firestoreDatabaseId || 
  (firebaseConfig as any).firestoreDatabaseId || 
  '(default)';

console.log("Firestore initialization: Using database ID", firestoreDbId);

// CRITICAL: Initialize Firestore with forced longPolling and disabled fetch streams 
// to ensure connectivity in locked-down or proxied environments like iframes.
export const db = initializeFirestore(app, {
  experimentalForceLongPolling: true,
  experimentalAutoDetectLongPolling: false,
  useFetchStreams: false,
  ignoreUndefinedProperties: true
} as any, firestoreDbId);

// Validate connection to Firestore on startup
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

// Recaptcha and Other Providers
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
export const facebookProvider = new FacebookAuthProvider();

export const signUpWithEmail = async (email: string, pass: string, name: string) => {
  const result = await createUserWithEmailAndPassword(auth, email, pass);
  if (result.user) {
    await updateProfile(result.user, { displayName: name });
  }
  return result.user;
};

export const signInWithEmail = async (email: string, pass: string) => {
  const result = await signInWithEmailAndPassword(auth, email, pass);
  return result.user;
};

let isGoogleSignInPending = false;

export const signInWithGoogle = async () => {
  if (isGoogleSignInPending) {
    console.warn("Ignoring repeating signInWithGoogle requests. One is already pending.");
    throw { code: 'auth/cancelled-popup-request', message: 'Popup request already pending' };
  }
  
  isGoogleSignInPending = true;
  console.log("Google Sign-In sequence initiated via signInWithPopup");
  try {
    // Explicitly use the resolver in the call for better iframe support
    const result = await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
    console.log("Google Sign-In success!");
    return result.user;
  } catch (error: any) {
    console.error("Google Sign-In failure caught in firebase.ts. Complete Error Object:", error);
    
    // Check if running in iframe
    const isInIframe = window.self !== window.top;
    
    if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') {
      console.error("Google Sign-In: Popup closed by user or cancelled.");
      if (isInIframe) {
        console.error("Note: This often fails in iframes. Please try 'Open in New Tab' to sign in.");
      }
    } else if (error.code === 'auth/popup-blocked') {
      console.error("Google Sign-In: Popup was blocked by the browser. Please allow popups for this site.");
    } else if (error.code === 'auth/network-request-failed' || error.code === 'auth/internal-error') {
      console.error("Google Sign-In: Network or internal error. This is often caused by iframe cross-origin restrictions. Please try 'Open in New Tab' to sign in.");
    } else {
      console.error("Google Sign-In Error details:", error);
    }
    throw error;
  } finally {
    isGoogleSignInPending = false;
  }
};

let isFacebookSignInPending = false;

export const signInWithFacebook = async () => {
  if (isFacebookSignInPending) {
    console.warn("Ignoring repeating signInWithFacebook requests. One is already pending.");
    throw { code: 'auth/cancelled-popup-request', message: 'Popup request already pending' };
  }
  
  isFacebookSignInPending = true;
  try {
    // Explicitly use the resolver in the call for better iframe support
    const result = await signInWithPopup(auth, facebookProvider, browserPopupRedirectResolver);
    return result.user;
  } catch (error: any) {
    if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') {
       console.error("Facebook Sign-In: Popup closed by user or cancelled.");
    } else if (error.code === 'auth/popup-blocked') {
       console.error("Facebook Sign-In: Popup blocked by browser.");
    } else {
      console.error("Facebook Sign-In Error Details:", {
        code: error.code,
        message: error.message,
        customData: error.customData
      });
    }
    throw error;
  } finally {
    isFacebookSignInPending = false;
  }
};

export const setupRecaptcha = (containerId: string) => {
  if ((window as any).recaptchaVerifier) {
    try {
      (window as any).recaptchaVerifier.clear();
    } catch (e) {
      console.warn("Error clearing old recaptcha verifier", e);
    }
    (window as any).recaptchaVerifier = null;
  }

  const container = document.getElementById(containerId);
  if (container) {
    container.innerHTML = '';
  }

  (window as any).recaptchaVerifier = new RecaptchaVerifier(auth, containerId, {
    'size': 'invisible',
    'callback': () => {
      // reCAPTCHA solved
    }
  });
  return (window as any).recaptchaVerifier;
};

export const signInWithPhone = async (phoneNumber: string, appVerifier: any): Promise<ConfirmationResult> => {
  try {
    const confirmationResult = await signInWithPhoneNumber(auth, phoneNumber, appVerifier);
    return confirmationResult;
  } catch (error) {
    console.error("Phone Sign-In Error", error);
    throw error;
  }
};

export const logOut = async () => {
  try {
    await signOut(auth);
  } catch (error) {
    console.error("Logout Error", error);
    throw error;
  }
};
