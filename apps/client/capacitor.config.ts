import type { CapacitorConfig } from '@capacitor/cli';
const config: CapacitorConfig = {
  appId: 'app.absolutenotes.android',
  appName: 'AbsoluteNotes',
  webDir: 'dist',
  server: { androidScheme: 'https' },
};
export default config;
