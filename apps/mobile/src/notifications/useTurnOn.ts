import { useState } from "react";

import { SignerKeyError } from "@/signer";

import { useNotifications } from "./NotificationsProvider";

/** `enable()` with the busy state and the messages the card and Settings show. */
export function useTurnOn() {
  const { enable } = useNotifications();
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

  return { busy, message, signerError, turnOn };
}
