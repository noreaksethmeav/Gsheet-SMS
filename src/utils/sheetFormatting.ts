/**
 * Google Sheets formatting builder for SATKHS report exports.
 * Applies Khmer OS Battambang (size 10), styled title/metadata banners,
 * table borders, header styling, zebra striping, smart alignments,
 * conditional Pass/Fail & Mention colors, number formats, and fitted column widths.
 */

const FONT_FAMILY = 'Khmer OS Battambang';
const BASE_FONT_SIZE = 10;
const TITLE_FONT_SIZE = 12;

interface SheetColor {
  red: number;
  green: number;
  blue: number;
}

function hex(code: string): SheetColor {
  const clean = code.replace('#', '');
  return {
    red: parseInt(clean.slice(0, 2), 16) / 255,
    green: parseInt(clean.slice(2, 4), 16) / 255,
    blue: parseInt(clean.slice(4, 6), 16) / 255,
  };
}

const COLORS = {
  maroon: hex('#59131A'),
  maroonDark: hex('#3B0D12'),
  goldBorder: hex('#D4A56A'),
  cream: hex('#FAF5EC'),
  zebra: hex('#F8F5F0'),
  white: hex('#FFFFFF'),
  textDark: hex('#0F172A'),
  textMuted: hex('#334155'),
  borderInner: hex('#94A3B8'),
  borderOuter: hex('#59131A'),
  passBg: hex('#ECFDF5'),
  passText: hex('#047857'),
  failBg: hex('#FEF2F2'),
  failText: hex('#B91C1C'),
  mentionB: hex('#0369A1'),
  mentionC: hex('#4338CA'),
  mentionD: hex('#B45309'),
  mentionE: hex('#C2410C'),
};

export interface SheetLayout {
  isReport: boolean;
  isTranscript: boolean;
  bannerRowCount: number;
  headerRowIdx: number;
  dataStartRowIdx: number;
  lastRowIdx: number;
  numCols: number;
  rows: (string | number)[][];
}

function isRowBlank(row: (string | number)[] | undefined): boolean {
  if (!row || row.length === 0) return true;
  return row.every((cell) => String(cell ?? '').trim() === '');
}

/**
 * Inspects a tab's rows to detect banner/title rows, header row, data range,
 * and cleans multi-cell metadata banners (e.g. Checking Scores Row 2) so
 * text never clips across narrow subject columns.
 */
export function prepareSheetForFormatting(
  rawRows: (string | number)[][]
): SheetLayout {
  const rows = rawRows.map((r) => [...r]);
  const numCols = Math.max(1, ...rows.map((r) => r.length));

  // Find a blank separator row within the first 5 rows (used by report exports)
  let blankIdx = -1;
  const searchLimit = Math.min(5, rows.length - 1);
  for (let i = 1; i <= searchLimit; i++) {
    if (isRowBlank(rows[i])) {
      blankIdx = i;
      break;
    }
  }

  const isReport = blankIdx > 0 && blankIdx + 1 < rows.length;
  const headerRowIdx = isReport ? blankIdx + 1 : 0;
  const dataStartRowIdx = headerRowIdx + 1;
  const lastRowIdx = Math.max(dataStartRowIdx, rows.length);

  // Detect Score Transcript (2-column printable blank sheet starting with Kingdom motto)
  const firstCell = String(rows[0]?.[0] ?? '');
  const isTranscript =
    isReport &&
    blankIdx >= 2 &&
    (firstCell.includes('ព្រះរាជាណាចក្រកម្ពុជា') ||
      String(rows[headerRowIdx]?.[0] ?? '') === 'Nº');

  // Merge multi-cell metadata row (e.g. "Period: ខែធ្នូ", "Grade: 7", "Passed: 12 (20.7%)")
  // into a single clean dot-separated string in column A so it never clips over narrow columns.
  if (isReport && !isTranscript) {
    for (let r = 1; r < blankIdx; r++) {
      const nonEmpty = rows[r]
        .map((c) => String(c ?? '').trim())
        .filter((s) => s.length > 0);
      if (nonEmpty.length > 1) {
        rows[r] = [nonEmpty.join('   ·   ')];
      }
    }
  }

  return {
    isReport,
    isTranscript,
    bannerRowCount: isReport ? blankIdx : 0,
    headerRowIdx,
    dataStartRowIdx,
    lastRowIdx,
    numCols,
    rows,
  };
}

/** Estimate rendered pixel width of a string in Khmer OS Battambang size 10 */
function estimateTextWidthPx(text: string): number {
  let width = 0;
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    // Skip combining Khmer vowels/diacritics that stack vertically
    if (code >= 0x17b4 && code <= 0x17d3) continue;
    if (code >= 0x1780 && code <= 0x17ff) {
      width += 8.2;
    } else if (code >= 0x4e00 && code <= 0x9fff) {
      width += 13;
    } else if (ch >= 'A' && ch <= 'Z') {
      width += 7.6;
    } else if (ch >= '0' && ch <= '9') {
      width += 6.8;
    } else {
      width += 6.2;
    }
  }
  return width;
}

type ColKind =
  | 'rank'
  | 'id'
  | 'name'
  | 'gender'
  | 'class'
  | 'average'
  | 'percent'
  | 'mention'
  | 'result'
  | 'score'
  | 'blank_input'
  | 'text';

function classifyColumn(header: string, colIdx: number, rows: (string | number)[][], dataStart: number): ColKind {
  const h = header.trim().toLowerCase();
  if (/^(rank|nº|no\.?|#|ចំ\.?ថ្នាក់|排名)$/.test(h)) return 'rank';
  if (/(student id|អត្តលេខ|学号|^id$)/.test(h)) return 'id';
  if (/(name|គោត្តនាម|នាម|姓名|top student)/.test(h)) return 'name';
  if (/(gender|ភេទ|性别)/.test(h)) return 'gender';
  if (/(^class$|^track$|ថ្នាក់|ផ្នែក)/.test(h)) return 'class';
  if (/(mention|និទ្ទេស|等级)/.test(h)) return 'mention';
  if (/(result|លទ្ធផល|结果)/.test(h)) return 'result';
  if (/(rate|%|ភាគរយ)/.test(h)) return 'percent';
  if (/(avg|average|mean|scaled|ម\.?ភាគ|平均|均分)/.test(h)) return 'average';
  if (/(other|ផ្សេងៗ)/.test(h)) return 'blank_input';
  if (/(total|score|សរុប|总分|最高|highest|evaluated|passed|failed|students|females)/.test(h)) {
    return 'score';
  }

  // Inspect sample data values to classify compact subject columns (e.g. "ខ្មែរ", "គណិត", "រូប")
  let numericCount = 0;
  let sampleCount = 0;
  for (let r = dataStart; r < Math.min(rows.length, dataStart + 20); r++) {
    const raw = rows[r]?.[colIdx];
    const s = String(raw ?? '').trim();
    if (!s || s === '—' || s === '-') continue;
    sampleCount++;
    if (!Number.isNaN(Number(s))) numericCount++;
  }
  if (sampleCount > 0 && numericCount / sampleCount >= 0.7) {
    return 'score';
  }
  if (sampleCount === 0 && h.length <= 12) {
    return 'blank_input';
  }
  return 'text';
}

function getColumnAlignment(kind: ColKind): 'LEFT' | 'CENTER' | 'RIGHT' {
  switch (kind) {
    case 'rank':
    case 'id':
    case 'gender':
    case 'class':
    case 'mention':
    case 'result':
    case 'blank_input':
      return 'CENTER';
    case 'average':
    case 'percent':
    case 'score':
      return 'RIGHT';
    default:
      return 'LEFT';
  }
}

function computeColumnWidthPx(
  colIdx: number,
  kind: ColKind,
  layout: SheetLayout
): number {
  const headerText = String(layout.rows[layout.headerRowIdx]?.[colIdx] ?? '');
  let maxPx = estimateTextWidthPx(headerText) + 24;

  const sampleEnd = Math.min(layout.lastRowIdx, layout.dataStartRowIdx + 80);
  for (let r = layout.dataStartRowIdx; r < sampleEnd; r++) {
    const val = String(layout.rows[r]?.[colIdx] ?? '');
    if (!val) continue;
    maxPx = Math.max(maxPx, estimateTextWidthPx(val) + 20);
  }

  const mins: Record<ColKind, number> = {
    rank: 54,
    id: 108,
    name: 168,
    gender: 50,
    class: 76,
    average: 72,
    percent: 76,
    mention: 66,
    result: 78,
    score: 58,
    blank_input: 68,
    text: 84,
  };
  const maxs: Record<ColKind, number> = {
    rank: 78,
    id: 140,
    name: 245,
    gender: 72,
    class: 120,
    average: 110,
    percent: 100,
    mention: 92,
    result: 105,
    score: 96,
    blank_input: 105,
    text: 240,
  };

  return Math.round(Math.min(maxs[kind], Math.max(mins[kind], maxPx)));
}

function gridRange(
  sheetId: number,
  startRowIndex: number,
  endRowIndex: number,
  startColumnIndex: number,
  endColumnIndex: number
) {
  return {
    sheetId,
    startRowIndex,
    endRowIndex,
    startColumnIndex,
    endColumnIndex,
  };
}

function borderSpec(style: 'SOLID' | 'SOLID_MEDIUM', color: SheetColor) {
  return { style, color };
}

/**
 * Generates Google Sheets API `spreadsheets.batchUpdate` requests to format one tab cleanly.
 */
export function buildSheetFormatRequests(
  sheetId: number,
  layout: SheetLayout
): Record<string, unknown>[] {
  const requests: Record<string, unknown>[] = [];
  const { numCols, headerRowIdx, dataStartRowIdx, lastRowIdx, isReport, isTranscript, bannerRowCount } =
    layout;

  if (layout.rows.length === 0) return requests;

  const totalRows = Math.max(lastRowIdx, 1);

  // 1. Sheet view properties: hide gridlines on official reports & freeze table header row
  requests.push({
    updateSheetProperties: {
      properties: {
        sheetId,
        gridProperties: {
          hideGridlines: isReport,
          frozenRowCount: isTranscript ? 0 : headerRowIdx + 1,
        },
      },
      fields: 'gridProperties.hideGridlines,gridProperties.frozenRowCount',
    },
  });

  // 2. Apply base font Khmer OS Battambang, size 10 across all used rows & columns
  requests.push({
    repeatCell: {
      range: gridRange(sheetId, 0, totalRows, 0, numCols),
      cell: {
        userEnteredFormat: {
          verticalAlignment: 'MIDDLE',
          textFormat: {
            fontFamily: FONT_FAMILY,
            fontSize: BASE_FONT_SIZE,
            foregroundColor: COLORS.textDark,
            bold: false,
          },
        },
      },
      fields:
        'userEnteredFormat(verticalAlignment,textFormat.fontFamily,textFormat.fontSize,textFormat.foregroundColor,textFormat.bold)',
    },
  });

  // 3. Banner / title / metadata rows (for report & transcript sheets)
  if (isReport && bannerRowCount > 0) {
    for (let r = 0; r < bannerRowCount; r++) {
      // Merge across all table columns
      if (numCols > 1) {
        requests.push({
          mergeCells: {
            range: gridRange(sheetId, r, r + 1, 0, numCols),
            mergeType: 'MERGE_ALL',
          },
        });
      }

      const isMainTitle = isTranscript ? r <= 1 : r === 0;
      const isLastBanner = r === bannerRowCount - 1;

      requests.push({
        repeatCell: {
          range: gridRange(sheetId, r, r + 1, 0, numCols),
          cell: {
            userEnteredFormat: {
              backgroundColor: isTranscript ? COLORS.white : COLORS.cream,
              horizontalAlignment: isTranscript ? 'CENTER' : r === 0 ? 'CENTER' : 'CENTER',
              verticalAlignment: 'MIDDLE',
              wrapStrategy: 'WRAP',
              textFormat: {
                fontFamily: FONT_FAMILY,
                fontSize: isMainTitle ? TITLE_FONT_SIZE : BASE_FONT_SIZE,
                bold: isMainTitle,
                foregroundColor: isMainTitle ? COLORS.maroon : COLORS.textMuted,
              },
            },
          },
          fields:
            'userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,wrapStrategy,textFormat)',
        },
      });

      // Row height for banner rows
      requests.push({
        updateDimensionProperties: {
          range: {
            sheetId,
            dimension: 'ROWS',
            startIndex: r,
            endIndex: r + 1,
          },
          properties: {
            pixelSize: isMainTitle ? 34 : 26,
          },
          fields: 'pixelSize',
        },
      });

      // Subtle gold accent border underneath the report banner block
      if (isLastBanner && !isTranscript) {
        requests.push({
          updateBorders: {
            range: gridRange(sheetId, r, r + 1, 0, numCols),
            bottom: borderSpec('SOLID_MEDIUM', COLORS.goldBorder),
          },
        });
      }
    }

    // Compact blank spacer row right above table header
    requests.push({
      updateDimensionProperties: {
        range: {
          sheetId,
          dimension: 'ROWS',
          startIndex: bannerRowCount,
          endIndex: bannerRowCount + 1,
        },
        properties: { pixelSize: 10 },
        fields: 'pixelSize',
      },
    });
  }

  // 4. Table header row styling
  requests.push({
    repeatCell: {
      range: gridRange(sheetId, headerRowIdx, headerRowIdx + 1, 0, numCols),
      cell: {
        userEnteredFormat: {
          backgroundColor: isTranscript ? COLORS.cream : COLORS.maroon,
          horizontalAlignment: 'CENTER',
          verticalAlignment: 'MIDDLE',
          wrapStrategy: 'WRAP',
          textFormat: {
            fontFamily: FONT_FAMILY,
            fontSize: BASE_FONT_SIZE,
            bold: true,
            foregroundColor: isTranscript ? COLORS.maroonDark : COLORS.white,
          },
        },
      },
      fields:
        'userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,wrapStrategy,textFormat)',
    },
  });

  requests.push({
    updateDimensionProperties: {
      range: {
        sheetId,
        dimension: 'ROWS',
        startIndex: headerRowIdx,
        endIndex: headerRowIdx + 1,
      },
      properties: { pixelSize: 32 },
      fields: 'pixelSize',
    },
  });

  // 5. Data rows height & zebra striping
  if (lastRowIdx > dataStartRowIdx) {
    requests.push({
      updateDimensionProperties: {
        range: {
          sheetId,
          dimension: 'ROWS',
          startIndex: dataStartRowIdx,
          endIndex: lastRowIdx,
        },
        properties: { pixelSize: isTranscript ? 22 : 24 },
        fields: 'pixelSize',
      },
    });

    if (!isTranscript) {
      requests.push({
        addBanding: {
          bandedRange: {
            range: gridRange(sheetId, headerRowIdx, lastRowIdx, 0, numCols),
            rowProperties: {
              headerColor: COLORS.maroon,
              firstBandColor: COLORS.white,
              secondBandColor: COLORS.zebra,
            },
          },
        },
      });
    }
  }

  // 6. Full table borders (header + data)
  requests.push({
    updateBorders: {
      range: gridRange(sheetId, headerRowIdx, lastRowIdx, 0, numCols),
      top: borderSpec('SOLID_MEDIUM', COLORS.borderOuter),
      bottom: borderSpec('SOLID_MEDIUM', COLORS.borderOuter),
      left: borderSpec('SOLID_MEDIUM', COLORS.borderOuter),
      right: borderSpec('SOLID_MEDIUM', COLORS.borderOuter),
      innerHorizontal: borderSpec('SOLID', COLORS.borderInner),
      innerVertical: borderSpec('SOLID', COLORS.borderInner),
    },
  });

  // Emphasize bottom border beneath header row
  requests.push({
    updateBorders: {
      range: gridRange(sheetId, headerRowIdx, headerRowIdx + 1, 0, numCols),
      bottom: borderSpec('SOLID_MEDIUM', COLORS.maroonDark),
    },
  });

  // Divider between left and right columns in Score Transcript (5 cols each)
  if (isTranscript && numCols === 10) {
    requests.push({
      updateBorders: {
        range: gridRange(sheetId, headerRowIdx, lastRowIdx, 4, 5),
        right: borderSpec('SOLID_MEDIUM', COLORS.maroon),
      },
    });
  }

  // 7. Per-column alignments, number formats, smart widths & conditional colors
  const headerRow = layout.rows[headerRowIdx] ?? [];
  const dataRowsExist = lastRowIdx > dataStartRowIdx;

  for (let c = 0; c < numCols; c++) {
    const headerText = String(headerRow[c] ?? '');
    const kind = classifyColumn(headerText, c, layout.rows, dataStartRowIdx);
    const widthPx = computeColumnWidthPx(c, kind, layout);

    requests.push({
      updateDimensionProperties: {
        range: {
          sheetId,
          dimension: 'COLUMNS',
          startIndex: c,
          endIndex: c + 1,
        },
        properties: { pixelSize: widthPx },
        fields: 'pixelSize',
      },
    });

    if (!dataRowsExist) continue;

    const align = getColumnAlignment(kind);
    const numberFormat =
      kind === 'average'
        ? { type: 'NUMBER', pattern: '0.00' }
        : kind === 'percent'
          ? { type: 'NUMBER', pattern: '0.0' }
          : kind === 'rank'
            ? { type: 'NUMBER', pattern: '0' }
            : kind === 'score'
              ? { type: 'NUMBER', pattern: '0.##' }
              : null;

    const colRange = gridRange(sheetId, dataStartRowIdx, lastRowIdx, c, c + 1);
    const userEnteredFormat: Record<string, unknown> = {
      horizontalAlignment: align,
    };
    let fields = 'userEnteredFormat.horizontalAlignment';

    if (numberFormat) {
      userEnteredFormat.numberFormat = numberFormat;
      fields += ',userEnteredFormat.numberFormat';
    }

    if (kind === 'rank' || kind === 'average') {
      userEnteredFormat.textFormat = { bold: true };
      fields += ',userEnteredFormat.textFormat.bold';
    }

    requests.push({
      repeatCell: {
        range: colRange,
        cell: { userEnteredFormat },
        fields,
      },
    });

    // Conditional formatting for Result (Pass/Fail) column
    if (kind === 'result') {
      const passTerms = ['ជាប់', 'Pass', 'Passed', '及格'];
      const failTerms = ['ធ្លាក់', 'Fail', 'Failed', '不及格'];
      for (const term of passTerms) {
        requests.push({
          addConditionalFormatRule: {
            index: 0,
            rule: {
              ranges: [colRange],
              booleanRule: {
                condition: { type: 'TEXT_EQ', values: [{ userEnteredValue: term }] },
                format: {
                  backgroundColor: COLORS.passBg,
                  textFormat: { foregroundColor: COLORS.passText, bold: true },
                },
              },
            },
          },
        });
      }
      for (const term of failTerms) {
        requests.push({
          addConditionalFormatRule: {
            index: 0,
            rule: {
              ranges: [colRange],
              booleanRule: {
                condition: { type: 'TEXT_EQ', values: [{ userEnteredValue: term }] },
                format: {
                  backgroundColor: COLORS.failBg,
                  textFormat: { foregroundColor: COLORS.failText, bold: true },
                },
              },
            },
          },
        });
      }
    }

    // Conditional formatting for Mention (A-F) column
    if (kind === 'mention') {
      const mentionColors: Record<string, SheetColor> = {
        A: COLORS.passText,
        B: COLORS.mentionB,
        C: COLORS.mentionC,
        D: COLORS.mentionD,
        E: COLORS.mentionE,
        F: COLORS.failText,
      };
      for (const [grade, fg] of Object.entries(mentionColors)) {
        requests.push({
          addConditionalFormatRule: {
            index: 0,
            rule: {
              ranges: [colRange],
              booleanRule: {
                condition: { type: 'TEXT_EQ', values: [{ userEnteredValue: grade }] },
                format: {
                  textFormat: { foregroundColor: fg, bold: true },
                },
              },
            },
          },
        });
      }
    }
  }

  return requests;
}

/**
 * Spreadsheet-level default format so any blank cells typed into later
 * also inherit Khmer OS Battambang, size 10.
 */
export function buildSpreadsheetDefaultFontProperties() {
  return {
    defaultFormat: {
      textFormat: {
        fontFamily: FONT_FAMILY,
        fontSize: BASE_FONT_SIZE,
      },
    },
  };
}
