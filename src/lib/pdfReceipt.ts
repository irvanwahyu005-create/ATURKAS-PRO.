import { jsPDF } from 'jspdf';
import type { ServiceReceipt, ShopSettings } from '../types/receipt';
import {
  calculateReceiptTotals,
  formatRupiah,
  formatTanggalSingkat,
  formatWaktuLengkap,
  formatWarrantyLabel,
} from './format';

export function generateReceiptPdfBlob(
  receipt: ServiceReceipt,
  settings: ShopSettings
): { blob: Blob; filename: string } {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  const totals = calculateReceiptTotals(receipt);

  // Header band
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 34, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(settings.shopName || 'ServisNota', margin, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225); // slate-300
  if (settings.shopAddress) {
    doc.text(settings.shopAddress, margin, 20.5, { maxWidth: 110 });
  }
  if (settings.shopPhone) {
    doc.text(`Telp / WA: ${settings.shopPhone}`, margin, 26.5);
  }

  // Receipt No & Date on right of header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(147, 197, 253); // blue-300
  doc.text(receipt.receiptNo, pageWidth - margin, 14, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(226, 232, 240);
  doc.text('NOTA SERVIS ELEKTRONIK', pageWidth - margin, 20.5, {
    align: 'right',
  });
  doc.text(formatWaktuLengkap(receipt.createdAt), pageWidth - margin, 26.5, {
    align: 'right',
  });

  let y = 44;

  // Customer & Device Summary Card
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, y, contentWidth, 34, 2, 2, 'FD');

  const colMid = margin + contentWidth / 2 + 4;

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.text('PELANGGAN', margin + 4, y + 6);
  doc.text('PERANGKAT', colMid, y + 6);

  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(receipt.customerName || '-', margin + 4, y + 12, {
    maxWidth: contentWidth / 2 - 8,
  });
  doc.text(receipt.deviceBrandModel || '-', colMid, y + 12, {
    maxWidth: contentWidth / 2 - 8,
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    receipt.customerPhone ? `WA: ${receipt.customerPhone}` : 'Tanpa nomor WA',
    margin + 4,
    y + 18
  );
  doc.text(
    `${receipt.deviceCategory}${
      receipt.serialOrImei ? ` · SN: ${receipt.serialOrImei}` : ''
    }`,
    colMid,
    y + 18,
    { maxWidth: contentWidth / 2 - 8 }
  );

  doc.text(`Status: ${receipt.status}`, margin + 4, y + 25.5);
  doc.text(`Garansi: ${formatWarrantyLabel(receipt)}`, colMid, y + 25.5);

  if (receipt.technicianName || receipt.estimatedDoneDate) {
    const rightMeta = receipt.estimatedDoneDate
      ? `Est. Selesai: ${formatTanggalSingkat(receipt.estimatedDoneDate)}`
      : '';
    if (receipt.technicianName) {
      doc.text(`Teknisi: ${receipt.technicianName}`, margin + 4, y + 31);
    }
    if (rightMeta) {
      doc.text(rightMeta, colMid, y + 31);
    }
  }

  y += 42;

  // Keluhan & Diagnosis
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('Keluhan / Kerusakan', margin, y);
  y += 4.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  const complaintLines = doc.splitTextToSize(
    receipt.complaint || '-',
    contentWidth
  );
  doc.text(complaintLines, margin, y);
  y += complaintLines.length * 4.5 + 3;

  if (receipt.diagnosis) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('Hasil Cek / Tindakan', margin, y);
    y += 4.5;

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    const diagLines = doc.splitTextToSize(receipt.diagnosis, contentWidth);
    doc.text(diagLines, margin, y);
    y += diagLines.length * 4.5 + 4;
  } else {
    y += 2;
  }

  // Items Table Header
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, contentWidth, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Rincian Jasa & Sparepart', margin + 3, y + 5.5);
  doc.text('Qty', margin + contentWidth - 62, y + 5.5, { align: 'right' });
  doc.text('Harga', margin + contentWidth - 33, y + 5.5, { align: 'right' });
  doc.text('Subtotal', margin + contentWidth - 3, y + 5.5, { align: 'right' });
  y += 10;

  if (receipt.items.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Belum ada rincian biaya (menunggu pengecekan).',
      margin + 3,
      y + 3
    );
    y += 9;
  } else {
    for (const item of receipt.items) {
      if (y > pageHeight - 60) {
        doc.addPage();
        y = 20;
      }
      const descLines = doc.splitTextToSize(
        `${item.description} (${item.type === 'sparepart' ? 'Sparepart' : 'Jasa'})`,
        contentWidth - 72
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(descLines, margin + 3, y + 3);
      doc.text(String(item.qty), margin + contentWidth - 62, y + 3, {
        align: 'right',
      });
      doc.text(
        formatRupiah(item.price),
        margin + contentWidth - 33,
        y + 3,
        { align: 'right' }
      );
      doc.setFont('helvetica', 'bold');
      doc.text(
        formatRupiah(item.qty * item.price),
        margin + contentWidth - 3,
        y + 3,
        { align: 'right' }
      );

      const rowHeight = Math.max(7, descLines.length * 4.5 + 2.5);
      doc.setDrawColor(241, 245, 249);
      doc.line(margin, y + rowHeight, margin + contentWidth, y + rowHeight);
      y += rowHeight + 1.5;
    }
  }

  y += 4;
  // Totals Section
  const summaryX = margin + contentWidth - 76;
  doc.setDrawColor(203, 213, 225);
  doc.line(summaryX, y, margin + contentWidth, y);
  y += 5.5;

  const drawTotalRow = (
    label: string,
    val: string,
    bold = false,
    color: [number, number, number] = [15, 23, 42]
  ) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10 : 8.5);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(label, summaryX, y);
    doc.text(val, margin + contentWidth, y, { align: 'right' });
    y += bold ? 6.5 : 5;
  };

  drawTotalRow('Subtotal', formatRupiah(totals.subtotal), false, [71, 85, 105]);
  if (totals.discount > 0) {
    drawTotalRow(
      'Diskon',
      `-${formatRupiah(totals.discount)}`,
      false,
      [71, 85, 105]
    );
  }
  drawTotalRow('Total Biaya', formatRupiah(totals.grandTotal), true);
  if (totals.dpAmount > 0) {
    drawTotalRow(
      'Uang Muka (DP)',
      formatRupiah(totals.dpAmount),
      false,
      [71, 85, 105]
    );
  }
  if (receipt.paymentStatus === 'Lunas') {
    drawTotalRow('Status Bayar', 'LUNAS', true, [5, 150, 105]);
  } else {
    drawTotalRow(
      'Sisa Tagihan',
      formatRupiah(totals.remaining),
      true,
      [29, 78, 216]
    );
  }

  // Notes & Footer
  y += 4;
  if (receipt.notes || settings.footerNote) {
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, margin + contentWidth, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    if (receipt.notes) {
      doc.setTextColor(51, 65, 85);
      const noteLines = doc.splitTextToSize(
        `Catatan: ${receipt.notes}`,
        contentWidth
      );
      doc.text(noteLines, margin, y);
      y += noteLines.length * 4 + 2;
    }
    if (settings.footerNote) {
      doc.setTextColor(100, 116, 139);
      const footerLines = doc.splitTextToSize(settings.footerNote, contentWidth);
      doc.text(footerLines, margin, y);
    }
  }

  const safeReceiptNo = receipt.receiptNo.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `Nota-${safeReceiptNo}.pdf`;
  const blob = doc.output('blob');
  return { blob, filename };
}

export function downloadReceiptPdf(
  receipt: ServiceReceipt,
  settings: ShopSettings
): string {
  const { blob, filename } = generateReceiptPdfBlob(receipt, settings);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
  return filename;
}

export function isPdfShareSupported(): boolean {
  if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) {
    return false;
  }
  try {
    const testFile = new File(['test'], 'test.pdf', { type: 'application/pdf' });
    return navigator.canShare({ files: [testFile] });
  } catch {
    return false;
  }
}

export async function shareReceiptPdfFile(
  receipt: ServiceReceipt,
  settings: ShopSettings,
  summaryText: string
): Promise<boolean> {
  const { blob, filename } = generateReceiptPdfBlob(receipt, settings);
  const file = new File([blob], filename, { type: 'application/pdf' });
  if (!navigator.share || !navigator.canShare?.({ files: [file] })) {
    return false;
  }
  await navigator.share({
    title: `Nota Servis ${receipt.receiptNo}`,
    text: summaryText,
    files: [file],
  });
  return true;
}
