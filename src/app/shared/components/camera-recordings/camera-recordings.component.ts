import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TableModule } from 'primeng/table';
import { ModalDialogComponent } from '../modal-dialog/modal-dialog.component';
import { CameraRecording, CameraRecordingService } from '../../../core/services/camera-recording.service';
import { AuthService } from '../../../core/services/auth.service';
import { AppRole } from '../../../core/constants/roles';
import { toast } from '../../../utils/global-toast';

/** Dialog listing a site's saved recordings, with download and delete. */
@Component({
  selector: 'app-camera-recordings',
  standalone: true,
  imports: [CommonModule, FormsModule, TableModule, ModalDialogComponent],
  templateUrl: './camera-recordings.component.html',
  styleUrl: './camera-recordings.component.css',
})
export class CameraRecordingsComponent implements OnChanges {
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  @Input() deviceId = 0;
  /** Camera choices for the filter. */
  @Input() cameras: Array<{ cameraIndex: number; name: string }> = [];
  /** Camera selected when the dialog opens (0 = all). */
  @Input() cameraIndex = 0;

  recordings: CameraRecording[] = [];
  selectedCamera = 0;
  isLoading = false;
  busyFileId: string | null = null;
  /** Row waiting for "Yes" before deleting. */
  confirmDeleteId: string | null = null;
  readonly canDelete: boolean;

  constructor(
    private recordingService: CameraRecordingService,
    authService: AuthService,
  ) {
    this.canDelete = authService.hasAnyRole([AppRole.SysAdmin, AppRole.Admin, AppRole.Manager]);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['visible'] && this.visible) {
      this.selectedCamera = this.cameraIndex || 0;
      this.load();
    }
  }

  get filteredRecordings(): CameraRecording[] {
    return this.selectedCamera
      ? this.recordings.filter(r => r.cameraIndex === Number(this.selectedCamera))
      : this.recordings;
  }

  load(): void {
    if (!this.deviceId) return;
    this.isLoading = true;
    this.recordingService.list(this.deviceId).subscribe({
      next: list => {
        this.recordings = list;
        this.isLoading = false;
      },
      error: () => {
        this.recordings = [];
        this.isLoading = false;
      },
    });
  }

  download(recording: CameraRecording): void {
    this.busyFileId = recording.fileId;
    this.recordingService.getDownloadLink(recording).subscribe({
      next: link => {
        this.busyFileId = null;
        // The link already tells the browser to save the file.
        const anchor = document.createElement('a');
        anchor.href = link.url;
        anchor.download = link.fileName;
        anchor.rel = 'noopener';
        anchor.click();
      },
      error: () => (this.busyFileId = null),
    });
  }

  remove(recording: CameraRecording): void {
    this.confirmDeleteId = null;
    this.busyFileId = recording.fileId;
    this.recordingService.delete(recording).subscribe({
      next: () => {
        this.busyFileId = null;
        this.recordings = this.recordings.filter(r => r.fileId !== recording.fileId);
        toast.success('Recording deleted');
      },
      error: () => (this.busyFileId = null),
    });
  }

  close(): void {
    this.visible = false;
    this.visibleChange.emit(false);
  }

  cameraLabel(recording: CameraRecording): string {
    return recording.cameraName || this.cameras.find(c => c.cameraIndex === recording.cameraIndex)?.name || `Camera ${recording.cameraIndex}`;
  }

  formatDuration(seconds: number): string {
    const total = Math.round(seconds || 0);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  formatSize(bytes: number): string {
    if (!bytes) return '0 MB';
    const mb = bytes / (1024 * 1024);
    return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
}
