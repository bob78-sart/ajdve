export const environment = {
  production: true,
  firebase: {
    apiKey: 'AIzaSyD5qAoWkswPNNt8UzHiivKlWoXRqBW0UxQ',
    authDomain: 'ajdve-40442.firebaseapp.com',
    projectId: 'ajdve-40442',
    storageBucket: 'ajdve-40442.firebasestorage.app',
    messagingSenderId: '888613257466',
    appId: '1:888613257466:web:8f72575dfc3b4b91c34943',
    measurementId: 'G-VDPPM02MLH',
  },
  // UID des administrateurs (visible dans Firebase > Authentication > Utilisateurs)
  adminUids: ['KhKBaepwv6ZZji24LO3JJqQK9kX2'] as string[],

  comptes: {
    KhKBaepwv6ZZji24LO3JJqQK9kX2: { nom: 'Admin', role: 'admin' },
    L2ldEj01J2ckTYRnBvHdDiu4IKc2: { nom: 'Trésorier 1', role: 'tresorier' },
    ABgsszzKWAMn7qpcu9tz1z3gQUh1: { nom: 'Trésorier 2', role: 'tresorier' },
    EQ4ZKUG9TKewJOJbbUiqR0HkCtQ2: { nom: 'Président', role: 'president' },
    vpjgjiuB3HcXUi9aWFEQEFpgzw92: { nom: 'Secrétariat', role: 'secretariat' },
  } as Record<string, { nom: string; role: 'admin' | 'tresorier' | 'president' | 'secretariat' }>,
};
