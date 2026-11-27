import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.sayitscheduleit.app',
  appName: 'Say It, Schedule It',
  webDir: 'dist-mobile',
  plugins: {
    // Route fetch() through Android's native HTTP stack, so calls to Claude and Google aren't blocked by browser CORS rules.
    CapacitorHttp: { enabled: true },
    LocalNotifications: { smallIcon: 'ic_stat_notify', iconColor: '#4F46E5' },
  },
  android: {
    adjustMarginsForEdgeToEdge: 'auto',
  },
};

export default config;
