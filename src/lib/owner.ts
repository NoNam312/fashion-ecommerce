import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { previewing } from "./preview";

/** The owner's pages hold customers' addresses. Until there is a login, they open only on the computer running the shop. */
export async function ownerOnly() {
  const host = (await headers()).get("host") ?? "";
  if (!previewing || !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) notFound();
}
