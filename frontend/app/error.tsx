"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="grid min-h-dvh place-items-center p-6"><div role="alert">
    <h1 className="text-xl font-semibold">Something went wrong</h1>
    <p className="mt-2">Your saved trips are safe. Please try loading the page again.</p>
    <button className="mt-4 rounded-lg bg-teal-700 px-4 py-2 text-white" onClick={reset}>Try again</button>
  </div></main>;
}
