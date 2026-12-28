# Two-Way Teacher Assignment Sync & Score Input Alignment

Keep every teacher’s **Teacher Profile**, **User Account** (and pre-authorized invite record), and **Score Input** menu strictly aligned so editing assigned classes or subject in one place automatically updates the other, with a one-click tool to reconcile existing mismatches.

## User Review & Critical Decisions

> [!IMPORTANT]
> The decisions below reflect your Phase 1 answers and govern the entire implementation.

- **Confirmed Decision 1 — Two-way automatic sync**: Saving assigned classes or subject from either the Teacher Profile modal or the User Account modal automatically updates both records (plus any matching pre-authorized staff account when edited by a Super Admin).
- **Confirmed Decision 2 — One-click reconciliation button**: Existing teachers whose profile and user account currently disagree will be flagged and reconciled via a dedicated **Sync Teacher Accounts** button with a clear preview count of mismatched records.
- **Confirmed Decision 3 — Strict Score Input scope**: Teachers see **only** their synced assigned classes and assigned subject in the Score Input menu—stale leftover classes from an out-of-sync record will no longer sneak in.
- **Reconciliation Priority Default**: When clicking the one-click sync button on an existing mismatch, **Teacher Profile** (`teachingClasses` and `subject`) will serve as the primary source whenever the profile has explicit classes listed; if the profile has no classes yet, it pulls from the **User Account** (`assignedClasses` and `assignedSubjects`).

## 1. Overview & Core Concept

- **What It Does**: Eliminates the current split where Teacher Profiles and Teacher User Accounts store assigned classes and subjects independently. Going forward, both records stay identical automatically on every save, mismatched legacy records can be aligned in one click, and the Score Input menu honors only the synced assignment.
- **Target Audience / Persona**: Super Admins, Co-Admins, and Principals managing teacher assignments, plus Teachers entering exam scores on desktop and mobile.
- **Key Value**: Removing or adding a class once immediately updates the teacher’s account and Score Input menu—preventing teachers from seeing wrong classes, missing newly assigned classes, or accidentally entering scores for rooms they no longer teach.

## 2. User Experience & Visual Design

- **Key User Flows**:
  1. **Edit Teacher Profile → Auto-Sync User Account**: Admin opens a teacher’s edit modal (e.g., History teacher with `10D, 10E, 10F, 10G(CL1), 12A, 12B, 12C`), toggles classes or subject, and clicks **Save**. Both the teacher directory profile and the linked user account (and pre-authorized invite if present) update together in one smooth action, showing a clear confirmation toast naming whether the linked account was also synced.
  2. **Edit User Account → Auto-Sync Teacher Profile**: Admin edits a teacher account inside **Accounts & Roles**, changes assigned classes or subject, and clicks **Save**. Both the user account and the linked teacher directory profile update together immediately, keeping the teacher’s class list, primary grade/class, and subject in lockstep.
  3. **One-Click Reconciliation for Existing Mismatches**: In both **Teachers & Staff** and **Accounts & Roles**, admins see a clean status pill/button when any teacher profile and user account disagree (for example, `Sync Teacher Accounts (4)`). Clicking it aligns all mismatched pairs in a single batch and displays a summary toast (`Synced X teacher profiles & accounts`).
  4. **Score Input Alignment**: When a teacher opens **Score Input**, the class dropdown and subject selector display **only** their synced assigned classes (respecting community-class locks) and synced assigned subject. If a teacher has multiple assigned subjects, each subject filters to its own assigned classes cleanly.
- **Visual Identity & Theme**:
  - Matches the existing school management aesthetic: warm cream background (`#FAF6EE`), maroon primary accent (`#8C1D28`), crisp slate borders, and emerald confirmation states (`#059669`).
  - Reuses the existing Khmer/English bilingual labels, button rhythm, and modal layout—no jarring visual overhaul.
- **Interactive Feedback & Cleanliness**:
  - Shows a compact amber sync badge only when mismatches exist, flipping to an emerald confirmation toast once synced.
  - Displays a gentle note inside both edit modals when a linked record is detected (e.g., `Linked account will sync automatically` / `Linked teacher profile will sync automatically`).
  - Cleans up stray duplicate room chips (such as legacy/non-matching room codes alongside real school rooms) in the Teacher Profile class grid so admins always toggle exact valid class codes.
  - Also removes stale leftover `"ALL"` access when a teacher has explicit classes assigned, preventing unintended access to every room.

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Exact Matching Over Silent Unioning**
  - *Chosen Approach*: Remove a class once and it disappears everywhere—Score Input stops combining old leftover lists from the profile and user account.
  - *Why*: Unioning masked bugs where removing a class from the Teacher Profile left it visible in Score Input because the User Account still listed it.
  - *Alternatives Considered*: Keeping union logic (rejected because deletions never took effect in Score Input).
- **Decision 2 — Explicit One-Click Sync Instead of Background Auto-Write**
  - *Chosen Approach*: Detect mismatches purely in memory and write updates only when an admin clicks **Sync Teacher Accounts** or saves an individual teacher/account.
  - *Why*: Respects Firestore write quota efficiency and ensures admins have full visibility before reconciling legacy records.
  - *Alternatives Considered*: Automatic silent writes on every page load (rejected due to unnecessary database writes and lack of admin control).
- **Decision 3 — Preserve Multi-Subject Teacher Mappings**
  - *Chosen Approach*: When editing **classes only** for a multi-subject teacher, keep their existing subject list and update their per-subject class mapping cleanly instead of flattening them down to one subject.
  - *Why*: Prevents accidental data loss for teachers who cover more than one subject (e.g., Physics + Chemistry).
- **Decision 4 — Role-Safe Pre-Authorized Account Sync**
  - *Chosen Approach*: Super Admins sync all three layers (Teacher Profile, Active User Account, and Pre-Authorized Invite). Co-Admins and Principals sync Teacher Profile and Active User Account cleanly without triggering permission errors on Super-Admin-only pre-authorized invites.
  - *Why*: Matches existing database security rules exactly with zero rule weakening needed.

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

- **Architecture & Sync Flow Diagram**:

```text
┌─────────────────────────────┐         ┌──────────────────────────────┐
│   Teachers & Staff Modal    │         │  Accounts & Roles Edit Modal │
│  (Classes, Subject, Role)   │         │ (Classes, Subject, TeacherID)│
└──────────────┬──────────────┘         └──────────────┬───────────────┘
               │ Save                                  │ Save
               ▼                                       ▼
┌──────────────────────────────────────────────────────────────────────┐
│                Shared Two-Way Assignment Sync Layer                  │
│  • Matches linked records by Teacher ID first, then normalized name  │
│  • Normalizes class codes & subject codes (Khmer/English → code)     │
│  • Detects mismatched pairs in memory for one-click batch sync       │
└───────────────┬──────────────────────┬───────────────────────┬───────┘
                │                      │                       │
                ▼                      ▼                       ▼
     ┌──────────────────┐   ┌────────────────────┐   ┌──────────────────┐
     │ Teacher Directory│   │ Active User Account│   │ Pre-Auth Invite  │
     │ teachingClasses  │   │  assignedClasses   │   │ assignedClasses  │
     │ subject, grade   │   │  assignedSubjects  │   │ assignedSubjects │
     └────────┬─────────┘   └──────────┬─────────┘   └──────────────────┘
              │                        │
              └───────────┬────────────┘
                          ▼
             ┌─────────────────────────┐
             │     Score Input Menu    │
             │ Strictly synced classes │
             │  & assigned subject(s)  │
             └─────────────────────────┘
```

- **Data Model & Matching Rules**:
  - **Link Resolution**: Match a Teacher Profile to a User Account (and Pre-Authorized Invite) using exact `teacherId` first, falling back to normalized Khmer/English full name only when no explicit `teacherId` link exists.
  - **Canonical Values**:
    - Class codes are trimmed, uppercased, deduplicated, and sorted cleanly (preserving valid parentheses such as `10G(CL1)` and `12F(CL2)`).
    - Subject values are normalized to canonical codes (e.g., `history`, `art`, `khmer`, `agriculture`) while keeping human-readable Khmer labels in the Teacher Profile display.
    - Single-subject teachers always have `assignedSubject: <code>` and `assignedSubjects: [<code>]`; clearing `'ALL'` when explicit rooms exist.
- **Interactive Component & State Mapping**:
  - **Edit Teacher Profile Submit**: Updates the Teacher Profile document, then immediately calls the sync helper to update any matching Active User Account (and Pre-Authorized Invite for Super Admin), refreshes shared state, and displays a sync confirmation toast.
  - **Edit User Account Submit**: Updates the Active User Account document, then immediately updates the linked Teacher Profile’s `teachingClasses`, `grade`, `homeroomClass` (only if empty or removed from list), and `subject` (for single-subject assignments), refreshes shared state, and shows a confirmation toast.
  - **One-Click Sync Button**: Computes mismatched teacher/account pairs in memory, displays the live count badge, and executes batched updates respecting role permissions when clicked, followed by a state refresh and summary toast.
  - **Score Input Filter**: Resolves allowed classes directly from the linked Teacher Profile when present (strictly respecting explicit edits without unioning stale account classes), falls back to account `assignedClasses` when no directory profile exists, and enforces strict single/multi-subject filtering without falling back to `'ALL'` unexpectedly.
  - **Error Recovery**: If the primary save succeeds but a linked secondary sync fails (e.g., temporary network issue), surface an informative warning naming which linked record still needs syncing via the one-click sync button so no edit is silently lost.
- **Security Rules Compatibility**:
  - Uses only fields already permitted by the existing Firestore security rules for `teachers`, `users`, and `preAuthorizedUsers`—no rule changes or privilege expansions required.
