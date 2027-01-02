"use client";

import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { PersonalDetails } from "@/features/profile/profile-page";
import { signOut } from "@/lib/api-client";

export function AccountPage() {
  return (
    <>
      <PageHeader title="My account">The people you care for see your name and email address.</PageHeader>
      <div className="space-y-5">
        <PersonalDetails />
        <Button variant="secondary" className="w-full" onClick={() => void signOut()}>
          <LogOut aria-hidden className="size-6" /> Sign out
        </Button>
      </div>
    </>
  );
}
