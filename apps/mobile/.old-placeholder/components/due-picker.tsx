import { Chips } from '@/components/ui';
import { daysFromToday } from '@/utils/date';

export const DUE_OPTIONS = ['Today', 'Tomorrow', 'In 3 days', 'Next week'] as const;
export type DueOption = (typeof DUE_OPTIONS)[number];
const OFFSET: Record<DueOption, number> = { Today: 0, Tomorrow: 1, 'In 3 days': 3, 'Next week': 7 };

export const dueFromOption = (o: DueOption) => daysFromToday(OFFSET[o]);

export function DuePicker({ value, onChange }: { value: DueOption; onChange: (v: DueOption) => void }) {
  return <Chips options={DUE_OPTIONS} value={value} onChange={onChange} />;
}
