// Single barrel - import from "@/lib/db/schema" everywhere instead of from
// individual files. Drizzle's migrator scans this file for table definitions.

export * from "./enums";
export * from "./users";
export * from "./sessions";
export * from "./coachMemory";
export * from "./mistakes";
export * from "./exercises";
export * from "./personalization";
export * from "./rateLimits";
export * from "./reading";
export * from "./video";
export * from "./extensionTokens";
export * from "./extensionFeedback";
