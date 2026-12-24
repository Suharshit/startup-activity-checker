// Reads and checks what a visitor typed into one of the three forms.
export type RequestType = "mistake" | "check_startup" | "updates";
export type Field = "message" | "link" | "email";
export type Values = Partial<Record<Field, string>>;

export type VisitorRequest = {
  type: RequestType; startup: string | null; message: string | null; link: string | null; email: string | null;
};
export type Read =
  | { ok: true; request: VisitorRequest }
  | { ok: false; spam: boolean; errors: Values; values: Values };

/** A field that people cannot see. Only programs that fill in every field write in it. */
export const TRAP = "nickname";
export const LONGEST = { message: 2000, link: 500, email: 254 } as const;

const TYPES: RequestType[] = ["mistake", "check_startup", "updates"];

export function readRequest(form: FormData): Read {
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  const type = TYPES.find((t) => t === text("type"));
  const values: Values = { message: text("message"), link: text("link"), email: text("email") };
  if (!type || text(TRAP)) return { ok: false, spam: true, errors: {}, values };

  const errors: Values = {};
  const link = values.link ? webAddress(values.link) : null;
  if (type !== "updates" && !values.message) {
    errors.message = type === "mistake" ? "Please say what is wrong." : "Please type the startup’s name.";
  }
  if (type === "check_startup" && !values.link) errors.link = "Please add the startup’s website.";
  if (values.link && !link) errors.link = "This does not look like a web address. Try something like example.com.";
  if (type === "updates" && !values.email) errors.email = "Please type your email address.";
  if (values.email && !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;".]{2,}$/.test(values.email)) {
    errors.email = "This does not look like an email address.";
  }
  for (const field of ["message", "link", "email"] as const) {
    if (values[field]!.length > LONGEST[field]) errors[field] = `Please keep this under ${LONGEST[field]} characters.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, spam: false, errors, values };

  return {
    ok: true,
    request: {
      type,
      startup: type === "mistake" ? text("startup") || null : null,
      message: type === "updates" ? null : values.message!,
      link: type === "updates" ? null : link,
      email: values.email || null,
    },
  };
}

/** Accepts "example.com" as well as a full address. */
function webAddress(typed: string): string | null {
  const full = /^[a-z][a-z\d+.-]*:/i.test(typed) && !/^[^/]+:\d/.test(typed) ? typed : `https://${typed}`;
  if (/\s/.test(typed) || !URL.canParse(full)) return null;
  const url = new URL(full);
  if (!/^https?:$/.test(url.protocol) || !/\.[a-z\d-]{2,}$/i.test(url.hostname) || url.username || url.password) return null;
  return url.href.length <= LONGEST.link ? url.href : null;
}
