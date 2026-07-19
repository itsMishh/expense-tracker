export const AppConfig = {
  features: {
    auth: false,
    encryptedStorage: false,
    csvImport: false,
    csvExport: false,
    pwa: false,
    darkMode: true,
    undoLastEntry: true,
    spendingPulse: true,
  },

  storage: {
    adapter: 'localStorage' as 'localStorage' | 'indexedDB' | 'api',
    apiBaseUrl: '',
  },

  app: {
    name: "Misha's Expense Calculator",
    version: '0.1.0',
  },
} as const;
