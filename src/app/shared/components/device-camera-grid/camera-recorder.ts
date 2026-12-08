/** Preferred formats first; MP4 plays everywhere, WebM is the fallback. */
const MIME_TYPES = [
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

export const MAX_RECORDING_SECONDS = 30 * 60;

export interface FinishedRecording {
  video: Blob;
  startedAt: Date;
  durationSeconds: number;
}

/** Records one live MediaStream in the browser with MediaRecorder. */
export class CameraRecorder {
  readonly startedAt = new Date();
  private readonly recorder: MediaRecorder;
  private readonly parts: Blob[] = [];
  private readonly mimeType: string;
  private autoStopTimer: ReturnType<typeof setTimeout>;
  private finished?: Promise<FinishedRecording>;

  static isSupported(): boolean {
    return typeof MediaRecorder !== 'undefined' && MIME_TYPES.some(type => MediaRecorder.isTypeSupported(type));
  }

  /** onAutoStop fires when the time limit is reached. */
  constructor(stream: MediaStream, onAutoStop: () => void) {
    this.mimeType = MIME_TYPES.find(type => MediaRecorder.isTypeSupported(type)) ?? '';
    this.recorder = new MediaRecorder(stream, this.mimeType ? { mimeType: this.mimeType } : undefined);
    this.recorder.ondataavailable = event => {
      if (event.data?.size) this.parts.push(event.data);
    };
    // Collect data every second so nothing is lost if the stream drops.
    this.recorder.start(1000);
    this.autoStopTimer = setTimeout(onAutoStop, MAX_RECORDING_SECONDS * 1000);
  }

  get elapsedSeconds(): number {
    return Math.floor((Date.now() - this.startedAt.getTime()) / 1000);
  }

  /** Safe to call more than once. */
  stop(): Promise<FinishedRecording> {
    if (this.finished) return this.finished;
    clearTimeout(this.autoStopTimer);

    this.finished = new Promise(resolve => {
      const finish = () => {
        const type = (this.mimeType || this.recorder.mimeType || 'video/webm').split(';')[0];
        resolve({
          video: new Blob(this.parts, { type }),
          startedAt: this.startedAt,
          durationSeconds: (Date.now() - this.startedAt.getTime()) / 1000,
        });
      };

      if (this.recorder.state === 'inactive') {
        finish();
        return;
      }
      this.recorder.onstop = finish;
      this.recorder.stop();
    });
    return this.finished;
  }
}
