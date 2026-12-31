export type SmcRole =
  | 'HONORARY_CHAIR'
  | 'CHAIR'
  | 'VICE_CHAIR_1'
  | 'VICE_CHAIR_2'
  | 'SECRETARY'
  | 'MEMBER';

export type SmcMemberCategory =
  | 'DIRECTOR'
  | 'TEACHER'
  | 'PARENT'
  | 'LOCAL_AUTHORITY'
  | 'COMMUNITY'
  | 'STUDENT';

export type CmcRole =
  | 'HONORARY_CHAIR'
  | 'CHAIR'
  | 'VICE_CHAIR'
  | 'SECRETARY'
  | 'MEMBER';

export type CmcMemberCategory =
  | 'PARENT'
  | 'COMMUNE_COUNCIL'
  | 'VILLAGE_CHIEF'
  | 'COMMUNITY'
  | 'TEACHER'
  | 'STUDENT'
  | 'HEALTH_OFFICER'
  | 'POLICE'
  | 'OTHER';

export type CmcSubViceOption = '' | 'ទី1' | 'ទី2';

export interface SmcMember {
  id: string;
  role: SmcRole;
  fullName: string;
  gender: 'M' | 'F';
  category: SmcMemberCategory;
  positionTitle?: string; // មុខតំណែង/អង្គភាព
  phone?: string;
  duties?: string; // ភារកិច្ច
  linkedTeacherId?: string;
  notes?: string;
}

export interface CmcMember {
  id: string;
  classCode: string;
  role: CmcRole;
  fullName: string;
  gender: 'M' | 'F';
  category: CmcMemberCategory;
  subViceChair?: CmcSubViceOption; // ក្រោមអនុប្រធាន: ទី1 | ទី2
  phone?: string;
  duties?: string; // ភារកិច្ច
  slotOrder?: number; // 1..2 for VICE_CHAIR, 1..4 for MEMBER in org chart
  linkedTeacherId?: string;
  linkedStudentId?: string;
  notes?: string;
}

export interface CommitteeMeeting {
  id: string;
  scope: 'SMC' | 'CMC';
  classCode?: string;
  meetingNumber: number;
  title: string;
  date: string; // M/D/YYYY
  attendeesCount: number;
  femaleAttendeesCount?: number;
  agenda: string;
  decisions: string;
}

export interface CommitteesStore {
  academicYear: string;
  smcMembers: SmcMember[];
  smcMeetings: CommitteeMeeting[];
  cmcMembers: CmcMember[];
  cmcMeetings: CommitteeMeeting[];
  updatedAt: string;
}
