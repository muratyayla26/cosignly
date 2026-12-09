import type { VaultActivity } from "@cosignly/shared";
import { Stack, useLocalSearchParams } from "expo-router";
import { RotateCw } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from "react-native";

import { Banner, Button, Text } from "@/components";
import { horizon } from "@/lib/stellar";
import { useSigner } from "@/signer";
import { screenPadding, space, useTheme } from "@/theme";
import { ActivityRow } from "@/vaults/ActivityRow";
import { useVaultNames, vaultTitle } from "@/vaults/names";

const PAGE_SIZE = 25;
const TIMEOUT_MS = 15_000;

type History =
  | { kind: "loading" }
  | { kind: "error" }
  | {
      kind: "ready";
      items: VaultActivity[];
      /** Where the next, older page starts; absent when everything is loaded. */
      cursor?: string;
      more: "idle" | "loading" | "error";
    };

/** Loads one page with a timeout; throws on failure. */
async function loadPage(vaultId: string, cursor?: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await horizon.getActivityPage(vaultId, {
      limit: PAGE_SIZE,
      signal: controller.signal,
      ...(cursor ? { cursor } : {}),
    });
  } finally {
    clearTimeout(timer);
  }
}

/** A vault's full history, newest first, loaded a page at a time. */
export default function HistoryScreen() {
  const { vaultId } = useLocalSearchParams<{ vaultId: string }>();
  const { colors } = useTheme();
  const { names } = useVaultNames();
  const { state: signer } = useSigner();
  const me = signer.status === "ready" ? signer.publicKey : null;
  const [history, setHistory] = useState<History>({ kind: "loading" });
  const [refreshing, setRefreshing] = useState(false);
  // Ignores a page that arrives after a newer reload started.
  const generation = useRef(0);

  /** Loads the newest page; resolves to the state update to apply. */
  const loadFirst = useCallback(async (): Promise<(prev: History) => History> => {
    const id = ++generation.current;
    try {
      const page = await loadPage(vaultId);
      return (prev) =>
        id !== generation.current
          ? prev
          : {
              kind: "ready",
              items: page.items,
              ...(page.cursor ? { cursor: page.cursor } : {}),
              more: "idle",
            };
    } catch {
      // A failed refresh keeps what is already on screen.
      return (prev) =>
        id !== generation.current || prev.kind === "ready" ? prev : { kind: "error" };
    }
  }, [vaultId]);

  useEffect(() => {
    void loadFirst().then(setHistory);
  }, [loadFirst]);

  const refresh = async () => {
    setRefreshing(true);
    setHistory(await loadFirst());
    setRefreshing(false);
  };

  const retry = async () => {
    setHistory({ kind: "loading" });
    setHistory(await loadFirst());
  };

  const loadMore = async () => {
    if (history.kind !== "ready" || !history.cursor || history.more === "loading") return;
    const id = generation.current;
    const { cursor } = history;
    setHistory({ ...history, more: "loading" });
    try {
      const page = await loadPage(vaultId, cursor);
      if (id !== generation.current) return;
      setHistory((prev) =>
        prev.kind === "ready"
          ? {
              kind: "ready",
              items: [...prev.items, ...page.items],
              ...(page.cursor ? { cursor: page.cursor } : {}),
              more: "idle",
            }
          : prev,
      );
    } catch {
      if (id !== generation.current) return;
      setHistory((prev) => (prev.kind === "ready" ? { ...prev, more: "error" } : prev));
    }
  };

  const title = vaultTitle(vaultId, names);

  return (
    <>
      <Stack.Screen options={{ title: "Activity" }} />
      <FlatList
        data={history.kind === "ready" ? history.items : []}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <ActivityRow item={item} me={me} />}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.primary}
          />
        }
        // Loads older pages while scrolling; the button below does the same for screen readers.
        onEndReached={() => {
          if (history.kind === "ready" && history.more === "idle") void loadMore();
        }}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text variant="caption" color="textMuted">
              {title}
            </Text>
            {history.kind === "loading" ? <ActivityIndicator color={colors.primary} /> : null}
            {history.kind === "error" ? (
              <Banner
                tone="warning"
                title="Couldn't load the activity"
                message="Check your connection and try again."
                action={{ label: "Try again", icon: RotateCw, onPress: () => void retry() }}
              />
            ) : null}
            {history.kind === "ready" && history.items.length === 0 ? (
              <Text variant="body" color="textMuted">
                No activity yet. Payments in and out of this vault, and changes to its signers, show
                up here.
              </Text>
            ) : null}
          </View>
        }
        ListFooterComponent={
          history.kind === "ready" && history.items.length > 0 ? (
            <View style={styles.footer}>
              {history.more === "error" ? (
                <Banner
                  tone="warning"
                  title="Couldn't load older activity"
                  action={{ label: "Try again", icon: RotateCw, onPress: () => void loadMore() }}
                />
              ) : history.cursor ? (
                <Button
                  label="Load older activity"
                  variant="ghost"
                  loading={history.more === "loading"}
                  onPress={() => void loadMore()}
                />
              ) : (
                <Text variant="caption" color="textMuted" align="center">
                  That&apos;s everything since this vault was created.
                </Text>
              )}
            </View>
          ) : undefined
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: screenPadding, gap: space.xs, paddingBottom: space.huge },
  header: { gap: space.md, marginBottom: space.xs },
  footer: { alignItems: "center", paddingTop: space.md },
});
