import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * Adds what can't live in app.json: Firebase's `google-services.json` (Android
 * push) is kept out of the public repo. Locally it is `apps/mobile/google-services.json`
 * (gitignored); on EAS Build it comes from the file environment variable
 * `GOOGLE_SERVICES_JSON`.
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  android: {
    ...config.android,
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? "./google-services.json",
  },
});
