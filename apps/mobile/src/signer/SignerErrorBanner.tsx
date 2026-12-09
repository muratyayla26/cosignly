import * as Linking from "expo-linking";
import { router } from "expo-router";
import { Settings } from "lucide-react-native";

import { Banner, Text } from "@/components";

import { signerKeyErrorMessage, type SignerKeyError } from "./keyStore";

/**
 * Shows a signer key error in plain language, with a way forward where there is
 * one: a locked key is replaced from Settings, missing biometrics are set up in
 * the phone's settings. Adds the native reason in dev builds.
 */
export function SignerErrorBanner({
  error,
  inSettings = false,
}: {
  error: SignerKeyError;
  /** Shown on the Settings screen, which already has the "Remove key" button. */
  inSettings?: boolean;
}) {
  const action =
    error.kind === "invalidated" && !inSettings
      ? { label: "Open Settings", icon: Settings, onPress: () => router.push("/settings") }
      : error.kind === "biometrics-unavailable"
        ? {
            label: "Open phone settings",
            icon: Settings,
            onPress: () => void Linking.openSettings(),
          }
        : undefined;
  return (
    <>
      <Banner
        tone={error.kind === "cancelled" ? "info" : "danger"}
        {...signerKeyErrorMessage(error.kind)}
        {...(action ? { action } : {})}
      />
      {__DEV__ && error.detail ? (
        <Text variant="caption" color="textMuted">
          Details (dev only): {error.detail}
        </Text>
      ) : null}
    </>
  );
}
