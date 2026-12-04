/** Display name used in UI copy, notifications and docs. */
export const PRODUCT_NAME = "Cosignly";

/** Deep link scheme registered by the mobile app, e.g. `cosignly://proposal/<hash>`. */
export const DEEP_LINK_SCHEME = "cosignly";

export * from "./network";
export * from "./assets";
export * from "./vault/types";
export * from "./vault/rules";
export * from "./vault/describe";
export * from "./horizon/types";
export * from "./horizon/client";
export * from "./coordinator/types";
export * from "./format";
export * from "./selfcheck";
export * from "./keys";
export * from "./amount";
export * from "./vault/reserve";
export * from "./horizon/activity";
export * from "./vault/setup";
export * from "./vault/create";
export * from "./tx/decode";
export * from "./coordinator/refractor";
export * from "./proposal/payment";
export * from "./proposal/link";
export * from "./proposal/review";
export * from "./proposal/lifecycle";
export * from "./tx/sign";
export * from "./auth";
export * from "./api/types";
