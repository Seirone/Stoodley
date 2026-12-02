import { Suspense } from 'react';

import { AuthGate } from '@/components/AuthGate';
import { Sidebar } from '@/components/Sidebar';
import { Skeleton } from '@/components/States';

function SidebarFallback() {
  return (
    <div className="flex flex-col gap-4 px-4 py-[22px]">
      <Skeleton className="h-11 w-36" />
      <Skeleton className="h-12 w-full rounded-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

/**
 * App shell (design .app/.side/.main): sidebar (basis 240) + main column (basis 560, grows). Below ~800px the row
 * wraps and the sidebar stacks on top, as in the designs. On wide screens the sidebar sticks to the viewport.
 */
export default function AppLayout({ children }: LayoutProps<'/'>) {
  return (
    <div className="flex min-h-screen flex-wrap">
      <aside className="flex-[1_1_240px] border-r border-sidebar-border bg-sidebar min-[801px]:sticky min-[801px]:top-0 min-[801px]:h-screen min-[801px]:max-w-[260px] min-[801px]:overflow-y-auto">
        <Suspense fallback={<SidebarFallback />}>
          <Sidebar />
        </Suspense>
      </aside>
      <main className="bg-main flex min-w-0 flex-[999_1_560px] flex-col gap-6 px-[clamp(16px,3vw,40px)] pt-7 pb-12">
        <AuthGate>{children}</AuthGate>
      </main>
    </div>
  );
}
