import type { ApiProposal } from "@cosignly/shared";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { Bell, BellOff, ChevronRight, X } from "lucide-react-native";
import { useCallback } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import type { ApiSession } from "@/api/session";
import { Banner, Button, Card, Icon, StatusBadge, Text } from "@/components";
import { timeAgo } from "@/lib/time";
import { useRemoteData } from "@/lib/useRemoteData";
import { loadInbox } from "@/proposals/inbox";
import { SignerErrorBanner } from "@/signer";
import { minTouchTarget, space } from "@/theme";
import { vaultTitle } from "@/vaults/names";

import { useNotifications } from "./NotificationsProvider";
import { useTurnOn } from "./useTurnOn";

/**
 * Home's top section: payments waiting for approval in any of the signer's
 * vaults, and a closable card while notifications aren't on.
 */
export function InboxSection({
  vaultIds,
  names,
  refreshKey = 0,
}: {
  vaultIds: readonly string[];
  names: Readonly<Record<string, string>>;
  /** Changes when Home is refreshed or regains focus, to reload the list. */
  refreshKey?: number;
}) {
  const { session, registered, optedOut, cardDismissed, received } = useNotifications();
  // Turned off in Settings on purpose: don't ask again here.
  const showCard = !registered && !optedOut && !cardDismissed;
  return (
    <>
      {showCard ? <NotificationsCard /> : null}
      {session ? (
        <Inbox
          session={session}
          vaultIds={vaultIds}
          names={names}
          // A "Payment sent" or "Approval needed" changes what's waiting.
          reloadKey={`${refreshKey}:${received}`}
        />
      ) : null}
    </>
  );
}

function Inbox({
  session,
  vaultIds,
  names,
  reloadKey,
}: {
  session: ApiSession;
  vaultIds: readonly string[];
  names: Readonly<Record<string, string>>;
  reloadKey: string;
}) {
  // Reload when the session, the vault list or `reloadKey` changes, not on every render.
  // (A new `load` reloads and keeps showing the last list meanwhile.)
  const { token, signer, expiresAt } = session;
  const key = vaultIds.join(",");
  const load = useCallback(
    (signal: AbortSignal) =>
      loadInbox({ token, signer, expiresAt }, key ? key.split(",") : [], signal),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reloadKey only triggers a reload
    [token, signer, expiresAt, key, reloadKey],
  );
  const inbox = useRemoteData(load);
  if (inbox.state.kind !== "ready" || inbox.state.data.length === 0) return null;

  return (
    <View style={styles.section}>
      <Text variant="heading" accessibilityRole="header">
        Waiting for approval
      </Text>
      {inbox.state.data.map((p) => (
        <ProposalRow key={p.hash} proposal={p} vaultName={vaultTitle(p.vaultId, names)} />
      ))}
    </View>
  );
}

function ProposalRow({ proposal, vaultName }: { proposal: ApiProposal; vaultName: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${proposal.title}, ${vaultName}. Open to review.`}
      onPress={() => router.push({ pathname: "/proposal/[hash]", params: { hash: proposal.hash } })}
    >
      <Card>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text variant="bodyStrong">{proposal.title}</Text>
            <Text variant="caption" color="textMuted">
              {vaultName} · proposed {timeAgo(new Date(proposal.createdAt * 1000))}
            </Text>
          </View>
          <StatusBadge status={proposal.status === "submitted" ? "ready" : "pending"} />
          <Icon icon={ChevronRight} color="textMuted" size="sm" />
        </View>
      </Card>
    </Pressable>
  );
}

function NotificationsCard() {
  const { permission, dismissCard } = useNotifications();
  const { busy, message, signerError, turnOn } = useTurnOn();
  const blocked = permission === "denied";

  return (
    <Card>
      <View style={styles.row}>
        <Icon icon={blocked ? BellOff : Bell} color="primary" size="md" />
        <View style={styles.rowText}>
          <Text variant="bodyStrong">
            {blocked ? "Notifications are off" : "Get notified when a payment needs you"}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          accessibilityHint="You can turn notifications on later in Settings."
          hitSlop={space.sm}
          onPress={dismissCard}
        >
          <Icon icon={X} color="textMuted" size="sm" />
        </Pressable>
      </View>
      <Text variant="callout" color="textMuted">
        {blocked
          ? "You won't hear about payments that need you. Turn notifications on for Cosignly in your phone's settings."
          : "Get a notification for each payment your co-signers propose and when one is sent. Cosignly's server only learns your public address."}
      </Text>
      {signerError ? <SignerErrorBanner error={signerError} /> : null}
      {message ? <Banner tone="warning" title="Not turned on" message={message} /> : null}
      {blocked ? (
        <Button
          label="Open phone settings"
          variant="secondary"
          fullWidth
          onPress={() => void Linking.openSettings()}
        />
      ) : (
        <Button
          label="Turn on notifications"
          icon={Bell}
          fullWidth
          loading={busy}
          onPress={() => void turnOn()}
        />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.sm },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouchTarget },
  rowText: { flex: 1, gap: space.xxs },
});
