export async function exportSheetsToA4PortraitPdf(
  elements: HTMLElement[],
  filename: string
): Promise<void> {
  if (elements.length === 0) return;

  const [{ jsPDF }, { default: html2canvas }] = await Promise.all([
    import('jspdf'),
    import('html2canvas-pro'),
  ]);

  if (document.fonts && typeof document.fonts.ready !== 'undefined') {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed even if font readiness check fails
    }
  }

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidthMm = 210;
  const pageHeightMm = 297;

  for (let i = 0; i < elements.length; i += 1) {
    const el = elements[i];
    const canvas = await html2canvas(el, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      onclone: (_doc, clonedEl) => {
        clonedEl.style.border = 'none';
        clonedEl.style.boxShadow = 'none';
        clonedEl.style.margin = '0';
        clonedEl.style.width = '210mm';
        clonedEl.style.maxWidth = '210mm';
      },
    });

    const imgData = canvas.toDataURL('image/png');
    const ratio = Math.min(pageWidthMm / canvas.width, pageHeightMm / canvas.height);
    const drawWidthMm = canvas.width * ratio;
    const drawHeightMm = canvas.height * ratio;
    const offsetX = (pageWidthMm - drawWidthMm) / 2;

    if (i > 0) {
      pdf.addPage('a4', 'portrait');
    }
    pdf.addImage(imgData, 'PNG', offsetX, 0, drawWidthMm, drawHeightMm, undefined, 'FAST');
  }

  pdf.save(filename);
}
