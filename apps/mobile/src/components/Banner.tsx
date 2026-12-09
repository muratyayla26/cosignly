import {
  CircleAlert,
  CircleCheck,
  Info,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import { iconSize, radius, space, useTheme, type ColorToken } from "@/theme";

import { Button } from "./Button";
import { Icon } from "./Icon";
import { Text } from "./Text";

export type BannerTone = "info" | "success" | "warning" | "danger";

const toneStyle: Record<BannerTone, { fg: ColorToken; bg: ColorToken; icon: LucideIcon }> = {
  info: { fg: "primary", bg: "primaryTint", icon: Info },
  success: { fg: "success", bg: "successTint", icon: CircleCheck },
  warning: { fg: "warning", bg: "warningTint", icon: TriangleAlert },
  danger: { fg: "danger", bg: "dangerTint", icon: CircleAlert },
};

export interface BannerProps {
  tone: BannerTone;
  title: string;
  message?: string;
  /** A way forward, e.g. "Try again". Kept outside the grouped text so screen readers can focus it. */
  action?: { label: string; onPress: () => void; icon?: LucideIcon };
}

/** Inline message. Meaning is carried by icon + title, never by color alone. */
export function Banner({ tone, title, message, action }: BannerProps) {
  const { colors } = useTheme();
  const t = toneStyle[tone];
  return (
    <View style={[styles.banner, { backgroundColor: colors[t.bg] }]}>
      <View
        accessible
        accessibilityRole={tone === "danger" || tone === "warning" ? "alert" : "summary"}
        style={styles.row}
      >
        <Icon icon={t.icon} color={t.fg} />
        <View style={styles.text}>
          <Text variant="bodyStrong" color={t.fg}>
            {title}
          </Text>
          {message ? (
            <Text variant="callout" color="text">
              {message}
            </Text>
          ) : null}
        </View>
      </View>
      {action ? (
        <View style={styles.action}>
          <Button
            label={action.label}
            variant="secondary"
            onPress={action.onPress}
            {...(action.icon ? { icon: action.icon } : {})}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { gap: space.sm, padding: space.md, borderRadius: radius.md },
  row: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  text: { flex: 1, gap: space.xxs },
  // Lines the button up with the text, past the icon.
  action: { paddingLeft: iconSize.sm + space.sm },
});
