import {
  Component,
  ElementRef,
  EventEmitter,
  HostBinding,
  HostListener,
  Input,
  OnDestroy,
  Output,
  QueryList,
  ViewChildren,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { DeviceCameraPayload } from '../../../core/services/devices.service';
import { CameraStreamService } from '../../../core/services/camera-stream.service';
import { CameraRecordingService } from '../../../core/services/camera-recording.service';
import { toast } from '../../../utils/global-toast';
import { CameraRecordingsComponent } from '../camera-recordings/camera-recordings.component';
import { CameraRecorder } from './camera-recorder';

interface LiveCamera {
  cameraIndex: number;
  name: string;
  isEnabled: boolean;
  isStreaming: boolean;
  isBusy: boolean;
  hasVideo: boolean;
  connectionMessage?: string;
  isAudioConnected: boolean;
  isAudioBusy: boolean;
  isRecording: boolean;
  recordingSeconds: number;
  /** 0..1 while a recording uploads, otherwise null. */
  uploadProgress: number | null;
}

/** Live camera grid for one device (play/stop, audio, full screen). */
@Component({
  selector: 'app-device-camera-grid',
  standalone: true,
  imports: [CommonModule, CameraRecordingsComponent],
  templateUrl: './device-camera-grid.component.html',
  styleUrl: './device-camera-grid.component.css'
})
export class DeviceCameraGridComponent implements OnDestroy {
  @Input() deviceId = 0;
  /** Live/Stopped badge per camera (Security). */
  @Input() showStatusBadge = false;
  /** Fill parent height (Security). */
  @Input() @HostBinding('class.fill-height') fillHeight = false;

  /** A new list (e.g. device change) stops running streams. */
  @Input() set cameras(value: DeviceCameraPayload[] | null | undefined) {
    this.liveCameras?.forEach(camera => void this.stopRecording(camera));
    void this.exitCameraFullscreen();
    void this.cameraStreamService.stopAll();
    this.liveCameras = this.mapLiveCameras(value);
  }

  /** Count of streaming cameras. */
  @Output() streamingCountChange = new EventEmitter<number>();

  liveCameras: LiveCamera[] = [];

  /** 5+ cameras: 3 per row with smaller tiles. */
  get isCompact(): boolean {
    return this.liveCameras.length > 4;
  }

  @ViewChildren('cameraVideo') private cameraVideos?: QueryList<ElementRef<HTMLVideoElement>>;
  @ViewChildren('cameraAudio') private cameraAudios?: QueryList<ElementRef<HTMLAudioElement>>;

  private fullscreenCameraIndex: number | null = null;
  private recorders = new Map<number, CameraRecorder>();
  private recordingTimer?: ReturnType<typeof setInterval>;

  /** Recordings dialog state. */
  showRecordings = false;
  recordingsCameraIndex = 0;
  readonly canRecord = CameraRecorder.isSupported();

  constructor(
    private cameraStreamService: CameraStreamService,
    private recordingService: CameraRecordingService,
  ) {}

  ngOnDestroy(): void {
    // Leaving the page still saves any recording in progress.
    this.liveCameras.forEach(camera => void this.stopRecording(camera));
    clearInterval(this.recordingTimer);
    void this.exitCameraFullscreen();
    void this.cameraStreamService.stopAll();
  }

  openRecordings(camera?: LiveCamera): void {
    this.recordingsCameraIndex = camera?.cameraIndex ?? 0;
    this.showRecordings = true;
  }

  toggleRecording(camera: LiveCamera): void {
    if (camera.isRecording) {
      void this.stopRecording(camera);
    } else {
      this.startRecording(camera);
    }
  }

  private startRecording(camera: LiveCamera): void {
    const stream = this.getCameraVideo(camera.cameraIndex)?.srcObject;
    if (!(stream instanceof MediaStream) || !camera.hasVideo) {
      toast.error('Start the live stream first');
      return;
    }

    try {
      const recorder = new CameraRecorder(stream, () => {
        toast.info('Recording limit reached', `${camera.name} stopped after 30 minutes and is being saved.`);
        void this.stopRecording(camera);
      });
      this.recorders.set(camera.cameraIndex, recorder);
      camera.isRecording = true;
      camera.recordingSeconds = 0;
      this.ensureRecordingTimer();
    } catch {
      toast.error('Recording is not supported in this browser');
    }
  }

  /** Stops recording (if any) and uploads it. */
  private async stopRecording(camera: LiveCamera): Promise<void> {
    const recorder = this.recorders.get(camera.cameraIndex);
    if (!recorder) return;
    this.recorders.delete(camera.cameraIndex);
    camera.isRecording = false;

    const result = await recorder.stop();
    if (!result.video.size) {
      toast.error('Recording is empty', 'No video was received while recording.');
      return;
    }

    camera.uploadProgress = 0;
    try {
      await this.recordingService.upload(
        result.video,
        {
          deviceId: this.deviceId,
          cameraIndex: camera.cameraIndex,
          cameraName: camera.name,
          startedAt: result.startedAt,
          durationSeconds: result.durationSeconds,
        },
        ratio => (camera.uploadProgress = ratio),
      );
      toast.success('Recording saved', `${camera.name} recording is in Saved Recordings.`);
    } catch {
      // The error interceptor already shows the server message.
    } finally {
      camera.uploadProgress = null;
    }
  }

  private ensureRecordingTimer(): void {
    if (this.recordingTimer) return;
    this.recordingTimer = setInterval(() => {
      this.liveCameras.forEach(camera => {
        const recorder = this.recorders.get(camera.cameraIndex);
        if (recorder) camera.recordingSeconds = recorder.elapsedSeconds;
      });
      if (!this.recorders.size) {
        clearInterval(this.recordingTimer);
        this.recordingTimer = undefined;
      }
    }, 1000);
  }

  formatRecordingTime(seconds: number): string {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  @HostListener('document:fullscreenchange')
  @HostListener('document:webkitfullscreenchange')
  onFullscreenChange(): void {
    const element = this.getFullscreenElement();
    if (!element) {
      this.fullscreenCameraIndex = null;
      return;
    }

    const index = Number(element.getAttribute('data-camera-index'));
    this.fullscreenCameraIndex = Number.isFinite(index) ? index : null;
  }

  isCameraFullscreen(camera: LiveCamera): boolean {
    return this.fullscreenCameraIndex === camera.cameraIndex;
  }

  async toggleCameraFullscreen(camera: LiveCamera): Promise<void> {
    if (this.isCameraFullscreen(camera)) {
      await this.exitCameraFullscreen();
      return;
    }

    const card = this.getCameraCard(camera.cameraIndex);
    if (!card) {
      toast.error('Camera viewport is not ready');
      return;
    }

    try {
      await this.requestFullscreen(card);
      this.fullscreenCameraIndex = camera.cameraIndex;
    } catch {
      toast.error('Unable to open full screen');
    }
  }

  cameraStatusLabel(camera: LiveCamera): string {
    if (!camera.isEnabled) {
      return 'Disabled';
    }

    if (camera.isBusy) {
      return camera.isStreaming ? 'Stopping' : 'Starting';
    }

    if (camera.isStreaming) {
      return camera.hasVideo ? 'Live' : (camera.connectionMessage ? 'Connection issue' : 'Waiting');
    }

    return 'Stopped';
  }

  cameraViewportLabel(camera: LiveCamera): string {
    if (!camera.isEnabled) {
      return 'Camera disabled';
    }

    if (camera.isBusy) {
      return camera.isStreaming ? 'Stopping…' : 'Starting…';
    }

    if (camera.isStreaming) {
      return camera.hasVideo ? 'Live' : (camera.connectionMessage || 'Waiting for remote stream');
    }

    return 'Stream stopped';
  }

  async toggleCameraStream(camera: LiveCamera): Promise<void> {
    if (!this.deviceId || !camera.isEnabled || camera.isBusy) {
      return;
    }

    camera.isBusy = true;

    try {
      if (camera.isStreaming) {
        void this.stopRecording(camera);
        if (this.isCameraFullscreen(camera)) {
          await this.exitCameraFullscreen();
        }
        await this.cameraStreamService.stop(this.deviceId, camera.cameraIndex);
        camera.isStreaming = false;
        camera.hasVideo = false;
      } else {
        const video = this.getCameraVideo(camera.cameraIndex);
        const audio = this.getCameraAudio(camera.cameraIndex);
        if (!video || !audio) {
          throw new Error('Camera viewport is not ready');
        }

        console.log('[CameraStream] Camera', {
          deviceId: this.deviceId,
          cameraIndex: camera.cameraIndex,
          name: camera.name,
          isEnabled: camera.isEnabled
        });
        camera.connectionMessage = undefined;
        await this.cameraStreamService.start(
          this.deviceId,
          camera.cameraIndex,
          video,
          audio,
          () => { camera.hasVideo = true; camera.connectionMessage = undefined; },
          (message) => { camera.hasVideo = false; camera.connectionMessage = message; },
          (enabled) => { camera.isAudioConnected = enabled; },
          (message) => { toast.error(message); }
        );
        camera.isStreaming = true;
      }
    } catch (error: unknown) {
      camera.isStreaming = false;
      camera.hasVideo = false;
      const message = error instanceof Error ? error.message : 'Failed to update camera stream';
      toast.error(message);
    } finally {
      camera.isBusy = false;
      this.emitStreamingCount();
    }
  }

  async toggleCameraAudio(camera: LiveCamera): Promise<void> {
    if (!this.deviceId || !camera.isStreaming || camera.isBusy || camera.isAudioBusy) {
      return;
    }

    const enabled = !camera.isAudioConnected;
    camera.isAudioBusy = true;
    try {
      await this.cameraStreamService.setAudioEnabled(this.deviceId, camera.cameraIndex, enabled);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to update camera audio';
      toast.error(message);
    } finally {
      camera.isAudioBusy = false;
    }
  }

  private emitStreamingCount(): void {
    this.streamingCountChange.emit(this.liveCameras.filter(camera => camera.isStreaming).length);
  }

  private mapLiveCameras(cameras: DeviceCameraPayload[] | null | undefined): LiveCamera[] {
    if (!Array.isArray(cameras)) {
      return [];
    }

    return cameras
      .slice()
      .sort((left, right) => Number(left.cameraIndex) - Number(right.cameraIndex))
      .map((camera) => ({
        cameraIndex: Number(camera.cameraIndex),
        name: camera.name?.trim() || `Camera ${camera.cameraIndex}`,
        isEnabled: camera.isEnabled !== false,
        isStreaming: false,
        isBusy: false,
        hasVideo: false,
        isAudioConnected: false,
        isAudioBusy: false,
        isRecording: false,
        recordingSeconds: 0,
        uploadProgress: null,
      }));
  }

  private getCameraVideo(cameraIndex: number): HTMLVideoElement | null {
    return this.cameraVideos?.find(
      (ref) => Number(ref.nativeElement.getAttribute('data-camera-index')) === cameraIndex
    )?.nativeElement ?? null;
  }

  private getCameraAudio(cameraIndex: number): HTMLAudioElement | null {
    return this.cameraAudios?.find(
      (ref) => Number(ref.nativeElement.getAttribute('data-camera-index')) === cameraIndex
    )?.nativeElement ?? null;
  }

  private getCameraCard(cameraIndex: number): HTMLElement | null {
    return this.getCameraVideo(cameraIndex)?.closest('.camera-card') as HTMLElement | null;
  }

  private getFullscreenElement(): HTMLElement | null {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    return (document.fullscreenElement ?? doc.webkitFullscreenElement ?? null) as HTMLElement | null;
  }

  private requestFullscreen(element: HTMLElement): Promise<void> {
    const target = element as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const request = element.requestFullscreen?.bind(element) ?? target.webkitRequestFullscreen?.bind(element);
    if (!request) {
      return Promise.reject(new Error('Fullscreen is not supported'));
    }
    return Promise.resolve(request());
  }

  private exitCameraFullscreen(): Promise<void> {
    const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };
    if (!this.getFullscreenElement()) {
      this.fullscreenCameraIndex = null;
      return Promise.resolve();
    }
    const exit = document.exitFullscreen?.bind(document) ?? doc.webkitExitFullscreen?.bind(document);
    if (!exit) {
      this.fullscreenCameraIndex = null;
      return Promise.resolve();
    }
    return Promise.resolve(exit()).then(() => {
      this.fullscreenCameraIndex = null;
    });
  }
}
