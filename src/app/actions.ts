"use server";

import { createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { readRequest, type Values } from "@/lib/visitor-request";

export type FormState = { done: boolean; problem?: string; errors: Values; values: Values };

const FAILED = "We could not save this. Please try again in a few minutes.";
const TOO_MANY = "We are getting too many messages right now. Please try again later.";

/** Saves a message from any of the three forms. Anyone can call this, so nothing in it is trusted. */
export async function sendRequest(_: FormState, form: FormData): Promise<FormState> {
  const read = readRequest(form);
  if (!read.ok) {
    // Spam gets the normal answer, so that it does not try another way.
    return read.spam ? { done: true, errors: {}, values: {} } : { done: false, errors: read.errors, values: read.values };
  }
  const { type, startup, message, link, email } = read.request;
  const values: Values = { message: message ?? "", link: link ?? "", email: email ?? "" };
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) throw new Error("SUPABASE_SECRET_KEY is missing");
    const { data } = await createClient(url, key, { auth: { persistSession: false } })
      .rpc("add_visitor_request", {
        request_type: type, startup_slug: startup, request_message: message, request_link: link, request_email: email,
        request_sender: await sender(key),
      })
      .throwOnError();
    if (data === "too_many") return { done: false, problem: TOO_MANY, errors: {}, values };
    return { done: true, errors: {}, values: {} };
  } catch (error) {
    // The message itself is left out, because it may hold an email address.
    console.error("A visitor's message was not saved:", error instanceof Error ? error.message : "unknown reason");
    return { done: false, problem: FAILED, errors: {}, values };
  }
}

/** The same visitor gets the same code for one day. The code cannot be turned back into an address. */
async function sender(key: string): Promise<string> {
  const address = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  const day = new Date().toISOString().slice(0, 10);
  return createHmac("sha256", key).update(`visitor ${day} ${address}`).digest("hex").slice(0, 32);
}
