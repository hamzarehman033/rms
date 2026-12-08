import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { firstValueFrom, map, Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface CameraRecording {
  deviceId: number;
  fileId: string;
  cameraIndex: number;
  cameraName: string;
  startedAtUtc: string | null;
  durationSeconds: number;
  sizeBytes: number;
  contentType: string;
  recordedBy: string;
}

export interface RecordingUploadInfo {
  deviceId: number;
  fileId: string;
  maxChunkBytes: number;
}

export interface RecordingUploadDetails {
  deviceId: number;
  cameraIndex: number;
  cameraName: string;
  startedAt: Date;
  durationSeconds: number;
}

interface ApiResponse<T> {
  status: string;
  message?: string[];
  data: T;
}

/** Uploads, lists and downloads camera recordings (stored in Azure Blob Storage). */
@Injectable({ providedIn: 'root' })
export class CameraRecordingService {
  private readonly url = `${environment.baseUrl}/CameraRecording`;

  constructor(private http: HttpClient) {}

  list(deviceId?: number, cameraIndex?: number): Observable<CameraRecording[]> {
    const params: Record<string, string> = {};
    if (deviceId) params['deviceId'] = String(deviceId);
    if (cameraIndex) params['cameraIndex'] = String(cameraIndex);
    return this.http
      .get<ApiResponse<CameraRecording[]>>(this.url, { params })
      .pipe(map(response => (Array.isArray(response?.data) ? response.data : [])));
  }

  /**
   * Uploads a finished recording in chunks (the server rejects bodies over ~30 MB).
   * onProgress gets 0..1.
   */
  async upload(video: Blob, details: RecordingUploadDetails, onProgress?: (ratio: number) => void): Promise<CameraRecording> {
    const start = await firstValueFrom(
      this.http.post<ApiResponse<RecordingUploadInfo>>(`${this.url}/uploads`, {
        deviceId: details.deviceId,
        cameraIndex: details.cameraIndex,
        contentType: video.type,
      }),
    );
    const { fileId, maxChunkBytes } = start.data;
    const base = `${this.url}/uploads/${details.deviceId}/${fileId}`;
    const chunkSize = maxChunkBytes > 0 ? maxChunkBytes : 8 * 1024 * 1024;
    const chunkCount = Math.max(1, Math.ceil(video.size / chunkSize));
    const headers = new HttpHeaders({ 'Content-Type': 'application/octet-stream' });

    for (let index = 0; index < chunkCount; index++) {
      const chunk = video.slice(index * chunkSize, (index + 1) * chunkSize);
      await firstValueFrom(this.http.put(`${base}/chunks/${index}`, chunk, { headers }));
      onProgress?.((index + 1) / chunkCount);
    }

    const done = await firstValueFrom(
      this.http.post<ApiResponse<CameraRecording>>(`${base}/complete`, {
        cameraIndex: details.cameraIndex,
        cameraName: details.cameraName,
        chunkCount,
        startedAtUtc: details.startedAt.toISOString(),
        durationSeconds: details.durationSeconds,
      }),
    );
    return done.data;
  }

  /** Returns a short-lived link; the browser downloads the file straight from Azure. */
  getDownloadLink(recording: CameraRecording): Observable<{ url: string; fileName: string }> {
    return this.http
      .get<ApiResponse<{ url: string; fileName: string }>>(`${this.url}/${recording.deviceId}/${recording.fileId}/download`)
      .pipe(map(response => response.data));
  }

  delete(recording: CameraRecording): Observable<unknown> {
    return this.http.delete(`${this.url}/${recording.deviceId}/${recording.fileId}`);
  }
}
