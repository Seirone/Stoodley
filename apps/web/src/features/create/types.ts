export type Tone = 'pink' | 'coral' | 'blue' | 'green' | 'teal' | 'amber';

/** A file row in the upload list. */
export interface UploadItem {
  id: string;
  name: string;
  /** Three-letter badge ("PDF", "PPT"). */
  ext: string;
  tone: Tone;
  meta: string;
  status: 'uploading' | 'uploaded' | 'error';
  /** 0..1 */
  progress: number;
  materialId: string | null;
  error?: string;
  /** Where to open the item (link imports open their lecture page). */
  href?: string;
}
