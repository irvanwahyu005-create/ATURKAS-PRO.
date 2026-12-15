import { reportNetworkReachability } from '../hooks/useOnlineStatus';
import type { BackupPayload, DriveBackupFile } from '../types/receipt';

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const AUTO_BACKUP_FILENAME = 'ServisNota-AutoBackup.json';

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

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Sesi Google Drive telah kedaluwarsa. Silakan masuk ulang.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 12000
): Promise<Response> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    reportNetworkReachability(false);
    throw new Error(
      'Tidak ada koneksi internet. Data tetap tersimpan aman di perangkat dan akan otomatis disinkronkan saat online.'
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
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Gagal mengakses Google Drive (${res.status}). ${errText.slice(0, 180)}`
    );
  }
  return res;
}

export async function listDriveBackups(
  accessToken: string
): Promise<DriveBackupFile[]> {
  const query = encodeURIComponent(
    "name contains 'ServisNota-' and mimeType = 'application/json' and trashed = false"
  );
  const fields = encodeURIComponent('files(id,name,modifiedTime,size)');
  const orderBy = encodeURIComponent('modifiedTime desc');

  const res = await fetchWithTimeout(
    `${DRIVE_FILES_API}?q=${query}&fields=${fields}&orderBy=${orderBy}&pageSize=25`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  await handleDriveResponse(res);
  const data = (await res.json()) as { files?: DriveBackupFile[] };
  return data.files ?? [];
}

export async function findAutoBackupFileId(
  accessToken: string
): Promise<string | null> {
  const query = encodeURIComponent(
    `name = '${AUTO_BACKUP_FILENAME}' and trashed = false`
  );
  const res = await fetchWithTimeout(
    `${DRIVE_FILES_API}?q=${query}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc&pageSize=1`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  await handleDriveResponse(res);
  const data = (await res.json()) as { files?: DriveBackupFile[] };
  return data.files?.[0]?.id ?? null;
}

export async function uploadAutoBackupToDrive(
  accessToken: string,
  payload: BackupPayload,
  knownFileId?: string | null
): Promise<DriveBackupFile> {
  let targetFileId = knownFileId ?? null;
  if (!targetFileId) {
    targetFileId = await findAutoBackupFileId(accessToken);
  }

  const boundary = `servisnota_${Date.now()}`;
  const jsonContent = JSON.stringify(payload, null, 2);

  if (targetFileId) {
    const body = buildMultipartBody(
      { name: AUTO_BACKUP_FILENAME, mimeType: 'application/json' },
      jsonContent,
      boundary
    );
    const patchRes = await fetchWithTimeout(
      `${DRIVE_UPLOAD_API}/${targetFileId}?uploadType=multipart&fields=id,name,modifiedTime,size`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
      }
    );

    if (patchRes.status !== 404) {
      await handleDriveResponse(patchRes);
      return (await patchRes.json()) as DriveBackupFile;
    }
  }

  const createBody = buildMultipartBody(
    {
      name: AUTO_BACKUP_FILENAME,
      mimeType: 'application/json',
      description: 'Auto-backup database nota servis elektronik ServisNota',
    },
    jsonContent,
    boundary
  );
  const createRes = await fetchWithTimeout(
    `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,modifiedTime,size`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: createBody,
    }
  );
  await handleDriveResponse(createRes);
  return (await createRes.json()) as DriveBackupFile;
}

/**
 * Best-effort keepalive PATCH ke file AutoBackup yang sudah ada saat user menutup tab/aplikasi.
 * Browser membatasi body fetch keepalive hingga 64 KB.
 */
export function flushAutoBackupKeepalive(
  accessToken: string,
  payload: BackupPayload,
  knownFileId?: string | null
): boolean {
  if (!knownFileId || typeof fetch !== 'function') return false;
  try {
    const boundary = `servisnota_unload_${Date.now()}`;
    const jsonContent = JSON.stringify(payload);
    const body = buildMultipartBody(
      { name: AUTO_BACKUP_FILENAME, mimeType: 'application/json' },
      jsonContent,
      boundary
    );
    const byteLength = new TextEncoder().encode(body).length;
    if (byteLength > 60 * 1024) {
      return false;
    }
    void fetch(
      `${DRIVE_UPLOAD_API}/${knownFileId}?uploadType=multipart&fields=id`,
      {
        method: 'PATCH',
        keepalive: true,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
      }
    ).catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}

export async function createDriveSnapshot(
  accessToken: string,
  payload: BackupPayload
): Promise<DriveBackupFile> {
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '-',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
  ].join('');
  const fileName = `ServisNota-Snapshot-${stamp}.json`;
  const boundary = `servisnota_snap_${Date.now()}`;
  const body = buildMultipartBody(
    {
      name: fileName,
      mimeType: 'application/json',
      description: 'Snapshot backup manual nota servis elektronik ServisNota',
    },
    JSON.stringify(payload, null, 2),
    boundary
  );

  const res = await fetchWithTimeout(
    `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,modifiedTime,size`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  await handleDriveResponse(res);
  return (await res.json()) as DriveBackupFile;
}

export async function downloadDriveBackup(
  accessToken: string,
  fileId: string
): Promise<BackupPayload> {
  const res = await fetchWithTimeout(`${DRIVE_FILES_API}/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  await handleDriveResponse(res);
  const data = (await res.json()) as BackupPayload;
  if (!data || !Array.isArray(data.receipts)) {
    throw new Error('Format file backup tidak valid.');
  }
  return data;
}

export async function deleteDriveBackup(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetchWithTimeout(`${DRIVE_FILES_API}/${fileId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  await handleDriveResponse(res);
}

export async function uploadReceiptPdfToDrive(
  accessToken: string,
  filename: string,
  pdfBlob: Blob,
  existingFileId?: string | null
): Promise<{ fileId: string; webViewLink: string }> {
  const boundary = `servisnota_pdf_${Date.now()}`;
  const metadata = {
    name: filename,
    mimeType: 'application/pdf',
    description: 'Nota Servis PDF dari ServisNota',
  };

  const metadataPart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
    metadata
  )}\r\n`;
  const fileHeaderPart = `--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`;
  const closingPart = `\r\n--${boundary}--`;
  const bodyBlob = new Blob(
    [metadataPart, fileHeaderPart, pdfBlob, closingPart],
    { type: `multipart/related; boundary=${boundary}` }
  );

  let uploaded: { id: string; webViewLink?: string } | null = null;

  if (existingFileId) {
    const patchRes = await fetchWithTimeout(
      `${DRIVE_UPLOAD_API}/${existingFileId}?uploadType=multipart&fields=id,name,webViewLink`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: bodyBlob,
      }
    );
    if (patchRes.status !== 404) {
      await handleDriveResponse(patchRes);
      uploaded = (await patchRes.json()) as { id: string; webViewLink?: string };
    }
  }

  if (!uploaded) {
    const createRes = await fetchWithTimeout(
      `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,webViewLink`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: bodyBlob,
      }
    );
    await handleDriveResponse(createRes);
    uploaded = (await createRes.json()) as { id: string; webViewLink?: string };
  }

  // Ensure anyone with the link can view the PDF receipt sent via WhatsApp
  await fetchWithTimeout(`${DRIVE_FILES_API}/${uploaded.id}/permissions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      role: 'reader',
      type: 'anyone',
    }),
  }).catch(() => undefined);

  const webViewLink =
    uploaded.webViewLink ||
    `https://drive.google.com/file/d/${uploaded.id}/view?usp=sharing`;

  return {
    fileId: uploaded.id,
    webViewLink,
  };
}

