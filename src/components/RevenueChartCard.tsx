import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import {
  calculateReceiptTotals,
  formatRupiah,
  getLocalDateKey,
  getLocalMonthKey,
} from '../lib/format';
import type { ServiceReceipt } from '../types/receipt';

interface RevenueChartCardProps {
  receipts: ServiceReceipt[];
  selectedPeriod?: string;
  onSelectMonth?: (ym: string) => void;
}

type ChartMode = 'bulanan' | 'harian' | 'mingguan';

interface ChartPoint {
  key: string;
  label: string;
  fullLabel: string;
  uangMasuk: number;
  sisaTagihan: number;
  jumlahNota: number;
}

interface CustomTooltipPayloadItem {
  dataKey?: string;
  value?: number;
  payload?: ChartPoint;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
}

function getStartOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function getStartOfWeekMonday(date: Date): Date {
  const dayStart = getStartOfLocalDay(date);
  const day = dayStart.getDay(); // 0 = Sun, 1 = Mon, ...
  const diff = day === 0 ? -6 : 1 - day;
  dayStart.setDate(dayStart.getDate() + diff);
  return dayStart;
}

function formatAxisRupiah(value: number): string {
  if (value === 0) return '0';
  if (value >= 1_000_000) {
    const jt = value / 1_000_000;
    return `${Number.isInteger(jt) ? jt : jt.toFixed(1).replace('.', ',')}jt`;
  }
  if (value >= 1_000) {
    return `${Math.round(value / 1_000)}rb`;
  }
  return String(value);
}

function getReceiptAmounts(receipt: ServiceReceipt): {
  paid: number;
  pending: number;
} {
  if (receipt.status === 'Dibatalkan') {
    return { paid: 0, pending: 0 };
  }
  const { grandTotal, dpAmount, remaining } = calculateReceiptTotals(receipt);
  if (receipt.paymentStatus === 'Lunas') {
    return { paid: grandTotal, pending: 0 };
  }
  if (receipt.paymentStatus === 'DP') {
    return { paid: dpAmount, pending: remaining };
  }
  return { paid: 0, pending: grandTotal };
}

const CustomTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900">
      <div className="font-bold text-slate-900 dark:text-slate-100">
        {point.fullLabel}
      </div>
      <div className="mt-1.5 space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className="inline-block h-2 w-2 rounded-sm bg-blue-700" />
            Uang Masuk
          </span>
          <span className="font-mono font-bold text-blue-700 tabular-nums dark:text-blue-400">
            {formatRupiah(point.uangMasuk)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className="inline-block h-2 w-2 rounded-sm bg-amber-400" />
            Sisa Tagihan
          </span>
          <span className="font-mono font-semibold text-amber-700 tabular-nums dark:text-amber-400">
            {formatRupiah(point.sisaTagihan)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-1 text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span>Jumlah Nota</span>
          <span className="font-mono font-semibold text-slate-800 tabular-nums dark:text-slate-200">
            {point.jumlahNota} nota
          </span>
        </div>
      </div>
    </div>
  );
};

export const RevenueChartCard: React.FC<RevenueChartCardProps> = ({
  receipts,
  selectedPeriod,
  onSelectMonth,
}) => {
  const [mode, setMode] = useState<ChartMode>('bulanan');

  const { chartData, periodPaidTotal, periodPendingTotal, periodCount } =
    useMemo(() => {
      const now = new Date();
      const shortDateFmt = new Intl.DateTimeFormat('id-ID', {
        day: 'numeric',
        month: 'short',
      });
      const fullDateFmt = new Intl.DateTimeFormat('id-ID', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      const shortMonthFmt = new Intl.DateTimeFormat('id-ID', {
        month: 'short',
        year: '2-digit',
      });
      const fullMonthFmt = new Intl.DateTimeFormat('id-ID', {
        month: 'long',
        year: 'numeric',
      });

      if (mode === 'bulanan') {
        const currentMonthKey = getLocalMonthKey(now);
        const anchorBaseDate = (() => {
          if (selectedPeriod && /^\d{4}-\d{2}$/.test(selectedPeriod)) {
            const fiveMonthsAgoDate = new Date(
              now.getFullYear(),
              now.getMonth() - 5,
              1
            );
            const fiveMonthsAgoKey = getLocalMonthKey(fiveMonthsAgoDate);
            if (
              selectedPeriod > currentMonthKey ||
              selectedPeriod < fiveMonthsAgoKey
            ) {
              const [sy, sm] = selectedPeriod.split('-').map(Number);
              return new Date(sy, (sm || 1) - 1, 1);
            }
          }
          return new Date(now.getFullYear(), now.getMonth(), 1);
        })();

        const buckets = new Map<string, ChartPoint>();
        for (let offset = 5; offset >= 0; offset--) {
          const mDate = new Date(
            anchorBaseDate.getFullYear(),
            anchorBaseDate.getMonth() - offset,
            1
          );
          const key = getLocalMonthKey(mDate);
          buckets.set(key, {
            key,
            label:
              key === currentMonthKey
                ? 'Bulan Ini'
                : shortMonthFmt.format(mDate),
            fullLabel: fullMonthFmt.format(mDate),
            uangMasuk: 0,
            sisaTagihan: 0,
            jumlahNota: 0,
          });
        }

        for (const r of receipts) {
          const created = new Date(r.createdAt);
          if (Number.isNaN(created.getTime())) continue;
          const bucket = buckets.get(getLocalMonthKey(created));
          if (!bucket) continue;
          const { paid, pending } = getReceiptAmounts(r);
          bucket.uangMasuk += paid;
          bucket.sisaTagihan += pending;
          bucket.jumlahNota += 1;
        }

        const list = Array.from(buckets.values());
        return {
          chartData: list,
          periodPaidTotal: list.reduce((s, x) => s + x.uangMasuk, 0),
          periodPendingTotal: list.reduce((s, x) => s + x.sisaTagihan, 0),
          periodCount: list.reduce((s, x) => s + x.jumlahNota, 0),
        };
      }

      if (mode === 'harian') {
        const buckets = new Map<string, ChartPoint>();
        const todayStart = getStartOfLocalDay(now);

        for (let offset = 6; offset >= 0; offset--) {
          const d = new Date(todayStart);
          d.setDate(todayStart.getDate() - offset);
          const key = getLocalDateKey(d);
          buckets.set(key, {
            key,
            label: offset === 0 ? 'Hari Ini' : shortDateFmt.format(d),
            fullLabel: fullDateFmt.format(d),
            uangMasuk: 0,
            sisaTagihan: 0,
            jumlahNota: 0,
          });
        }

        for (const r of receipts) {
          const created = new Date(r.createdAt);
          if (Number.isNaN(created.getTime())) continue;
          const bucket = buckets.get(getLocalDateKey(created));
          if (!bucket) continue;
          const { paid, pending } = getReceiptAmounts(r);
          bucket.uangMasuk += paid;
          bucket.sisaTagihan += pending;
          bucket.jumlahNota += 1;
        }

        const list = Array.from(buckets.values());
        return {
          chartData: list,
          periodPaidTotal: list.reduce((s, x) => s + x.uangMasuk, 0),
          periodPendingTotal: list.reduce((s, x) => s + x.sisaTagihan, 0),
          periodCount: list.reduce((s, x) => s + x.jumlahNota, 0),
        };
      }

      // Mingguan: 6 minggu terakhir (Senin - Minggu)
      const buckets = new Map<string, ChartPoint>();
      const thisMonday = getStartOfWeekMonday(now);

      for (let w = 5; w >= 0; w--) {
        const weekStart = new Date(thisMonday);
        weekStart.setDate(thisMonday.getDate() - w * 7);
        const weekEnd = new Date(weekStart);
        weekEnd.setDate(weekStart.getDate() + 6);

        const key = getLocalDateKey(weekStart);
        const sameMonth = weekStart.getMonth() === weekEnd.getMonth();
        const rangeLabel = sameMonth
          ? `${weekStart.getDate()}–${shortDateFmt.format(weekEnd)}`
          : `${shortDateFmt.format(weekStart)}–${shortDateFmt.format(weekEnd)}`;

        buckets.set(key, {
          key,
          label: w === 0 ? 'Minggu Ini' : rangeLabel,
          fullLabel: `Minggu ${rangeLabel}`,
          uangMasuk: 0,
          sisaTagihan: 0,
          jumlahNota: 0,
        });
      }

      for (const r of receipts) {
        const created = new Date(r.createdAt);
        if (Number.isNaN(created.getTime())) continue;
        const mondayKey = getLocalDateKey(getStartOfWeekMonday(created));
        const bucket = buckets.get(mondayKey);
        if (!bucket) continue;
        const { paid, pending } = getReceiptAmounts(r);
        bucket.uangMasuk += paid;
        bucket.sisaTagihan += pending;
        bucket.jumlahNota += 1;
      }

      const list = Array.from(buckets.values());
      return {
        chartData: list,
        periodPaidTotal: list.reduce((s, x) => s + x.uangMasuk, 0),
        periodPendingTotal: list.reduce((s, x) => s + x.sisaTagihan, 0),
        periodCount: list.reduce((s, x) => s + x.jumlahNota, 0),
      };
    }, [receipts, mode, selectedPeriod]);

  const hasActivity = chartData.some(
    (d) => d.uangMasuk > 0 || d.sisaTagihan > 0 || d.jumlahNota > 0
  );

  return (
    <section
      aria-label="Ringkasan Pendapatan Nota"
      className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5"
    >
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Grafik Pendapatan Nota
            </h2>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {mode === 'bulanan'
                ? '6 bulan terakhir'
                : mode === 'harian'
                ? '7 hari terakhir'
                : '6 minggu terakhir'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Masuk:{' '}
              <strong className="font-mono text-blue-700 tabular-nums dark:text-blue-400">
                {formatRupiah(periodPaidTotal)}
              </strong>
            </span>
            {periodPendingTotal > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Tagihan:{' '}
                  <strong className="font-mono text-amber-700 tabular-nums dark:text-amber-400">
                    {formatRupiah(periodPendingTotal)}
                  </strong>
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{periodCount} nota</span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 sm:justify-end">
          <div className="hidden items-center gap-3 text-xs text-slate-500 dark:text-slate-400 md:flex">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-blue-700" />
              Uang Masuk
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-amber-400" />
              Sisa Tagihan
            </span>
          </div>

          <div
            role="group"
            aria-label="Periode grafik pendapatan"
            className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800"
          >
            {(
              [
                ['bulanan', 'Bulanan'],
                ['mingguan', 'Mingguan'],
                ['harian', 'Harian'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setMode(k)}
                className={`min-h-[32px] rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  mode === k
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="relative mt-4 h-52 w-full min-w-0">
        {!hasActivity && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <span className="rounded-lg border border-slate-200 bg-white/95 px-3.5 py-2 text-xs font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-400">
              Belum ada transaksi pada periode ini
            </span>
          </div>
        )}
        <ResponsiveContainer
          width="100%"
          height="100%"
          minWidth={0}
          minHeight={180}
        >
          <BarChart
            data={chartData}
            margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
            barGap={4}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke="#94a3b8"
              opacity={0.2}
            />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tick={{ fill: '#64748b', fontSize: 11 }}
              dy={6}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tickFormatter={formatAxisRupiah}
              tick={{ fill: '#64748b', fontSize: 11 }}
              width={52}
            />
            <Tooltip
              content={<CustomTooltip />}
              cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
            />
            <Bar
              dataKey="uangMasuk"
              name="Uang Masuk"
              stackId="rev"
              fill="#1d4ed8"
              radius={[0, 0, 4, 4]}
              maxBarSize={42}
              className={mode === 'bulanan' && onSelectMonth ? 'cursor-pointer' : undefined}
              onClick={(entry: unknown) => {
                if (mode !== 'bulanan' || !onSelectMonth) return;
                const payloadKey = (entry as { key?: string; payload?: ChartPoint })
                  ?.key ?? (entry as { payload?: ChartPoint })?.payload?.key;
                if (payloadKey) onSelectMonth(payloadKey);
              }}
            >
              {chartData.map((entry) => {
                const isSelectedMonth =
                  mode === 'bulanan' &&
                  selectedPeriod &&
                  selectedPeriod !== 'semua' &&
                  entry.key === selectedPeriod;
                return (
                  <Cell
                    key={`paid-${entry.key}`}
                    fill={
                      mode === 'bulanan' &&
                      selectedPeriod &&
                      selectedPeriod !== 'semua' &&
                      !isSelectedMonth
                        ? '#93c5fd'
                        : '#1d4ed8'
                    }
                  />
                );
              })}
            </Bar>
            <Bar
              dataKey="sisaTagihan"
              name="Sisa Tagihan"
              stackId="rev"
              fill="#fbbf24"
              radius={[4, 4, 0, 0]}
              maxBarSize={42}
              className={mode === 'bulanan' && onSelectMonth ? 'cursor-pointer' : undefined}
              onClick={(entry: unknown) => {
                if (mode !== 'bulanan' || !onSelectMonth) return;
                const payloadKey = (entry as { key?: string; payload?: ChartPoint })
                  ?.key ?? (entry as { payload?: ChartPoint })?.payload?.key;
                if (payloadKey) onSelectMonth(payloadKey);
              }}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
};
