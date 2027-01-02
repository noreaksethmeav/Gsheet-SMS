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

/**
 * Exports a DOM report element as a high-resolution JPEG image.
 * Expands horizontal scroll containers and disables sticky offsets in the clone
 * so wide tables (such as Score Audit Subject Matrix) are never clipped.
 */
export async function exportElementToJpeg(
  element: HTMLElement,
  filename: string,
  quality = 0.94
): Promise<void> {
  const { default: html2canvas } = await import('html2canvas-pro');

  if (document.fonts && typeof document.fonts.ready !== 'undefined') {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed even if font readiness check fails
    }
  }

  // Measure widest inner table so the cloned container fits all columns comfortably
  let maxInnerWidth = element.scrollWidth;
  element.querySelectorAll('table').forEach((tbl) => {
    if (tbl.scrollWidth > maxInnerWidth) maxInnerWidth = tbl.scrollWidth;
  });
  const targetWidth = Math.max(1200, maxInnerWidth + 48);

  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: '#ffffff',
    logging: false,
    width: targetWidth,
    windowWidth: targetWidth + 64,
    onclone: (_doc, clonedEl) => {
      clonedEl.style.width = `${targetWidth}px`;
      clonedEl.style.maxWidth = 'none';
      clonedEl.style.padding = '24px';
      clonedEl.style.backgroundColor = '#ffffff';
      clonedEl.style.boxSizing = 'border-box';

      // Show JPEG-only letterhead inside the exported image
      clonedEl.querySelectorAll<HTMLElement>('[data-jpeg-header]').forEach((hdr) => {
        hdr.classList.remove('hidden');
        hdr.style.display = 'flex';
      });

      // Hide interactive-only controls inside the capture area
      clonedEl.querySelectorAll<HTMLElement>('[data-jpeg-hide], .no-print').forEach((node) => {
        node.style.display = 'none';
      });

      // Expand horizontal scroll wrappers so no columns are clipped
      clonedEl.querySelectorAll<HTMLElement>('.overflow-x-auto, .overflow-auto').forEach((sc) => {
        sc.style.overflow = 'visible';
        sc.style.maxWidth = 'none';
        sc.style.width = '100%';
      });

      // Flatten sticky cells/headers to avoid overlap artifacts in canvas output
      clonedEl.querySelectorAll<HTMLElement>('.sticky').forEach((st) => {
        st.style.position = 'static';
        st.style.boxShadow = 'none';
      });
    },
  });

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename.toLowerCase().endsWith('.jpg') || filename.toLowerCase().endsWith('.jpeg')
    ? filename
    : `${filename}.jpg`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

