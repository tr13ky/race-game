// The shared puzzle database. null = not set up yet: players can still build and test puzzles.
// To switch sharing on, follow database/README.md and replace null with the web app config from the Firebase console:
//   export const FIREBASE_CONFIG = { apiKey: '...', authDomain: '...', projectId: '...', appId: '...' }
// These values are public by design (every web page using Firebase ships them). database/firestore.rules is what protects the data.
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAcA-6WO33BQ5ByarSzXiMXcR5GneYYWHg',
  authDomain: 'race-5a99e.firebaseapp.com',
  projectId: 'race-5a99e',
  appId: '1:93630022811:web:f3268d82f2f8bc0e45323e',
}
