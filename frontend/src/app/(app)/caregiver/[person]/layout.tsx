import { PersonFrame } from "@/features/care/person-frame";

export default async function PersonLayout({ children, params }: { children: React.ReactNode; params: Promise<{ person: string }> }) {
  return <PersonFrame id={(await params).person}>{children}</PersonFrame>;
}
