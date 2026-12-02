import type { YouTubeLike, YouTubeVideo } from '../youtube';

/** Fake YouTube captions provider (YouTubeLike). Never touches the network. */
export class FakeYouTube implements YouTubeLike {
  readonly calls: string[] = [];
  /** What getVideo returns (merged over a playable 3-cue video), or an Error to throw. */
  video: Partial<YouTubeVideo> | Error = {};

  async getVideo(videoId: string): Promise<YouTubeVideo> {
    this.calls.push(videoId);
    if (this.video instanceof Error) throw this.video;
    return {
      videoId,
      playable: true,
      unavailableReason: null,
      title: 'The Krebs cycle explained',
      durationSeconds: 754,
      isLive: false,
      language: 'en',
      segments: [
        { start: 0, end: 3.2, text: 'Welcome back.' },
        { start: 3.2, end: 7.9, text: 'Today: the Krebs cycle.' },
        { start: 7.9, end: 14.5, text: 'It runs in the mitochondrial matrix.' },
      ],
      ...this.video,
    };
  }
}
