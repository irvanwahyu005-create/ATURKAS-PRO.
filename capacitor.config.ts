import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.servisnota.aturkas',
  appName: 'AturKas & ServisNota',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
