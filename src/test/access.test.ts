import { describe, expect, it } from "vitest";

import { isOwnerEmail, OWNER_EMAIL } from "@/lib/access";

describe("owner access", () => {
  it("allows only the configured owner email, ignoring case and surrounding spaces", () => {
    expect(isOwnerEmail(OWNER_EMAIL)).toBe(true);
    expect(isOwnerEmail(` ${OWNER_EMAIL.toUpperCase()} `)).toBe(true);
    expect(isOwnerEmail("someone@example.com")).toBe(false);
    expect(isOwnerEmail(null)).toBe(false);
    expect(isOwnerEmail(undefined)).toBe(false);
  });
});
