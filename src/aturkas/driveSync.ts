import { reportNetworkReachability } from '../hooks/useOnlineStatus';
import { DriveAuthExpiredError } from '../lib/googleDrive';
import type { DriveBackupFile } from '../types/receipt';
import type { AturKasBackupPayload } from './types';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
export const ATURKAS_BACKUP_FILENAME = 'aturkas-backup.json';

function buildMultipartBody(
  metadata: Record<string, unknown>,
  contentJson: string,
  boundary: string
): string {
  return [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    contentJson,
    `--${boundary}--`,
  ].join('\r\n');
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 12000
): Promise<Response> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    reportNetworkReachability(false);
    throw new Error(
      'Tidak ada koneksi internet. Data tetap tersimpan aman di perangkat dan siap sinkron saat online.'
    );
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    reportNetworkReachability(true);
    return res;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      reportNetworkReachability(false);
      throw new Error(
        'Koneksi ke Google Drive lambat atau tidak ada internet. Data tetap aman tersimpan secara lokal.'
      );
    }
    if (err instanceof TypeError) {
      reportNetworkReachability(false);
      throw new Error(
        'Tidak ada koneksi internet. Data tetap tersimpan aman di perangkat dan siap sinkron saat online.'
      );
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

async function handleDriveResponse(res: Response) {
  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Gagal mengakses Google Drive (${res.status}). ${text.slice(0, 160)}`);
  }
  return res;
}

export async function listAturKasDriveFiles(
  accessToken: string
): Promise<DriveBackupFile[]> {
  const query = encodeURIComponent(
    "name = 'aturkas-backup.json' and trashed = false"
  );
  const fields = encodeURIComponent('files(id,name,modifiedTime,size)');
  const orderBy = encodeURIComponent('modifiedTime desc');

  const res = await fetchWithTimeout(
    `${DRIVE_FILES_API}?q=${query}&fields=${fields}&orderBy=${orderBy}&pageSize=10`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  await handleDriveResponse(res);
  const data = (await res.json()) as { files?: DriveBackupFile[] };
  return data.files ?? [];
}

export async function findAturKasBackupFileId(
  accessToken: string
): Promise<string | null> {
  const files = await listAturKasDriveFiles(accessToken);
  return files[0]?.id ?? null;
}

export async function uploadAturKasBackupToDrive(
  accessToken: string,
  payload: AturKasBackupPayload,
  existingFileId?: string | null
): Promise<string> {
  const jsonString = JSON.stringify(payload, null, 2);
  let targetFileId = existingFileId || null;

  if (!targetFileId) {
    targetFileId = await findAturKasBackupFileId(accessToken);
  }

  if (targetFileId) {
    const res = await fetchWithTimeout(
      `${DRIVE_UPLOAD_API}/${targetFileId}?uploadType=media`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: jsonString,
      }
    );

    if (res.status === 404) {
      targetFileId = null;
    } else {
      await handleDriveResponse(res);
      const data = (await res.json()) as { id: string };
      return data.id;
    }
  }

  const boundary = `aturkas_boundary_${Date.now()}`;
  const body = buildMultipartBody(
    {
      name: ATURKAS_BACKUP_FILENAME,
      mimeType: 'application/json',
      description: 'Cadangan data keuangan AturKas (offline-first PWA)',
    },
    jsonString,
    boundary
  );

  const res = await fetchWithTimeout(`${DRIVE_UPLOAD_API}?uploadType=multipart`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  await handleDriveResponse(res);
  const data = (await res.json()) as { id: string };
  return data.id;
}

export async function downloadAturKasBackupFromDrive(
  accessToken: string,
  fileId: string
): Promise<AturKasBackupPayload> {
  const res = await fetchWithTimeout(`${DRIVE_FILES_API}/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  await handleDriveResponse(res);
  const parsed = (await res.json()) as AturKasBackupPayload;
  if (!parsed || !Array.isArray(parsed.transactions)) {
    throw new Error('Format file aturkas-backup.json tidak valid.');
  }
  return parsed;
}

export async function deleteAturKasBackupFromDrive(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetchWithTimeout(`${DRIVE_FILES_API}/${fileId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  await handleDriveResponse(res);
}
