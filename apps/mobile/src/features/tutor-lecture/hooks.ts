import { listCourses } from '@stoodley/core';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useQuery } from '@/hooks/use-query';

import { demoCourses } from './demo';

/**
 * The course a create flow (podcast, lecture, video) works on: the `courseId` route param when it exists,
 * otherwise the first active course. `cycle()` moves to the next course (the "Save to" chip).
 */
export function useCourseChoice(paramId?: string) {
  const { data: courses, loading, error, reload } = useQuery(['courses'], (c) => listCourses(c), { demo: demoCourses });
  const [pickedId, setPickedId] = useState<string | undefined>(paramId);
  const list = useMemo(() => courses ?? [], [courses]);
  const course = list.find((c) => c.id === pickedId) ?? list.find((c) => c.id === paramId) ?? list[0];
  const cycle = useCallback(() => {
    if (list.length < 2) return;
    const i = list.findIndex((c) => c.id === course?.id);
    setPickedId(list[(i + 1) % list.length]!.id);
  }, [list, course?.id]);
  return { course, courses: list, cycle, loading, error, reload };
}

/** Refetch `refresh` every `ms` while `active` (waiting for a worker to finish processing). */
export function usePolling(active: boolean, refresh: () => Promise<void>, ms = 4000) {
  const ref = useRef(refresh);
  useEffect(() => {
    ref.current = refresh;
  });
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => void ref.current(), ms);
    return () => clearInterval(t);
  }, [active, ms]);
}

export interface MediaPlayerOptions {
  /** Playable URL; null until it is known. */
  url: string | null;
  /** Fallback duration in seconds (from the database) until the player reports its own. */
  duration: number;
  /** Advance a simulated clock instead of real audio (demo mode). */
  simulate: boolean;
  rate?: number;
  /** Position to resume from, in seconds. */
  initial?: number;
}

export interface MediaPlayer {
  current: number;
  duration: number;
  playing: boolean;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  seek: (seconds: number) => void;
}

/** One playback API over expo-audio (real) or a ticking clock (demo), shared by podcast, lecture and video screens. */
export function useMediaPlayer({ url, duration, simulate, rate = 1, initial = 0 }: MediaPlayerOptions): MediaPlayer {
  const player = useAudioPlayer(simulate ? null : url);
  const status = useAudioPlayerStatus(player);
  const [simTime, setSimTime] = useState(initial);
  const [simPlaying, setSimPlaying] = useState(false);
  const resumed = useRef(false);

  useEffect(() => {
    void setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!simulate || !simPlaying) return;
    const t = setInterval(() => setSimTime((s) => Math.min(duration, s + 0.25 * rate)), 250);
    return () => clearInterval(t);
  }, [simulate, simPlaying, duration, rate]);

  useEffect(() => {
    if (simulate) return;
    player.setPlaybackRate(rate);
  }, [player, rate, simulate, status.isLoaded]);

  useEffect(() => {
    if (simulate || resumed.current || !status.isLoaded) return;
    resumed.current = true;
    if (initial > 0) void player.seekTo(initial);
  }, [simulate, status.isLoaded, initial, player]);

  const total = simulate ? duration : status.duration > 0 ? status.duration : duration;
  const current = simulate ? simTime : status.currentTime;
  const playing = simulate ? simPlaying && simTime < duration : status.playing;

  const play = useCallback(() => {
    if (simulate) setSimPlaying(true);
    else player.play();
  }, [simulate, player]);
  const pause = useCallback(() => {
    if (simulate) setSimPlaying(false);
    else player.pause();
  }, [simulate, player]);
  const toggle = useCallback(() => {
    if (playing) pause();
    else play();
  }, [playing, play, pause]);
  const seek = useCallback(
    (seconds: number) => {
      const next = Math.max(0, Math.min(total || seconds, seconds));
      if (simulate) setSimTime(next);
      else void player.seekTo(next);
    },
    [simulate, player, total],
  );

  return { current, duration: total, playing, play, pause, toggle, seek };
}
