import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-16">
      <h1 className="text-4xl font-extrabold">We have no page here</h1>
      <p className="mt-4 text-lg">
        If you were looking for a startup, we may not have checked it yet. That says nothing about the startup itself.
      </p>
      <Link href="/" className="mt-6 inline-block underline underline-offset-4">
        Look up a startup
      </Link>
    </div>
  );
}
