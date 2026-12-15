export interface PickedContact {
  name: string;
  phone: string;
}

interface NativeContactProperty {
  name?: string[];
  tel?: string[];
}

interface NavigatorWithContacts extends Navigator {
  contacts?: {
    select: (
      properties: Array<'name' | 'tel'>,
      options?: { multiple?: boolean }
    ) => Promise<NativeContactProperty[]>;
  };
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function hasContactsManagerApi(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const nav = navigator as NavigatorWithContacts;
  return (
    'ContactsManager' in window &&
    typeof nav.contacts?.select === 'function'
  );
}

export function isNativeContactPickerSupported(): boolean {
  return hasContactsManagerApi() && !isEmbeddedIframe();
}

export function normalizePhoneInput(raw: string): string {
  const cleaned = raw.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('+62')) {
    return `0${cleaned.slice(3)}`;
  }
  if (cleaned.startsWith('62') && cleaned.length > 9) {
    return `0${cleaned.slice(2)}`;
  }
  if (cleaned.startsWith('8') && cleaned.length >= 8) {
    return `0${cleaned}`;
  }
  return cleaned;
}

export function normalizeContactPhoneForMatch(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62') && digits.length > 9) {
    return `0${digits.slice(2)}`;
  }
  if (digits.startsWith('8') && digits.length >= 8) {
    return `0${digits}`;
  }
  return digits;
}

export async function pickFromDeviceContacts(): Promise<PickedContact | null> {
  const picked = await pickMultipleDeviceContacts(false);
  return picked[0] ?? null;
}

export async function pickMultipleDeviceContacts(
  multiple = true
): Promise<PickedContact[]> {
  if (isEmbeddedIframe()) {
    throw new Error(
      'Sinkronisasi kontak HP langsung diblokir oleh jendela pratinjau (iframe). Buka aplikasi di tab Chrome penuh atau gunakan "Impor File .VCF" / "Tempel Daftar".'
    );
  }

  const nav = navigator as NavigatorWithContacts;
  if (!nav.contacts?.select) {
    throw new Error(
      'Sinkronisasi Kontak HP langsung didukung di Android (Chrome/Edge atau PWA terinstal). Gunakan "Impor File .VCF" atau "Tempel Daftar".'
    );
  }

  let results: NativeContactProperty[];
  try {
    results = await nav.contacts.select(['name', 'tel'], {
      multiple,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (/top frame|securityerror/i.test(msg)) {
      throw new Error(
        'Akses kontak HP hanya diizinkan di tab utama browser (bukan di dalam pratinjau). Ketuk "Buka Tab Penuh" atau gunakan "Impor File .VCF".'
      );
    }
    if (/invalidstateerror|already/i.test(msg)) {
      throw new Error('Jendela pemilihan kontak sedang terbuka.');
    }
    throw new Error(
      'Gagal mengakses kontak HP Android. Pastikan menggunakan Chrome/PWA di tab utama atau impor file .vcf.'
    );
  }

  if (!results || results.length === 0) {
    return [];
  }

  const mapped: PickedContact[] = [];
  for (const entry of results) {
    const name = (entry.name?.[0] ?? '').trim();
    const tels = entry.tel ?? [];
    if (tels.length === 0) {
      if (name) {
        mapped.push({ name, phone: '' });
      }
      continue;
    }
    const rawTel = (tels.find((t) => t && t.trim()) ?? tels[0] ?? '').trim();
    const phone = normalizePhoneInput(rawTel);
    if (name || phone) {
      mapped.push({
        name: name || phone,
        phone,
      });
    }
  }

  return mapped;
}

export function parseBulkTextContacts(text: string): PickedContact[] {
  const lines = text.split(/\r?\n/);
  const parsed: PickedContact[] = [];
  const seen = new Set<string>();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const phoneMatch = line.match(/(?:\+?\d[\d\s\-().]{5,}\d)/);
    let item: PickedContact | null = null;
    if (phoneMatch && phoneMatch[0]) {
      const phone = normalizePhoneInput(phoneMatch[0]);
      const namePart = line
        .replace(phoneMatch[0], ' ')
        .replace(/^[\s,;:|/\-]+|[\s,;:|/\-]+$/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
      if (namePart || phone) {
        item = {
          name: namePart || phone,
          phone,
        };
      }
    } else {
      const cleanName = line.replace(/^[\s,;:|/\-]+|[\s,;:|/\-]+$/g, '').trim();
      if (cleanName) {
        item = { name: cleanName, phone: '' };
      }
    }

    if (item) {
      const phoneKey = normalizeContactPhoneForMatch(item.phone);
      const dedupeKey = phoneKey || `name:${item.name.toLowerCase()}`;
      if (!seen.has(dedupeKey)) {
        seen.add(dedupeKey);
        parsed.push(item);
      }
    }
  }

  return parsed;
}

function decodeQuotedPrintable(input: string): string {
  try {
    const joined = input.replace(/=\r?\n/g, '');
    const bytes: number[] = [];
    for (let i = 0; i < joined.length; i += 1) {
      if (joined[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(joined.slice(i + 1, i + 3))) {
        bytes.push(parseInt(joined.slice(i + 1, i + 3), 16));
        i += 2;
      } else {
        bytes.push(joined.charCodeAt(i));
      }
    }
    return new TextDecoder('utf-8').decode(new Uint8Array(bytes)).trim();
  } catch {
    return input.trim();
  }
}

function unescapeVCardValue(val: string): string {
  return val
    .replace(/\\([,;:\\n])/gi, (_, ch: string) =>
      ch.toLowerCase() === 'n' ? ' ' : ch
    )
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function parseVCardContacts(vcfText: string): PickedContact[] {
  const unfolded = vcfText
    .replace(/=\r?\n/g, '')
    .replace(/\r?\n[ \t]/g, '');
  const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
  const parsed: PickedContact[] = [];
  const seen = new Set<string>();

  for (const card of cards) {
    const lines = card.split(/\r?\n/);
    let name = '';
    const phones: string[] = [];

    for (const line of lines) {
      if (!name && /^(?:item\d+\.)?FN[;:]/i.test(line)) {
        const idx = line.indexOf(':');
        if (idx >= 0) {
          const meta = line.slice(0, idx).toUpperCase();
          const rawVal = line.slice(idx + 1).trim();
          const decoded = meta.includes('QUOTED-PRINTABLE')
            ? decodeQuotedPrintable(rawVal)
            : rawVal;
          name = unescapeVCardValue(decoded);
        }
      } else if (!name && /^(?:item\d+\.)?N[;:]/i.test(line)) {
        const idx = line.indexOf(':');
        if (idx >= 0) {
          const meta = line.slice(0, idx).toUpperCase();
          const rawVal = line.slice(idx + 1);
          const rawParts = rawVal.split(';').map((p) => {
            const trimmed = p.trim();
            if (!trimmed) return '';
            const decoded = meta.includes('QUOTED-PRINTABLE')
              ? decodeQuotedPrintable(trimmed)
              : trimmed;
            return unescapeVCardValue(decoded);
          });
          // Standar vCard N: Family;Given;Middle;Prefix;Suffix
          const [family = '', given = '', middle = '', prefix = '', suffix = ''] =
            rawParts;
          const ordered = [prefix, given, middle, family, suffix].filter(Boolean);
          if (ordered.length > 0) {
            name = ordered.join(' ');
          }
        }
      } else if (/^(?:item\d+\.)?TEL[;:]/i.test(line)) {
        const idx = line.indexOf(':');
        if (idx >= 0) {
          const rawPhone = line.slice(idx + 1).trim();
          const normalized = normalizePhoneInput(rawPhone);
          if (normalized && !phones.includes(normalized)) {
            phones.push(normalized);
          }
        }
      }
    }

    const phone =
      phones.find((p) => p.startsWith('08')) ?? phones[0] ?? '';

    if (name || phone) {
      const cleanName = (name || phone).trim();
      const phoneKey = normalizeContactPhoneForMatch(phone);
      const dedupeKey = phoneKey || `name:${cleanName.toLowerCase()}`;
      if (!seen.has(dedupeKey)) {
        seen.add(dedupeKey);
        parsed.push({
          name: cleanName,
          phone,
        });
      }
    }
  }

  return parsed;
}

function splitCsvRow(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

export function parseCsvContacts(csvText: string): PickedContact[] {
  const cleaned = csvText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length === 0) return [];

  const firstLine = lines[0];
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const delimiter = semiCount > commaCount ? ';' : ',';

  const headerCells = splitCsvRow(firstLine, delimiter).map((h) =>
    h.toLowerCase().trim()
  );
  const looksLikeHeader = headerCells.some((h) =>
    /^(name|nama|given name|first name|full name|phone|mobile|tel|hp|whatsapp|wa|nomor)/.test(
      h
    )
  );

  const parsed: PickedContact[] = [];
  const seen = new Set<string>();

  const pushContact = (rawName: string, rawPhone: string) => {
    const firstPhone = rawPhone
      .split(/::+|\s*[|/;]\s*/)
      .map((p) => normalizePhoneInput(p.trim()))
      .find((p) => p.length >= 6) || normalizePhoneInput(rawPhone);
    const cleanName = rawName.trim() || firstPhone;
    if (!cleanName && !firstPhone) return;
    const phoneKey = normalizeContactPhoneForMatch(firstPhone);
    const dedupeKey = phoneKey || `name:${cleanName.toLowerCase()}`;
    if (!seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      parsed.push({ name: cleanName, phone: firstPhone });
    }
  };

  if (looksLikeHeader) {
    const idxName = headerCells.findIndex(
      (h) => h === 'name' || h === 'full name' || h === 'nama' || h === 'nama pelanggan'
    );
    const idxGiven = headerCells.findIndex(
      (h) => h === 'given name' || h === 'first name' || h === 'nama depan'
    );
    const idxMiddle = headerCells.findIndex(
      (h) => h === 'additional name' || h === 'middle name'
    );
    const idxFamily = headerCells.findIndex(
      (h) => h === 'family name' || h === 'last name' || h === 'nama belakang'
    );
    const phoneIndices = headerCells
      .map((h, i) =>
        /(phone|mobile|tel|hp|whatsapp|wa|nomor)/i.test(h) && !/type/i.test(h)
          ? i
          : -1
      )
      .filter((i) => i >= 0);

    for (let r = 1; r < lines.length; r += 1) {
      const cells = splitCsvRow(lines[r], delimiter);
      const composedName =
        (idxName >= 0 ? cells[idxName] : '') ||
        [
          idxGiven >= 0 ? cells[idxGiven] : '',
          idxMiddle >= 0 ? cells[idxMiddle] : '',
          idxFamily >= 0 ? cells[idxFamily] : '',
        ]
          .filter(Boolean)
          .join(' ');
      const phoneCandidates = phoneIndices
        .map((i) => cells[i] || '')
        .filter(Boolean)
        .join(' :: ');
      if (composedName || phoneCandidates) {
        pushContact(composedName, phoneCandidates);
      }
    }
  } else {
    for (const line of lines) {
      const cells = splitCsvRow(line, delimiter);
      if (cells.length >= 2) {
        pushContact(cells[0] || '', cells.slice(1).join(' :: '));
      } else if (cells[0]) {
        const single = parseBulkTextContacts(cells[0]);
        for (const item of single) {
          pushContact(item.name, item.phone);
        }
      }
    }
  }

  return parsed;
}

export function parseContactsFileContent(
  filename: string,
  text: string
): PickedContact[] {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.vcf') || /BEGIN:VCARD/i.test(text)) {
    return parseVCardContacts(text);
  }
  if (lower.endsWith('.csv')) {
    return parseCsvContacts(text);
  }
  const csvTry = parseCsvContacts(text);
  if (csvTry.length > 0) return csvTry;
  return parseBulkTextContacts(text);
}

export function downloadContactVCard(name: string, phone: string): void {
  const safeName = name.trim() || 'Pelanggan Servis';
  const cleanPhone = phone.trim();
  const vcard = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${safeName}`,
    cleanPhone ? `TEL;TYPE=CELL:${cleanPhone}` : '',
    'END:VCARD',
  ]
    .filter(Boolean)
    .join('\r\n');

  const blob = new Blob([vcard], { type: 'text/vcard;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName.replace(/[^\w\s-]/g, '').trim() || 'kontak'}.vcf`;
  a.click();
  URL.revokeObjectURL(url);
}
