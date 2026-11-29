import * as Linking from "expo-linking";
import { useState } from "react";
import { StyleSheet, Switch, View } from "react-native";

import { Banner, Button, Card, Text } from "@/components";
import { SignerErrorBanner } from "@/signer";
import { minTouchTarget, space, useTheme } from "@/theme";

import { useNotifications } from "./NotificationsProvider";
import { useTurnOn } from "./useTurnOn";

/**
 * Settings → Notifications. The switch is on when this phone is registered.
 * Off unregisters it (it stays off until turned back on). When the phone's own
 * settings block notifications, the switch leads there instead.
 */
export function NotificationsSetting() {
  const { colors } = useTheme();
  const { permission, registered, disable } = useNotifications();
  const { busy, message, signerError, turnOn } = useTurnOn();
  const [turningOff, setTurningOff] = useState(false);
  const blocked = permission === "denied";
  const on = registered && !blocked;

  const turnOff = async () => {
    setTurningOff(true);
    try {
      await disable();
    } finally {
      setTurningOff(false);
    }
  };

  const onChange = (next: boolean) => {
    if (!next) void turnOff();
    else if (blocked) void Linking.openSettings();
    else void turnOn();
  };

  return (
    <Card>
      <View style={styles.row}>
        <View style={styles.text}>
          <Text variant="bodyStrong">Payment notifications</Text>
          <Text variant="caption" color="textMuted">
            {on
              ? "You're notified when a payment needs your approval and when it's sent."
              : "You won't be notified about payments that need you."}
          </Text>
        </View>
        <Switch
          accessibilityLabel="Payment notifications"
          value={on}
          disabled={busy || turningOff}
          onValueChange={onChange}
          trackColor={{ false: colors.borderStrong, true: colors.primary }}
          ios_backgroundColor={colors.borderStrong}
        />
      </View>
      {blocked ? (
        <>
          <Text variant="callout" color="textMuted">
            Notifications are turned off for Cosignly in your phone's settings.
          </Text>
          <Button
            label="Open phone settings"
            variant="secondary"
            fullWidth
            onPress={() => void Linking.openSettings()}
          />
        </>
      ) : null}
      {signerError ? <SignerErrorBanner error={signerError} /> : null}
      {message ? <Banner tone="warning" title="Not turned on" message={message} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouchTarget },
  text: { flex: 1, gap: space.xxs },
});
