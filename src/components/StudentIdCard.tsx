import { CheckCircle2 } from 'lucide-react';
import {
  SCHOOL_LOGO_URL,
  SCHOOL_NAME_EN,
  SCHOOL_NAME_KM,
  TRACK_LABELS,
} from '../constants/moeys';
import { buildStudentQrUrl } from '../utils/qrPortal';
import type { SchoolClass, Student } from '../types/school';
import { StudentQrCode } from './StudentQrCode';

export function StudentIdCard({
  student,
  schoolClass,
  academicYear,
  qrSize = 72,
  footerSlot,
}: {
  student: Student;
  schoolClass?: SchoolClass | null;
  academicYear: string;
  qrSize?: number;
  footerSlot?: React.ReactNode;
}) {
  const qrUrl = buildStudentQrUrl(student.studentId);
  const initials = (student.khmerName || student.englishName || student.studentId).slice(0, 2);

  return (
    <div className="rounded-xl border border-[#DFCEB8] bg-white overflow-hidden print-break-avoid shadow-sm">
      {/* Maroon & Gold Header */}
      <div className="bg-[#5C141B] px-3.5 py-2.5 text-white flex items-center justify-between gap-2 border-b-2 border-[#D4A56A]">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={SCHOOL_LOGO_URL}
            alt={SCHOOL_NAME_EN}
            className="h-9 w-9 shrink-0 rounded-full bg-white object-contain p-0.5 ring-1 ring-[#D4A56A]/70"
          />
          <div className="min-w-0">
            <p className="truncate text-xs font-bold leading-tight">{SCHOOL_NAME_KM}</p>
            <p className="truncate text-[10px] text-amber-200">{SCHOOL_NAME_EN}</p>
          </div>
        </div>
        <span className="font-mono text-[10px] text-amber-200 shrink-0">
          {academicYear}
        </span>
      </div>

      {/* Main Card Body: Photo + Info + Scannable QR Code */}
      <div className="p-3.5 flex items-center gap-3">
        {/* Photo Placeholder */}
        <div className="flex h-20 w-16 shrink-0 flex-col items-center justify-center rounded-lg border border-[#E5D7C3] bg-[#FAF6F0] text-[#721821]">
          <span className="text-sm font-bold">{initials}</span>
          <span className="mt-0.5 font-mono text-[9px] text-[#8C7468]">
            {student.classCode}
          </span>
        </div>

        {/* Identity Details */}
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#8C7468]">
            បណ្ណសម្គាល់ខ្លួនសិស្ស · ID Card
          </p>
          <p className="truncate font-bold text-sm text-[#2B1512] leading-snug">
            {student.khmerName}
          </p>
          {student.englishName && (
            <p className="truncate text-[11px] text-[#6A5248]">{student.englishName}</p>
          )}
          <p className="font-mono text-[11px] font-bold text-[#721821] pt-0.5">
            {student.studentId}
          </p>
          <p className="text-[11px] text-[#5A423A]">
            {student.gender === 'F' ? 'Female (ស្រី)' : 'Male (ប្រុស)'} · Class{' '}
            <span className="font-mono font-semibold">{student.classCode}</span>
            {schoolClass ? ` · ${TRACK_LABELS[schoolClass.track].en}` : ''}
          </p>
          <p className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 pt-0.5">
            <CheckCircle2 className="h-3 w-3 shrink-0" />
            <span>{student.status === 'ACTIVE' ? 'Verified Student' : student.status}</span>
          </p>
        </div>

        {/* Scannable QR Code */}
        <div className="shrink-0 flex flex-col items-center gap-1 rounded-lg border border-[#E8DAC6] bg-white p-1.5">
          <StudentQrCode
            value={qrUrl}
            size={qrSize}
            title={`QR code for ${student.studentId}`}
          />
          <span className="font-mono text-[8px] font-semibold text-[#7A6258] tracking-tight">
            SCAN QR
          </span>
        </div>
      </div>

      {/* Verification Strip */}
      <div className="flex items-center justify-between gap-2 border-t border-[#F0E6D8] bg-[#FAF6F0] px-3.5 py-1.5 text-[10px] text-[#6A5248]">
        <span>Portal Login &amp; Attendance Verify</span>
        <span className="font-mono text-[#721821] font-semibold">
          {student.dob || academicYear}
        </span>
      </div>

      {/* Optional Non-Print Action Footer */}
      {footerSlot}
    </div>
  );
}
