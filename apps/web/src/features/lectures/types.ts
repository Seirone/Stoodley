import type { Material, MaterialBookmark, MaterialWithTranscript, NotesContent, StudySet } from '@stoodley/core';

export interface LinkedSet {
  id: string;
  kind: StudySet['kind'];
  status: StudySet['status'];
  item_count: number;
  title: string;
}

/** Everything the lecture screen needs about one material. */
export interface MaterialBundle {
  material: MaterialWithTranscript;
  course: { id: string; name: string; color: string };
  sets: LinkedSet[];
  notes: NotesContent | null;
  bookmarks: MaterialBookmark[];
  cards: { id: string; front: string; back: string }[];
  /** Signed storage URL for uploads, or the direct media link. Null for YouTube links (use material.source_url). */
  audioUrl: string | null;
  /** Where the player starts, in seconds. */
  startSeconds: number;
  /** Starting playback rate. */
  startSpeed: number;
}

export interface LectureRow {
  material: Omit<Material, 'transcript'>;
  course: { id: string; name: string; color: string };
}
