"use client";

import { useActionState, useEffect, useId, useRef } from "react";
import { sendRequest, type FormState } from "@/app/actions";
import { LONGEST, TRAP, type Field, type RequestType } from "@/lib/visitor-request";

const EMPTY: FormState = { done: false, errors: {}, values: {} };

type Input = { name: Field; label: string; optional?: boolean; hint?: string };
type Props = {
  type: RequestType;
  inputs: Input[];
  button: string;
  thanks: string;
  /** Values the visitor does not type, such as the startup the form is about. */
  hidden?: Record<string, string>;
};

export function RequestForm({ type, inputs, button, thanks, hidden = {} }: Props) {
  const [state, send, sending] = useActionState(sendRequest, EMPTY);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);

  // After sending, take keyboard and screen reader users to the answer.
  useEffect(() => {
    if (state !== EMPTY) box.current?.querySelector<HTMLElement>("[data-answer], [aria-invalid=true]")?.focus();
  }, [state]);

  if (state.done) {
    return (
      <div ref={box}>
        <p data-answer tabIndex={-1} className="font-medium outline-none">
          {thanks}
        </p>
      </div>
    );
  }
  return (
    <div ref={box}>
      <form action={send} className="grid max-w-130 gap-5">
        <input type="hidden" name="type" value={type} />
        {Object.entries(hidden).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <div aria-hidden="true" className="absolute -left-[9999px]">
          <label>
            Leave this empty
            <input name={TRAP} tabIndex={-1} autoComplete="off" />
          </label>
        </div>
        {inputs.map(({ name, label, optional, hint }) => {
          const error = state.errors[name];
          const shared = {
            id: `${id}-${name}`,
            name,
            required: !optional,
            maxLength: LONGEST[name],
            defaultValue: state.values[name],
            "aria-invalid": error ? true : undefined,
            "aria-describedby": error ? `${id}-${name}-error` : hint ? `${id}-${name}-hint` : undefined,
            className:
              "mt-1.5 block w-full rounded-[0.625rem] border-2 border-foreground bg-background px-3.5 py-2.5 text-foreground",
          };
          return (
            <div key={name}>
              <label htmlFor={shared.id} className="font-medium">
                {label}
                {optional && <span className="font-normal text-muted"> (optional)</span>}
              </label>
              {hint && (
                <p id={`${id}-${name}-hint`} className="text-[0.9375rem] text-muted">
                  {hint}
                </p>
              )}
              {name === "message" ? (
                <textarea rows={4} {...shared} />
              ) : (
                <input
                  type={name === "email" ? "email" : "text"}
                  inputMode={name === "email" ? "email" : "url"}
                  autoComplete={name === "email" ? "email" : "off"}
                  autoCapitalize="none"
                  {...shared}
                />
              )}
              {error && (
                <p id={`${id}-${name}-error`} className="mt-1.5 font-medium">
                  {error}
                </p>
              )}
            </div>
          );
        })}
        {state.problem && (
          <p data-answer tabIndex={-1} className="font-medium outline-none">
            {state.problem}
          </p>
        )}
        <button
          disabled={sending}
          className="min-h-12 cursor-pointer justify-self-start rounded-[0.625rem] bg-foreground px-6 font-semibold text-background hover:underline disabled:cursor-default disabled:opacity-60"
        >
          {sending ? "Sending" : button}
        </button>
      </form>
    </div>
  );
}
