/**
 * Capacitor configuration for compiling Strada Horizon: Apex Edition into an Android .aab
 * without breaking standard web Vite builds.
 * Run: npm install @capacitor/core @capacitor/cli @capacitor/android && npx cap add android
 */
const config = {
  appId: 'com.stradahorizon.apex',
  appName: 'Strada Horizon',
  webDir: 'dist',
  backgroundColor: '#090b10',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
    backgroundColor: '#090b10',
  },
  plugins: {
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK',
      backgroundColor: '#090b10',
    },
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#090b10',
      showSpinner: false,
    },
  },
};

export default config;
