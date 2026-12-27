export const environment = {
  production: false,
  firebase: {
    apiKey: 'AIzaSyD5qAoWkswPNNt8UzHiivKlWoXRqBW0UxQ',
    authDomain: 'ajdve-40442.firebaseapp.com',
    projectId: 'ajdve-40442',
    storageBucket: 'ajdve-40442.firebasestorage.app',
    messagingSenderId: '888613257466',
    appId: '1:888613257466:web:8f72575dfc3b4b91c34943',
    measurementId: 'G-VDPPM02MLH',
  },
  adminUids: ['KhKBaepwv6ZZji24LO3JJqQK9kX2'] as string[],
  comptes: {
    UID_ADMIN: { nom: 'Admin', role: 'admin' },
    UID_TRESORIER_1: { nom: 'Trésorier 1', role: 'tresorier' },
    UID_TRESORIER_2: { nom: 'Trésorier 2', role: 'tresorier' },
    UID_PRESIDENT: { nom: 'Président', role: 'president' },
    UID_SECRETARIAT: { nom: 'Secrétariat', role: 'secretariat' },
  } as Record<string, { nom: string; role: 'admin' | 'tresorier' | 'president' | 'secretariat' }>,
};
