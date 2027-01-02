"use client";

import type { AuthError } from "@supabase/supabase-js";
import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Field, RadioCard } from "@/components/ui/field";
import { browserTimezone } from "@/lib/dates";
import { supabase } from "@/lib/supabase";

const MIN_PASSWORD = 8;

const messages: Record<string, string> = {
  invalid_credentials: "That email or password is not right. Please try again.",
  email_not_confirmed: "Please confirm your email first. Open the link we sent you.",
  user_already_exists: "There is already an account with this email. Please sign in.",
  email_address_invalid: "Please check your email address.",
  email_address_not_authorized: "We could not send an email to that address. Please ask for help.",
  over_email_send_rate_limit: "Too many emails were sent. Please wait an hour and try again.",
  over_request_rate_limit: "Too many tries. Please wait a few minutes and try again.",
  weak_password: "Please choose a longer or less common password.",
  signup_disabled: "New accounts are not open right now.",
};

const notices: Record<string, string> = {
  confirmed: "Your email is confirmed. Please sign in.",
  "link-expired": "That link no longer works. Sign in below, or ask for a new email.",
};

function describe(error: AuthError): string {
  if (error.name === "AuthRetryableFetchError") return "We could not connect. Please check your internet and try again.";
  return messages[error.code ?? ""] ?? "Something went wrong. Please try again.";
}

const callbackUrl = () => `${window.location.origin}/auth/callback`;

export function AuthForm({ mode, notice }: { mode: "login" | "register"; notice?: string }) {
  const registering = mode === "register";
  const [role, setRole] = useState<"elderly" | "caregiver">("elderly");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AuthError | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    const address = email.trim();
    const { data, error: failure } = registering
      ? await supabase().auth.signUp({
          email: address,
          password,
          options: {
            emailRedirectTo: callbackUrl(),
            data: { full_name: name.trim(), timezone: browserTimezone(), role },
          },
        })
      : await supabase().auth.signInWithPassword({ email: address, password });

    if (failure) {
      setError(failure);
      setBusy(false);
    } else if (data.session) {
      // A full load, so nothing from an earlier user stays in memory.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/");
    } else {
      setSentTo(address); // the project asks people to confirm their email first
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    const address = email.trim();
    const { error: failure } = await supabase().auth.resend({
      type: "signup",
      email: address,
      options: { emailRedirectTo: callbackUrl() },
    });
    setError(failure);
    if (!failure) setSentTo(address);
    setBusy(false);
  }

  if (sentTo) {
    return (
      <div className="space-y-4">
        <h1 className="text-3xl font-bold">Check your email</h1>
        <p className="text-lg">
          If <strong className="break-all">{sentTo}</strong> can be used for a new account, a message is on its way. Open
          it and press the link to finish.
        </p>
        <p className="text-lg text-muted">Nothing there? Look in your junk folder, or you may already have an account.</p>
        <Link className="flex min-h-12 items-center text-lg font-semibold text-primary underline underline-offset-4" href="/login" onClick={() => setSentTo(null)}>
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <h1 className="text-3xl font-bold">{registering ? "Create your account" : "Sign in"}</h1>
      {notice && Object.hasOwn(notices, notice) && !error && <Alert tone={notice === "confirmed" ? "good" : "notice"}>{notices[notice]}</Alert>}

      {registering && (
        <fieldset>
          <legend className="mb-1 text-lg font-semibold">Who is this account for?</legend>
          <div className="grid gap-2">
            <RadioCard
              name="role"
              label="For me"
              hint="I will answer the daily check-in."
              checked={role === "elderly"}
              onChange={() => setRole("elderly")}
            />
            <RadioCard
              name="role"
              label="I care for someone"
              hint="I will see what they choose to share with me."
              checked={role === "caregiver"}
              onChange={() => setRole("caregiver")}
            />
          </div>
        </fieldset>
      )}
      {registering && (
        <Field label="Your name" name="name" autoComplete="name" required pattern=".*\S.*" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      )}
      <Field label="Email" name="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <div>
        <Field
          label="Password"
          name="password"
          hint={registering ? `Use at least ${MIN_PASSWORD} characters.` : undefined}
          type={showPassword ? "text" : "password"}
          autoComplete={registering ? "new-password" : "current-password"}
          minLength={registering ? MIN_PASSWORD : undefined}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button variant="quiet" className="mt-1" aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>
          {showPassword ? <EyeOff aria-hidden className="size-6" /> : <Eye aria-hidden className="size-6" />}
          {showPassword ? "Hide password" : "Show password"}
        </Button>
      </div>

      {error && (
        <Alert tone="danger">
          <p>{describe(error)}</p>
          {error.code === "email_not_confirmed" && (
            <Button variant="secondary" className="mt-3" disabled={busy} onClick={() => void resend()}>
              Send the email again
            </Button>
          )}
        </Alert>
      )}

      <Button type="submit" className="w-full" busy={busy}>
        {registering ? "Create account" : "Sign in"}
      </Button>
      <p className="text-center text-lg">
        {registering ? "Already have an account? " : "New to FrailtyMap? "}
        <Link className="inline-flex min-h-12 items-center font-semibold text-primary underline underline-offset-4" href={registering ? "/login" : "/register"}>
          {registering ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </form>
  );
}
