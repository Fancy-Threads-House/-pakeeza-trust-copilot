/* Pakeeza Trust Copilot — public Firebase Web SDK configuration.
 *
 * These values identify the Firebase project to the client SDK and are public
 * by design. They are NOT secrets:
 *   - the Firebase Web API key is a project identifier, protected by the
 *     API-key referrer + API-target restrictions configured in Google Cloud;
 *   - App Check (reCAPTCHA Enterprise) attests browser requests;
 *   - AI calls go through Firebase AI Logic with one-time App Check tokens.
 *
 * No Gemini API key, service-account key, OAuth token or private key belongs in
 * client code. The client only uses Firebase services that allow it:
 *   - App Check (reCAPTCHA Enterprise site key is public)
 *   - Firebase AI Logic -> Gemini Developer API (gemini-3.5-flash-lite)
 *   - Firestore public read-only snapshot at pakeeza_copilot/public_status
 *
 * The Node server (server.mjs) and AI Studio app remain alternative AI routes.
 */
window.PAKEEZA_FIREBASE = {
  sdkVersion: "13.5.1",
  hostingUrl: "https://the-lord-sea.web.app/",
  config: {
    projectId: "the-lord-sea",
    appId: "1:274550704572:web:e1c1fedc02ce4e03b9c3b9",
    apiKey: "AIzaSyCeauooZ81JrKcDyQUPOwlJH-vrJRmUcks",
    authDomain: "the-lord-sea.firebaseapp.com",
    databaseURL: "https://the-lord-sea-default-rtdb.asia-southeast1.firebasedatabase.app",
    storageBucket: "the-lord-sea.firebasestorage.app",
    messagingSenderId: "274550704572",
    measurementId: "G-Z0LKBXF7N8",
  },
  appCheck: {
    provider: "recaptcha-enterprise",
    siteKey: "6LcM_Y8tAAAAAO_jyb8ir50RLcxr-hwf2GiwatTE",
  },
  ai: {
    backend: "googleai",
    model: "gemini-3.5-flash-lite",
  },
  statusDoc: {
    collection: "pakeeza_copilot",
    id: "public_status",
  },
};
