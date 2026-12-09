import {
  approvalProgress,
  availableToSend,
  buildPaymentProposal,
  checkPaymentDraft,
  decodeTransaction,
  formatAmount,
  isOpenPhase,
  refractorTxUrl,
  RefractorError,
  toVault,
  XLM,
  type AccountInfo,
  type DecodedTransaction,
  type PaymentDraft,
  type PaymentField,
} from "@cosignly/shared";
import * as Clipboard from "expo-clipboard";
import * as Linking from "expo-linking";
import { router, Stack, useLocalSearchParams } from "expo-router";
import {
  ArrowRight,
  ClipboardPaste,
  ExternalLink,
  Fingerprint,
  RotateCw,
} from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";

import {
  Banner,
  Button,
  Card,
  KeyboardAvoidingScreen,
  QuorumProgress,
  SegmentedControl,
  Text,
  TextField,
} from "@/components";
import { ApiRequestError } from "@/api/client";
import { indexProposal } from "@/api/proposals";
import { unlockWithSession } from "@/api/session";
import { coordinator, horizon, network, usdc } from "@/lib/stellar";
import { useNotifications } from "@/notifications";
import { loadDraftFrom } from "@/proposals/load";
import {
  loadVaultProposal,
  removeLocalProposal,
  saveLocalProposal,
  type VaultProposal,
} from "@/proposals/store";
import { biometricName, SignerErrorBanner, SignerKeyError, useSigner } from "@/signer";
import { screenPadding, space, useTheme } from "@/theme";
import { useVaultNames, vaultTitle } from "@/vaults/names";

type Phase =
  | { kind: "loading" }
  /** `retry`: a network error, worth trying again (not a missing vault or key). */
  | { kind: "unavailable"; message: string; retry?: boolean }
  | { kind: "blocked"; open: VaultProposal }
  | { kind: "form" }
  | { kind: "confirm"; summary: DecodedTransaction }
  | {
      kind: "done";
      hash: string;
      approvals: number;
      required: number;
      /** The Cosignly API indexed it, so the other signers are notified. */
      notified: boolean;
    }
  | {
      /** Another signer's proposal for the same vault was indexed first. */
      kind: "lost-race";
      theirs: string;
    };

const ASSETS = [
  { value: "XLM", label: "XLM" },
  { value: "USDC", label: "USDC" },
] as const;

const emptyDraft: PaymentDraft = { asset: "XLM", destination: "", amount: "", memo: "" };

/**
 * Propose a payment from a vault: fill in → review → sign with biometrics →
 * upload for approval. With `from=<hash>` ("Propose again") the form starts
 * with that closed proposal's payment, built on the vault's current state.
 */
export default function ProposePaymentScreen() {
  const { vaultId, from } = useLocalSearchParams<{ vaultId: string; from?: string }>();
  const { colors } = useTheme();
  const { state: signer, unlock } = useSigner();
  const { names } = useVaultNames();
  const { adoptSession, session } = useNotifications();
  const me = signer.status === "ready" ? signer.publicKey : "";
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [vault, setVault] = useState<AccountInfo | null>(null);
  const [draft, setDraft] = useState<PaymentDraft>(emptyDraft);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<PaymentField, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signerError, setSignerError] = useState<SignerKeyError | null>(null);
  const [again, setAgain] = useState(false);

  const labels = { ...names, ...(me ? { [me]: "You" } : {}) };

  /** Fresh vault account + the one-pending-proposal rule. Sets no state itself. */
  const loadVault = useCallback(async (): Promise<{ account: AccountInfo } | { phase: Phase }> => {
    const account = await horizon.getAccount(vaultId);
    if (!account) {
      return { phase: { kind: "unavailable", message: "This vault was not found on Stellar." } };
    }
    if (!account.signers.some((s) => s.key === me)) {
      return { phase: { kind: "unavailable", message: "Your key is not a signer of this vault." } };
    }
    // One open proposal per vault (v1), whoever proposed it.
    const latest = await loadVaultProposal({ account, me, session, coordinator });
    if (latest && isOpenPhase(latest.phase)) return { phase: { kind: "blocked", open: latest } };
    return { account };
  }, [vaultId, me, session]);

  // Load once on open. A session that appears later doesn't reload the form;
  // the one-open-proposal check runs again right before signing anyway.
  const start = useCallback(() => {
    setPhase({ kind: "loading" });
    Promise.all([loadVault(), from ? loadDraftFrom(from, session) : Promise.resolve(null)])
      .then(([result, previous]) => {
        if ("phase" in result) {
          setPhase(result.phase);
          return;
        }
        if (previous) {
          setDraft(previous);
          setAgain(true);
        }
        setVault(result.account);
        setPhase({ kind: "form" });
      })
      .catch(() => {
        setPhase({
          kind: "unavailable",
          message: "Couldn't reach Stellar. Check your connection and try again.",
          retry: true,
        });
      });
  }, [loadVault, from, session]);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    start();
  }, [start]);

  const update = (patch: Partial<PaymentDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setFieldErrors({});
    setError(null);
  };

  const review = async () => {
    if (!vault) return;
    setBusy(true);
    setError(null);
    try {
      const destination = draft.destination.trim().toUpperCase();
      const formatOnly = checkPaymentDraft(draft, { vault, recipient: undefined, usdc });
      const recipient = formatOnly.some((i) => i.field === "destination")
        ? undefined
        : await horizon.getAccount(destination);
      const issues = checkPaymentDraft(draft, { vault, recipient, usdc });
      if (issues.length > 0) {
        setFieldErrors(Object.fromEntries(issues.map((i) => [i.field, i.message])));
        return;
      }
      const preview = buildPaymentProposal({ vault, draft, usdc, network });
      const decoded = decodeTransaction(preview.toXDR(), { network, usdc, labels });
      if (!decoded.ok) throw new Error(decoded.error);
      setPhase({ kind: "confirm", summary: decoded.tx });
    } catch {
      setError("Couldn't check the recipient on Stellar. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const signAndPropose = async () => {
    setBusy(true);
    setError(null);
    setSignerError(null);
    try {
      // Fresh sequence number, and nobody proposed in the meantime.
      const result = await loadVault();
      if ("phase" in result) {
        setPhase(result.phase);
        return;
      }
      const account = result.account;
      const tx = buildPaymentProposal({ vault: account, draft, usdc, network });
      // One prompt signs the payment and, if needed, the Cosignly sign-in.
      const { result: signedXdr, session: signedIn } = await unlockWithSession(
        me,
        unlock,
        `Sign: ${summaryTitle(phase)}`,
        (keypair) => {
          tx.sign(keypair);
          return tx.toXDR();
        },
      );
      const maxTime = tx.timeBounds?.maxTime;
      const expiresAt = maxTime ? new Date(Number(maxTime) * 1000) : undefined;
      const ref = await coordinator.propose({
        network: network.id,
        xdr: signedXdr,
        submitWhenReady: true,
        ...(expiresAt ? { expiresAt } : {}),
      });
      const status = await coordinator.getStatus(ref);
      const decoded = decodeTransaction(tx.toXDR(), { network, usdc, labels });
      await saveLocalProposal({
        vaultId: account.id,
        hash: ref.hash,
        title: decoded.ok ? decoded.tx.title : "Payment",
        sequence: tx.sequence,
        createdAt: new Date().toISOString(),
        ...(expiresAt ? { expiresAt: expiresAt.toISOString() } : {}),
      });
      // Uploaded first, then indexed: the index must never point at a proposal Refractor doesn't have.
      // If the API is down the payment still works; co-signers just aren't notified.
      let notified = false;
      if (signedIn) {
        adoptSession(signedIn);
        try {
          await indexProposal(signedIn, signedXdr);
          notified = true;
        } catch (e) {
          if (e instanceof ApiRequestError && e.reason === "proposal_open" && e.hash) {
            // Someone else proposed from this vault at the same moment and theirs counts.
            await removeLocalProposal(account.id);
            setPhase({ kind: "lost-race", theirs: e.hash });
            return;
          }
        }
      }
      const progress = approvalProgress(toVault(account), status.signedBy);
      setPhase({
        kind: "done",
        hash: ref.hash,
        approvals: progress.approvals,
        required: progress.required,
        notified,
      });
    } catch (e) {
      if (e instanceof RefractorError) {
        setError(`The proposal couldn't be uploaded for approval. ${e.message}`);
      } else if (e instanceof SignerKeyError) {
        setSignerError(e);
      } else {
        setError("Something went wrong. Check your connection and try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  const title = vaultTitle(vaultId, names);

  return (
    // The whole screen makes room for the keyboard; on iOS the ScrollView also
    // scrolls the focused field into view (Android does that by itself).
    <KeyboardAvoidingScreen>
      <Stack.Screen options={{ title: phase.kind === "done" ? "Proposed" : "Propose payment" }} />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <Text variant="caption" color="textMuted">
          From {title}
        </Text>

        {phase.kind === "loading" ? <ActivityIndicator color={colors.primary} /> : null}
        {phase.kind === "unavailable" ? (
          <Banner
            tone="warning"
            title="Can't propose from this vault"
            message={phase.message}
            {...(phase.retry
              ? { action: { label: "Try again", icon: RotateCw, onPress: start } }
              : {})}
          />
        ) : null}

        {phase.kind === "blocked" ? (
          <>
            <Banner
              tone="info"
              title="A payment is already waiting for approval"
              message={`"${phase.open.title}" needs to be approved or expire before this vault can propose another payment. A vault has one open proposal at a time, so the two can't conflict.`}
            />
            <Button
              label="Review it"
              icon={ArrowRight}
              variant="secondary"
              fullWidth
              onPress={() =>
                router.replace({ pathname: "/proposal/[hash]", params: { hash: phase.open.hash } })
              }
            />
          </>
        ) : null}

        {phase.kind === "lost-race" ? (
          <>
            <Banner
              tone="warning"
              title="Another signer proposed a payment at the same time"
              message="Their proposal is the one waiting for approval, so yours won't be sent. Approve theirs, or propose again once it's done."
            />
            <Button
              label="Review their payment"
              icon={ArrowRight}
              fullWidth
              onPress={() =>
                router.replace({ pathname: "/proposal/[hash]", params: { hash: phase.theirs } })
              }
            />
          </>
        ) : null}

        {phase.kind === "form" && again ? (
          <Banner
            tone="info"
            title="Proposing again"
            message="Same payment as before, built on the vault's current state. Check the details; the signers need to approve it again."
          />
        ) : null}

        {phase.kind === "form" && vault ? (
          <Form
            vault={vault}
            draft={draft}
            errors={fieldErrors}
            onChange={update}
            onReview={() => void review()}
            busy={busy}
          />
        ) : null}

        {phase.kind === "confirm" ? (
          <>
            <Card>
              <Text variant="heading">{phase.summary.title}</Text>
              {phase.summary.memo ? <Row label="Note" value={phase.summary.memo.value} /> : null}
              {phase.summary.validUntil ? (
                <Row label="Expires" value={formatDate(phase.summary.validUntil)} />
              ) : null}
              <Row label="Network fee" value={`up to ${formatAmount(phase.summary.maxFee)} XLM`} />
            </Card>
            <Text variant="callout" color="textMuted">
              Your approval counts as the first one. The other signers approve it in Cosignly;
              signers who use another wallet can sign on Refractor. It is sent automatically once
              enough signers approve.
            </Text>
            {signerError ? <SignerErrorBanner error={signerError} /> : null}
            <Button
              label="Sign and propose"
              icon={Fingerprint}
              fullWidth
              loading={busy}
              onPress={() => void signAndPropose()}
              accessibilityHint={`Asks for ${biometricName} and uploads the proposal`}
            />
            <Button
              label="Edit"
              variant="ghost"
              fullWidth
              disabled={busy}
              onPress={() => setPhase({ kind: "form" })}
            />
          </>
        ) : null}

        {phase.kind === "done" ? (
          <>
            <Banner
              tone="success"
              title="Payment proposed"
              message="It is waiting for the other signers. It is sent automatically once enough of them approve."
            />
            <Card>
              <QuorumProgress approvals={phase.approvals} required={phase.required} />
            </Card>
            {phase.notified ? null : (
              <Banner
                tone="warning"
                title="Co-signers weren't notified"
                message="Cosignly couldn't reach its server. Share the signing link from the payment screen so the others can approve."
              />
            )}
            <Button
              label="View on Refractor"
              icon={ExternalLink}
              variant="secondary"
              fullWidth
              onPress={() => void Linking.openURL(refractorTxUrl(phase.hash))}
            />
            <Button label="Done" fullWidth onPress={() => router.back()} />
          </>
        ) : null}

        {error ? <Banner tone="danger" title="Not proposed" message={error} /> : null}
      </ScrollView>
    </KeyboardAvoidingScreen>
  );
}

function Form({
  vault,
  draft,
  errors,
  onChange,
  onReview,
  busy,
}: {
  vault: AccountInfo;
  draft: PaymentDraft;
  errors: Partial<Record<PaymentField, string>>;
  onChange: (patch: Partial<PaymentDraft>) => void;
  onReview: () => void;
  busy: boolean;
}) {
  const available = availableToSend(vault, draft.asset === "USDC" ? usdc : XLM);
  const paste = async () => onChange({ destination: (await Clipboard.getStringAsync()).trim() });

  return (
    <>
      <SegmentedControl
        accessibilityLabel="Asset"
        options={ASSETS}
        value={draft.asset}
        onChange={(asset) => onChange({ asset })}
      />
      {errors.asset ? (
        <Text variant="caption" color="danger">
          {errors.asset}
        </Text>
      ) : null}
      <TextField
        label="Recipient"
        value={draft.destination}
        onChangeText={(destination) => onChange({ destination })}
        placeholder="G…"
        error={errors.destination ?? null}
        mono
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        spellCheck={false}
      />
      <Button label="Paste" icon={ClipboardPaste} variant="ghost" onPress={() => void paste()} />
      <TextField
        label={`Amount (${draft.asset})`}
        value={draft.amount}
        onChangeText={(amount) => onChange({ amount: amount.replace(",", ".") })}
        placeholder="0"
        keyboardType="decimal-pad"
        error={errors.amount ?? null}
        hint={`Available: ${formatAmount(available)} ${draft.asset}`}
      />
      <TextField
        label="Note (optional)"
        value={draft.memo}
        onChangeText={(memo) => onChange({ memo })}
        placeholder="e.g. Invoice 42"
        error={errors.memo ?? null}
        hint="Visible to everyone on Stellar. Up to 28 characters."
        maxLength={28}
      />
      <Button label="Review" icon={ArrowRight} fullWidth loading={busy} onPress={onReview} />
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text variant="callout" color="textMuted">
        {label}
      </Text>
      <Text variant="callout" style={styles.value}>
        {value}
      </Text>
    </View>
  );
}

function summaryTitle(phase: Phase): string {
  return phase.kind === "confirm" ? phase.summary.title : "payment proposal";
}

function formatDate(date: Date): string {
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

const styles = StyleSheet.create({
  content: { padding: screenPadding, gap: space.md, paddingBottom: space.huge },
  row: { flexDirection: "row", justifyContent: "space-between", gap: space.md },
  value: { flex: 1, textAlign: "right" },
});
