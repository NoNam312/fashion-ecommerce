"use server";

import { revalidatePath } from "next/cache";
import { sendOrder, updateTracking } from "@/lib/orders";
import { ownerOnly } from "@/lib/owner";

export async function send(form: FormData) {
  await ownerOnly();
  await sendOrder(String(form.get("id")));
  revalidatePath("/orders-admin");
}

export async function track(form: FormData) {
  await ownerOnly();
  await updateTracking(String(form.get("id")));
  revalidatePath("/orders-admin");
}
