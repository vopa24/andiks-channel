// Paste your Firebase web app config here (Firebase console > Project settings > Your apps > Web app).
// While apiKey is empty, the app runs in DEMO MODE: data is saved only on this device.
export const firebaseConfig = {
  apiKey: "AIzaSyC_fGd-22WmsVjdxmktuHG5bwuoqJd3ULk",
  authDomain: "andiks-channel.firebaseapp.com",
  projectId: "andiks-channel",
  storageBucket: "andiks-channel.firebasestorage.app",
  messagingSenderId: "934942482670",
  appId: "1:934942482670:web:cb7e21e03ea3764ed813ff"
};

// Cafe details shown to students
export const CAFE = {
  name: "Andik Cafe",
  location: "Foyer UA1, Kolej 9 UTM",
  hours: "10AM – 10PM",
  timeZone: "Asia/Kuala_Lumpur"
};

// Demo mode staff password (only used when Firebase is not set up)
export const DEMO_PASSWORD = "andik123";

// Sprint 2 (owner feedback, 4 Dec): delivery fee per order, paid by the customer
export const DELIVERY_FEE = 2; // RM
