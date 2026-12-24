"use client";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="mx-auto max-w-3xl px-5 py-16">
      <h1 className="text-4xl font-extrabold">This page did not load</h1>
      <p className="mt-4 text-lg">The problem is on our side, not with the startup.</p>
      <button
        type="button"
        onClick={retry}
        className="mt-6 h-12 rounded-lg bg-foreground px-5 font-semibold text-background"
      >
        Try again
      </button>
    </div>
  );
}
