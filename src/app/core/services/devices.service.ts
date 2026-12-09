import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, shareReplay, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { DeviceType } from '../constants/device-type';

export interface DevicePayload {
  siteId?: string | number;
  name: string;
  type: DeviceType;
  tenantIds?: number[];
  code: string;
  status: string;
  installationDate: string;
  mqttHost: string;
  mqttPort: number;
  mqttClientId: string;
  mqttUsername: string;
  mqttPassword: string;
  useTls: boolean;
  keepAliveSeconds: number;
  rmsSubscribeTopic: string;
  aiSubscribeTopic: string;
}

export interface DeviceCameraPayload {
  cameraIndex: number;
  name: string;
  isEnabled: boolean;
}

export interface DeviceInfrastructurePayload {
  rectifierBrand: string;
  rectifierQty: number;
  rectifierCapacity: string;
  batteryBrand: string;
  batteryQty: number;
  batteryCapacity: string;
  solarBrand: string;
  solarQty: number;
  solarCapacity: string;
  generatorBrand: string;
  generatorQty: number;
  generatorCapacity: string;
  rmsSerialNumber: string;
  simCardNumber: string;
  camerasInstalledCount: number;
  cameras: DeviceCameraPayload[];
  aiEhsInstalled: boolean;
  aiSecurityInstalled: boolean;
  powerSources: string[];
}

type DeviceCommandType = 'siren' | 'flash' | 'door' | 'siteLight';

interface DeviceCommandPayload {
  targetId: number;
  action: 0 | 1;
  channel: number;
  durationSeconds: number;
}

const DEVICE_COMMAND_TARGET_IDS: Record<DeviceCommandType, number> = {
  siren: 256,
  flash: 257,
  door: 258,
  siteLight: 260, 
};

function mapDeviceCommand(command: DeviceCommandType, active: boolean): DeviceCommandPayload {
  return {
    targetId: DEVICE_COMMAND_TARGET_IDS[command],
    action: active ? 1 : 0,
    channel: 0,
    durationSeconds: 0,
  };
}

@Injectable({
  providedIn: 'root'
})
export class DevicesService {
  private readonly baseUrl = environment.baseUrl;
  private readonly url = '/Device';

  private maxCamerasPerDevice$?: Observable<number>;

  constructor(private http: HttpClient) {}

  /** Max cameras per device, from the backend. Cached; failures are retried. */
  getMaxCamerasPerDevice(): Observable<number> {
    this.maxCamerasPerDevice$ ??= this.http.get<any>(`${this.baseUrl}${this.url}/camera-settings`).pipe(
      map((response) => Number(response?.data?.maxCamerasPerDevice) || 0),
      catchError((error) => {
        this.maxCamerasPerDevice$ = undefined;
        return throwError(() => error);
      }),
      shareReplay(1)
    );
    return this.maxCamerasPerDevice$;
  }

  // API pages by 10 by default; callers expect the full list.
  getDevices(pageSize = 1000): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}${this.url}`, { params: { pagesize: pageSize } });
  }

  getDeviceById(id: number | string): Observable<any> {
    return this.http.get<any>(`${this.baseUrl}${this.url}/${encodeURIComponent(String(id))}`);
  }

  createDevice(payload: DevicePayload): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}${this.url}`, payload);
  }

  updateDevice(id: number | string, payload: Partial<DevicePayload>): Observable<any> {
    return this.http.put<any>(`${this.baseUrl}${this.url}/${encodeURIComponent(String(id))}`, payload);
  }

  deleteDevice(id: number | string): Observable<any> {
    return this.http.delete<any>(`${this.baseUrl}${this.url}/${encodeURIComponent(String(id))}`);
  }

  // startDeviceListening(id: number | string): Observable<any> {
  //   return this.http.post<any>(`${this.baseUrl}/device/${encodeURIComponent(String(id))}/mqtt/subscribe`, {});
  // }

  // stopDeviceListening(id: number | string): Observable<any> {
  //   return this.http.post<any>(`${this.baseUrl}/device/${encodeURIComponent(String(id))}/mqtt/unsubscribe`, {});
  // }

  sendDeviceCommand(deviceId: number | string, command: DeviceCommandType, active: boolean): Observable<any> {
    return this.http.post<any>(
      `${this.baseUrl}${this.url}/${encodeURIComponent(String(deviceId))}/commands`,
      mapDeviceCommand(command, active)
    );
  }

  updateDeviceInfrastructure(deviceId: number | string, payload: DeviceInfrastructurePayload): Observable<any> {
    return this.http.patch<any>(`${this.baseUrl}/device/${encodeURIComponent(String(deviceId))}/infrastructure`, payload);
  }
}
