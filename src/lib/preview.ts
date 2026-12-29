/** Test garments and unreleased pieces. On in development and browser tests, never in a normal production build. */
export const previewing = process.env.NODE_ENV !== "production" || process.env.TEST_GARMENTS === "1";
