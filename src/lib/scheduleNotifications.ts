import type { ServiceSchedule } from '../types/receipt';

export type ReminderFrequency = 'off' | 'daily' | 'weekly';

export interface ScheduleReminderSettings {
  frequency: ReminderFrequency;
  daysBeforeVisit: number; // 0 = hari ini saja, 1 = H-1, 2 = H-2, 3 = H-3
  reminderHour: number; // jam mulai pengingat harian (default 8)
  lastNotifiedDate: string | null; // YYYY-MM-DD
  lastNotifiedWeek: string | null; // YYYY-Wxx
}

const LS_REMINDER_SETTINGS = 'servisnota_schedule_reminders_v1';

const DEFAULT_REMINDER_SETTINGS: ScheduleReminderSettings = {
  frequency: 'daily',
  daysBeforeVisit: 2,
  reminderHour: 8,
  lastNotifiedDate: null,
  lastNotifiedWeek: null,
};

export function loadReminderSettings(): ScheduleReminderSettings {
  try {
    const raw = localStorage.getItem(LS_REMINDER_SETTINGS);
    if (!raw) return { ...DEFAULT_REMINDER_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<ScheduleReminderSettings>;
    return {
      frequency:
        parsed.frequency === 'off' ||
        parsed.frequency === 'daily' ||
        parsed.frequency === 'weekly'
          ? parsed.frequency
          : 'daily',
      daysBeforeVisit:
        typeof parsed.daysBeforeVisit === 'number' &&
        parsed.daysBeforeVisit >= 0 &&
        parsed.daysBeforeVisit <= 7
          ? parsed.daysBeforeVisit
          : 2,
      reminderHour:
        typeof parsed.reminderHour === 'number' &&
        parsed.reminderHour >= 0 &&
        parsed.reminderHour <= 23
          ? parsed.reminderHour
          : 8,
      lastNotifiedDate:
        typeof parsed.lastNotifiedDate === 'string'
          ? parsed.lastNotifiedDate
          : null,
      lastNotifiedWeek:
        typeof parsed.lastNotifiedWeek === 'string'
          ? parsed.lastNotifiedWeek
          : null,
    };
  } catch {
    return { ...DEFAULT_REMINDER_SETTINGS };
  }
}

export function saveReminderSettings(settings: ScheduleReminderSettings): void {
  try {
    localStorage.setItem(LS_REMINDER_SETTINGS, JSON.stringify(settings));
  } catch {
    // Abaikan kuota penyimpanan
  }
}

export function getTodayLocalIso(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d + days);
  return getTodayLocalIso(dt);
}

export function getIsoWeekKey(now = new Date()): string {
  const date = new Date(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  );
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(
    ((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7
  );
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export type NotificationPermissionState =
  | 'unsupported'
  | 'default'
  | 'granted'
  | 'denied';

export function getNotificationPermissionState(): NotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestPwaNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

export interface DueSchedulesSummary {
  overdue: ServiceSchedule[];
  today: ServiceSchedule[];
  upcoming: ServiceSchedule[];
  allDue: ServiceSchedule[];
}

/**
 * Mengambil jadwal servis yang statusnya masih aktif ('Terjadwal' atau 'Proses')
 * dan sudah melewati tanggal, jatuh tempo hari ini, atau mendekati tanggal kunjungan.
 */
export function getDueActiveSchedules(
  schedules: ServiceSchedule[],
  daysAhead: number
): DueSchedulesSummary {
  const todayIso = getTodayLocalIso();
  const limitIso = addDaysToIso(todayIso, Math.max(0, daysAhead));

  const overdue: ServiceSchedule[] = [];
  const today: ServiceSchedule[] = [];
  const upcoming: ServiceSchedule[] = [];

  for (const s of schedules) {
    if (s.status !== 'Terjadwal' && s.status !== 'Proses') continue;
    if (!s.scheduledDate) continue;

    if (s.scheduledDate < todayIso) {
      overdue.push(s);
    } else if (s.scheduledDate === todayIso) {
      today.push(s);
    } else if (s.scheduledDate <= limitIso) {
      upcoming.push(s);
    }
  }

  const sortByDate = (a: ServiceSchedule, b: ServiceSchedule) =>
    `${a.scheduledDate} ${a.scheduledTime}`.localeCompare(
      `${b.scheduledDate} ${b.scheduledTime}`
    );

  overdue.sort(sortByDate);
  today.sort(sortByDate);
  upcoming.sort(sortByDate);

  return {
    overdue,
    today,
    upcoming,
    allDue: [...overdue, ...today, ...upcoming],
  };
}

function buildNotificationContent(
  summary: DueSchedulesSummary,
  frequency: ReminderFrequency
): { title: string; body: string } {
  const { overdue, today, upcoming, allDue } = summary;
  const parts: string[] = [];
  if (overdue.length > 0) parts.push(`${overdue.length} lewat jadwal`);
  if (today.length > 0) parts.push(`${today.length} hari ini`);
  if (upcoming.length > 0) parts.push(`${upcoming.length} mendekati kunjungan`);

  const previewItems = allDue
    .slice(0, 2)
    .map(
      (s) =>
        `${s.customerName} (${s.deviceBrandModel} · ${s.scheduledDate} ${
          s.scheduledTime || '09:00'
        })`
    )
    .join('; ');

  const extraCount = allDue.length > 2 ? ` +${allDue.length - 2} lainnya` : '';

  const title =
    frequency === 'weekly'
      ? `Rekap Mingguan Jadwal Servis (${allDue.length} aktif)`
      : `Pengingat Jadwal Servis (${allDue.length} aktif)`;

  const body = `${parts.join(', ')}. ${previewItems}${extraCount}`.trim();
  return { title, body };
}

export async function dispatchPwaNotification(
  title: string,
  body: string
): Promise<boolean> {
  if (getNotificationPermissionState() !== 'granted') {
    return false;
  }

  const options: NotificationOptions = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: 'servisnota-schedule-reminder',
    data: { url: '/?mode=jadwal' },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200)),
      ]);
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // Fallback ke Notification constructor standar
  }

  try {
    const notif = new Notification(title, options);
    notif.onclick = () => {
      window.focus();
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

export async function sendScheduleReminderNow(
  schedules: ServiceSchedule[],
  daysAhead?: number,
  frequency: ReminderFrequency = 'daily'
): Promise<{ sent: boolean; count: number; reason?: string }> {
  const settings = loadReminderSettings();
  const windowDays =
    typeof daysAhead === 'number'
      ? daysAhead
      : frequency === 'weekly'
      ? 7
      : settings.daysBeforeVisit;

  const summary = getDueActiveSchedules(schedules, windowDays);
  if (summary.allDue.length === 0) {
    return {
      sent: false,
      count: 0,
      reason:
        'Tidak ada jadwal servis aktif yang mendekati tanggal kunjungan saat ini.',
    };
  }

  if (getNotificationPermissionState() !== 'granted') {
    return {
      sent: false,
      count: summary.allDue.length,
      reason: 'Izin notifikasi PWA belum diaktifkan di browser.',
    };
  }

  const { title, body } = buildNotificationContent(summary, frequency);
  const ok = await dispatchPwaNotification(title, body);
  return {
    sent: ok,
    count: summary.allDue.length,
    reason: ok ? undefined : 'Browser memblokir tampilan notifikasi.',
  };
}

export async function checkAndTriggerScheduledReminder(
  schedules: ServiceSchedule[]
): Promise<{ triggered: boolean; summary: DueSchedulesSummary }> {
  const settings = loadReminderSettings();
  const windowDays =
    settings.frequency === 'weekly' ? 7 : settings.daysBeforeVisit;
  const summary = getDueActiveSchedules(schedules, windowDays);

  if (settings.frequency === 'off' || summary.allDue.length === 0) {
    return { triggered: false, summary };
  }

  if (getNotificationPermissionState() !== 'granted') {
    return { triggered: false, summary };
  }

  const now = new Date();
  const todayIso = getTodayLocalIso(now);
  const weekKey = getIsoWeekKey(now);

  if (settings.frequency === 'daily') {
    if (settings.lastNotifiedDate === todayIso) {
      return { triggered: false, summary };
    }
    if (now.getHours() < settings.reminderHour && summary.overdue.length === 0) {
      return { triggered: false, summary };
    }
  } else if (settings.frequency === 'weekly') {
    if (settings.lastNotifiedWeek === weekKey) {
      return { triggered: false, summary };
    }
  }

  const { title, body } = buildNotificationContent(summary, settings.frequency);
  const sent = await dispatchPwaNotification(title, body);
  if (sent) {
    saveReminderSettings({
      ...settings,
      lastNotifiedDate: todayIso,
      lastNotifiedWeek: weekKey,
    });
  }

  return { triggered: sent, summary };
}
