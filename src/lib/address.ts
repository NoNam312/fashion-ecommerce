export const STATES = {
  ACT: "Australian Capital Territory",
  NSW: "New South Wales",
  NT: "Northern Territory",
  QLD: "Queensland",
  SA: "South Australia",
  TAS: "Tasmania",
  VIC: "Victoria",
  WA: "Western Australia",
} as const;
export type State = keyof typeof STATES;

/** Where a parcel goes. We only ship within Australia. */
export type Address = { name: string; phone: string; line1: string; line2: string; suburb: string; state: State; postcode: string };

const text = (value: unknown, longest = 120) => (typeof value === "string" ? value.trim().slice(0, longest) : "");

/** Checks an address from a form or from Stripe. Gives back what is wrong, in words for the shopper. */
export function readAddress(from: Record<string, unknown>): { address: Address } | { problem: string } {
  const digits = text(from.phone).replace(/[\s()-]/g, "").replace(/^(\+?61|0)(?=\d{9}$)/, "");
  const state = text(from.state).toUpperCase();
  const known = (Object.keys(STATES) as State[]).find((code) => code === state || STATES[code].toUpperCase() === state);
  const address = { name: text(from.name, 64), line1: text(from.line1), line2: text(from.line2), suburb: text(from.suburb), postcode: text(from.postcode) };
  // The supplier turns down a name that is not two words of two letters or more.
  if (!/^\S{2,32}(\s+\S+)*\s+\S{2,32}$/.test(address.name)) return { problem: "Enter a first and last name." };
  if (!/^[2-478]\d{8}$/.test(digits)) return { problem: "Enter an Australian phone number, such as 0412 345 678." };
  if (!address.line1) return { problem: "Enter a street address." };
  if (!address.suburb) return { problem: "Enter a suburb." };
  if (!known) return { problem: "Choose a state or territory." };
  if (!/^\d{4}$/.test(address.postcode)) return { problem: "Enter a four-digit postcode." };
  return { address: { ...address, phone: `0${digits}`, state: known } };
}
