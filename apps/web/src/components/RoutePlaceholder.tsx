import { PageHeader } from './PageHeader';

/** Temporary stand-in until a builder ships the screen. Delete the import when the real screen lands. */
export function RoutePlaceholder({ title, spec }: { title: string; spec: string }) {
  return <PageHeader title={title} subtitle={`Not built yet. Spec: docs/web-specs/${spec}.md`} />;
}
