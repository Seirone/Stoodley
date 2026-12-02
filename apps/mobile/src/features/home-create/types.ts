import type { DbStudySetKind, JobStatus } from '@stoodley/core';

import type { AccentName } from '@/theme';

/** A row in the Upload picker: either a file picked on the device or a material already in the course. */
export interface RecentFile {
  id: string;
  name: string;
  /** Three-letter label shown in the tile ("PDF", "PPT"). */
  ext: string;
  accent: AccentName;
  meta: string;
  source: 'device' | 'library';
  /** Demo only: start selected, as drawn. */
  preselected?: boolean;
}

/** A file chosen with the system picker, not yet uploaded. */
export interface PickedFile {
  uri: string;
  name: string;
  size: number | null;
  mimeType: string | null;
  /** Web only. */
  file?: Blob;
}

export interface BatchJob {
  job_id: string;
  kind: DbStudySetKind;
  status: JobStatus;
  progress: number;
}
