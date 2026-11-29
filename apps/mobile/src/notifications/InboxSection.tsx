import type { ApiProposal } from "@cosignly/shared";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { Bell, ChevronRight } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import type { ApiSession } from "@/api/session";
import { Banner, Button, Card, Icon, StatusBadge, Text } from "@/components";
import { timeAgo } from "@/lib/time";
import { useRemoteData } from "@/lib/useRemoteData";
import { loadInbox } from "@/proposals/inbox";
import { SignerErrorBanner, SignerKeyError } from "@/signer";
import { minTouchTarget, space } from "@/theme";
import { vaultTitle } from "@/vaults/names";

import { useNotifications } from "./NotificationsProvider";

/**
 * Home's top section: payments waiting for approval in any of the signer's
 * vaults, or the card that turns notifications on.
 */
export function InboxSection({
  vaultIds,
  names,
}: {
  vaultIds: readonly string[];
  names: Readonly<Record<string, string>>;
}) {
  const { session, permission, registered } = useNotifications();

  if (!session) return <EnableCard />;
  return (
    <>
      {permission === "denied" ? (
        <Banner
          tone="warning"
          title="Notifications are off"
          message="You won't hear about payments that need you. Turn notifications on for Cosignly in your phone's settings."
        />
      ) : null}
      {permission === "granted" && !registered ? <EnableCard compact /> : null}
      <Inbox session={session} vaultIds={vaultIds} names={names} />
    </>
  );
}

function Inbox({
  session,
  vaultIds,
  names,
}: {
  session: ApiSession;
  vaultIds: readonly string[];
  names: Readonly<Record<string, string>>;
}) {
  // Reload only when the session or the vault list really changes, not on every render.
  const { token, signer, expiresAt } = session;
  const key = vaultIds.join(",");
  const load = useCallback(
    (signal: AbortSignal) =>
      loadInbox({ token, signer, expiresAt }, key ? key.split(",") : [], signal),
    [token, signer, expiresAt, key],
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

function EnableCard({ compact = false }: { compact?: boolean }) {
  const { enable, permission } = useNotifications();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [signerError, setSignerError] = useState<SignerKeyError | null>(null);

  const turnOn = async () => {
    setBusy(true);
    setMessage(null);
    setSignerError(null);
    try {
      const result = await enable();
      if (result === "denied") {
        setMessage(
          "Notifications are off for Cosignly. You can turn them on in your phone's settings.",
        );
      } else if (result === "failed") {
        setMessage("Couldn't reach Cosignly. Check your connection and try again.");
      }
    } catch (e) {
      if (e instanceof SignerKeyError) setSignerError(e);
      else setMessage("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <View style={styles.row}>
        <Icon icon={Bell} color="primary" size="md" />
        <View style={styles.rowText}>
          <Text variant="bodyStrong">Get notified when a payment needs you</Text>
          {compact ? null : (
            <Text variant="callout" color="textMuted">
              Your co-signers' proposals show up here, and you get a notification for each one and
              when a payment is sent. Cosignly's server only learns your public address.
            </Text>
          )}
        </View>
      </View>
      {signerError ? <SignerErrorBanner error={signerError} /> : null}
      {message ? <Banner tone="warning" title="Not turned on" message={message} /> : null}
      {permission === "denied" ? (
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
