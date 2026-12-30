import jsPDF from 'jspdf';
import LogoIcon from '../../image/logo.png';
import type { ReportDetail } from './reportsData';

type ExportFormat = 'csv' | 'pdf';

const formatRate = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? 'Not available'
    : `${value.toFixed(1)}%`;

const formatDate = (value: string) => {
  if (!value) return 'Not available';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
};

const filenamePart = (value: string) =>
  value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'campaign-report';

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value: string | number | null | undefined) {
  const text = value === null || value === undefined ? '' : String(value);
  const safeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replaceAll('"', '""')}"`;
}

function createCsv(report: ReportDetail) {
  const rows: Array<Array<string | number | null | undefined>> = [
    ['PHAUSE SECURITY AWARENESS'],
    ['Campaign performance report'],
    [],
    ['REPORT DETAILS'],
    ['Campaign', report.campaignName],
    ['Campaign ID', report.campaignId],
    ['Report ID', report.id],
    ['Generated', formatDate(report.generatedAt)],
    ['Status', report.status],
    ['Employees targeted', report.totalTargeted],
    [],
    ['ENGAGEMENT METRICS'],
    ['Metric', 'Rate', 'Count'],
    ['Email open rate', formatRate(report.openRate), report.totalOpened],
    ['Click rate', formatRate(report.clickRate), report.totalClicked],
    ['Landing rate', formatRate(report.landingRate), report.totalSubmitted],
    ['Emails sent', '', report.totalSent],
    [],
    ['AI INSIGHT'],
    ['Insight', report.aiInsightFull || report.aiInsightSnippet || 'No AI insight available.'],
    [],
    ['RECOMMENDATIONS'],
    ...(
      report.recommendations.length
        ? report.recommendations.map((recommendation, index) => [`Recommendation ${index + 1}`, recommendation])
        : [['Recommendation', 'No recommendations available.']]
    ),
  ];

  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

const toDataUrl = (src: string): Promise<string> =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      if (!context) {
        reject(new Error('Unable to prepare the Phause logo for the PDF.'));
        return;
      }
      context.drawImage(image, 0, 0);
      resolve(canvas.toDataURL('image/png'));
    };
    image.onerror = () => reject(new Error('Unable to load the Phause logo for the PDF.'));
    image.src = src;
  });

async function createPdf(report: ReportDetail) {
  const logo = await toDataUrl(LogoIcon);
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 17;
  const contentWidth = pageWidth - margin * 2;
  const teal = [20, 174, 166] as const;
  const navy = [18, 35, 52] as const;
  const muted = [91, 107, 121] as const;
  let y = 61;

  const addRunningHeader = () => {
    pdf.addImage(logo, 'PNG', margin, 8, 10, 10);
    pdf.setTextColor(...navy);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.text('PHAUSE', margin + 13, 14);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(...muted);
    pdf.text('CAMPAIGN PERFORMANCE REPORT', pageWidth - margin, 14, { align: 'right' });
    pdf.setDrawColor(...teal);
    pdf.setLineWidth(0.6);
    pdf.line(margin, 21, pageWidth - margin, 21);
  };

  const ensureSpace = (height: number) => {
    if (y + height > pageHeight - 18) {
      pdf.addPage();
      addRunningHeader();
      y = 29;
    }
  };

  const sectionHeading = (title: string) => {
    ensureSpace(12);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(...navy);
    pdf.text(title.toUpperCase(), margin, y);
    pdf.setDrawColor(220, 228, 233);
    pdf.setLineWidth(0.25);
    pdf.line(margin, y + 2, pageWidth - margin, y + 2);
    y += 9;
  };

  const paragraph = (text: string) => {
    const lines = pdf.splitTextToSize(text || 'Not available', contentWidth);
    for (const line of lines) {
      ensureSpace(5);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(54, 68, 80);
      pdf.text(line, margin, y);
      y += 4.5;
    }
    y += 2;
  };

  const detailRow = (label: string, value: string) => {
    const lines = pdf.splitTextToSize(value || 'Not available', contentWidth - 48);
    const rowHeight = Math.max(8, lines.length * 4.2 + 3);
    ensureSpace(rowHeight);
    pdf.setFillColor(247, 249, 250);
    pdf.roundedRect(margin, y - 4.5, contentWidth, rowHeight, 1.5, 1.5, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(...muted);
    pdf.text(label, margin + 3, y);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(...navy);
    pdf.text(lines, margin + 48, y);
    y += rowHeight + 2;
  };

  addRunningHeader();
  const titleLines = pdf.splitTextToSize(report.campaignName || 'Untitled campaign', contentWidth - 10);
  const bannerHeight = Math.max(24, 18 + titleLines.length * 5.5);
  pdf.setFillColor(...navy);
  pdf.roundedRect(margin, 27, contentWidth, bannerHeight, 2, 2, 'F');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(112, 224, 214);
  pdf.text('CAMPAIGN REPORT', margin + 5, 34);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.setTextColor(255, 255, 255);
  pdf.text(titleLines, margin + 5, 42);
  y = 27 + bannerHeight + 9;

  sectionHeading('Report overview');
  detailRow('Report ID', report.id);
  detailRow('Campaign ID', report.campaignId);
  detailRow('Generated', formatDate(report.generatedAt));
  detailRow('Status', report.status.toUpperCase());
  detailRow('Employees targeted', report.totalTargeted.toLocaleString());
  y += 2;

  sectionHeading('Engagement at a glance');
  const metrics = [
    { label: 'OPEN RATE', value: formatRate(report.openRate) },
    { label: 'CLICK RATE', value: formatRate(report.clickRate) },
    { label: 'LANDING RATE', value: formatRate(report.landingRate) },
  ];
  const gap = 4;
  const cardWidth = (contentWidth - gap * 2) / 3;
  metrics.forEach((metric, index) => {
    const x = margin + index * (cardWidth + gap);
    pdf.setFillColor(244, 249, 249);
    pdf.roundedRect(x, y, cardWidth, 21, 2, 2, 'F');
    pdf.setFillColor(...teal);
    pdf.roundedRect(x, y, 1.5, 21, 0.7, 0.7, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7);
    pdf.setTextColor(...muted);
    pdf.text(metric.label, x + 5, y + 7);
    pdf.setFontSize(metric.value.length > 12 ? 10 : 14);
    pdf.setTextColor(...navy);
    pdf.text(metric.value, x + 5, y + 15);
  });
  y += 28;

  const countMetrics = [
    ['Emails sent', report.totalSent],
    ['Emails opened', report.totalOpened],
    ['Link clicks', report.totalClicked],
    ['Landing submissions', report.totalSubmitted],
  ].filter((entry): entry is [string, number] => typeof entry[1] === 'number');
  if (countMetrics.length) {
    sectionHeading('Activity totals');
    countMetrics.forEach(([label, value]) => detailRow(label, value.toLocaleString()));
  }

  sectionHeading('AI analysis');
  paragraph(report.aiInsightFull || report.aiInsightSnippet || 'No AI insight is available for this report.');

  sectionHeading('Recommendations');
  const recommendations = report.recommendations.length
    ? report.recommendations
    : ['No recommendations are available for this report.'];
  recommendations.forEach((recommendation, index) => {
    paragraph(`${index + 1}. ${recommendation}`);
  });

  const pageCount = pdf.internal.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    pdf.setPage(page);
    pdf.setDrawColor(220, 228, 233);
    pdf.setLineWidth(0.25);
    pdf.line(margin, pageHeight - 13, pageWidth - margin, pageHeight - 13);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(...muted);
    pdf.text('Confidential - prepared by Phause', margin, pageHeight - 8);
    pdf.text(`Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
  }

  return pdf.output('blob');
}

export async function exportReportFile(report: ReportDetail, format: ExportFormat) {
  const filename = `${filenamePart(report.campaignName)}-${filenamePart(report.id)}.${format}`;
  if (format === 'csv') {
    downloadBlob(new Blob([createCsv(report)], { type: 'text/csv;charset=utf-8' }), filename);
    return;
  }

  downloadBlob(await createPdf(report), filename);
}
