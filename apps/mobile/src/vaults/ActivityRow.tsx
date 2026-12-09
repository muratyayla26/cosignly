import { explorerTransactionUrl, type ActivityKind, type VaultActivity } from "@cosignly/shared";
import * as Linking from "expo-linking";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CircleDot,
  ExternalLink,
  KeyRound,
  Plus,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";

import { Icon, Text } from "@/components";
import { network } from "@/lib/stellar";
import { timeAgo } from "@/lib/time";
import { minTouchTarget, space, type ColorToken } from "@/theme";

const activityIcon: Record<ActivityKind, { icon: LucideIcon; color: ColorToken }> = {
  received: { icon: ArrowDownLeft, color: "success" },
  sent: { icon: ArrowUpRight, color: "text" },
  created: { icon: Plus, color: "primary" },
  "asset-added": { icon: Plus, color: "primary" },
  "asset-removed": { icon: CircleDot, color: "textMuted" },
  "signers-changed": { icon: KeyRound, color: "primary" },
  "rules-changed": { icon: ShieldCheck, color: "primary" },
  merged: { icon: ArrowUpRight, color: "warning" },
  other: { icon: CircleDot, color: "warning" },
};

/** One line of a vault's history; opens the transaction on stellar.expert. */
export function ActivityRow({ item, me }: { item: VaultActivity; me: string | null }) {
  const { icon, color } = activityIcon[item.kind];
  const who =
    item.counterparty === undefined
      ? null
      : item.counterparty === me
        ? "You"
        : `${item.counterparty.slice(0, 4)}…${item.counterparty.slice(-4)}`;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${item.title}${who ? `, ${who}` : ""}, ${timeAgo(item.createdAt)}`}
      accessibilityHint="Opens the transaction on stellar.expert"
      onPress={() => void Linking.openURL(explorerTransactionUrl(network, item.transactionHash))}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
    >
      <Icon icon={icon} color={color} />
      <View style={styles.text}>
        <Text variant="body">{item.title}</Text>
        <Text variant="caption" color="textMuted">
          {[who, timeAgo(item.createdAt)].filter(Boolean).join(" · ")}
        </Text>
      </View>
      <Icon icon={ExternalLink} color="textMuted" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    minHeight: minTouchTarget,
  },
  text: { flex: 1, gap: 2 },
});
