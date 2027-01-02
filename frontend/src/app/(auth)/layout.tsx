import { Brand } from "@/components/layout/brand";
import { TextSizeControl } from "@/components/layout/text-size-control";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Brand />
        <TextSizeControl signedIn={false} />
      </div>
      <div className="rounded-2xl border border-line bg-surface p-5 sm:p-8">{children}</div>
      <p className="text-muted">
        FrailtyMap keeps a record of how you feel each day. It does not give medical advice. In an emergency, call your
        local emergency number.
      </p>
    </main>
  );
}
