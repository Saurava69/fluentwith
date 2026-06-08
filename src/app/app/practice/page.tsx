// /app/practice — dedicated practice picker. The mode grid + difficulty
// picker lives here, separate from Home, so the mobile "Practice"
// bottom-tab and the desktop sidebar link have a real destination.
//
// Auth gate is inherited from /app/layout.tsx. /app/practice/[mode] is
// the active session route and doesn't conflict (Next.js routes static
// segments first).

import { PageTitle } from "@/components/nav/PageTitle";
import { PracticeGrid } from "./PracticeGrid";

export default function PracticePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-6 px-4 pb-12 pt-6 sm:gap-8 sm:px-6 sm:pb-16 sm:pt-8">
      <PageTitle title="Practice" />
      <PracticeGrid />
    </main>
  );
}
