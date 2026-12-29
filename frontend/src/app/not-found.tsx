import { LinkButton } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-start justify-center gap-4 px-4">
      <h1 className="text-3xl font-bold">We could not find that page</h1>
      <LinkButton href="/">Go to Home</LinkButton>
    </main>
  );
}
