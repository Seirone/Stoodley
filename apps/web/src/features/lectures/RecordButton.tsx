'use client';

import { Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button, cx } from '@/components';
import { friendlyError } from '@/lib/supabase';

import { SIMULATE_MEDIA, beginRecording, endRecording } from './api';
import { clock } from './format';

type Phase = 'idle' | 'starting' | 'recording' | 'saving';

/**
 * "Record new lecture": records the microphone in the browser (MediaRecorder), then uploads it so the server
 * transcribes it and writes notes. There is no live transcript on web yet (see /api/deepgram/token).
 */
export function RecordButton({ courseId, onSaved }: { courseId: string; onSaved: (materialId: string) => void }) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const materialId = useRef<string | null>(null);
  const started = useRef(0);

  useEffect(() => {
    if (phase !== 'recording') return;
    const t = setInterval(() => setSeconds(Math.floor((Date.now() - started.current) / 1000)), 500);
    return () => clearInterval(t);
  }, [phase]);

  useEffect(
    () => () => {
      stream.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  const start = async () => {
    setError(null);
    setPhase('starting');
    try {
      if (!SIMULATE_MEDIA) {
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('This browser cannot record audio.');
        try {
          stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch {
          throw new Error('Microphone access was blocked. Allow it in your browser and try again.');
        }
      }
      const date = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      materialId.current = await beginRecording(courseId, `Lecture · ${date}`);
      if (stream.current) {
        chunks.current = [];
        const r = new MediaRecorder(stream.current);
        r.ondataavailable = (e) => e.data.size > 0 && chunks.current.push(e.data);
        r.start(1000);
        recorder.current = r;
      }
      started.current = Date.now();
      setSeconds(0);
      setPhase('recording');
    } catch (e) {
      stream.current?.getTracks().forEach((t) => t.stop());
      setError(friendlyError(e));
      setPhase('idle');
    }
  };

  const stop = async () => {
    setPhase('saving');
    const elapsed = Math.max(1, Math.round((Date.now() - started.current) / 1000));
    try {
      const r = recorder.current;
      const blob = r
        ? await new Promise<Blob>((resolve) => {
            r.onstop = () => resolve(new Blob(chunks.current, { type: r.mimeType || 'audio/webm' }));
            r.stop();
          })
        : null;
      stream.current?.getTracks().forEach((t) => t.stop());
      if (!materialId.current) throw new Error('No recording was started.');
      await endRecording(materialId.current, blob, elapsed);
      setPhase('idle');
      onSaved(materialId.current);
    } catch (e) {
      setError(friendlyError(e));
      setPhase('idle');
    }
  };

  const recording = phase === 'recording';
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        onClick={recording ? () => void stop() : () => void start()}
        disabled={phase === 'starting' || phase === 'saving'}
        className={cx('bg-danger hover:bg-danger', phase === 'saving' && 'opacity-70')}
        icon={recording ? <Square size={14} fill="currentColor" aria-hidden /> : <span aria-hidden className="size-2.5 rounded-full bg-white" />}>
        {phase === 'saving' ? 'Saving…' : recording ? `Stop and save · ${clock(seconds)}` : 'Record new lecture'}
      </Button>
      {error && (
        <p role="alert" className="max-w-[320px] text-right text-sm font-bold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
