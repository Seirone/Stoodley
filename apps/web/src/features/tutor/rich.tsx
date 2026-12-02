import { Fragment, type ReactNode } from 'react';

/** Renders `**bold**` and `*italic*` markers inline. */
export function Rich({ text }: { text: string }): ReactNode {
  const re = /\*\*(.+?)\*\*|\*(.+?)\*/g;
  const out: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(<Fragment key={i++}>{text.slice(last, m.index)}</Fragment>);
    out.push(m[1] !== undefined ? <b key={i++} className="font-bold">{m[1]}</b> : <i key={i++}>{m[2]}</i>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(<Fragment key={i++}>{text.slice(last)}</Fragment>);
  return <>{out}</>;
}
