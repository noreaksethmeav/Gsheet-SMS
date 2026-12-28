# Multi-Criteria Filtering & Grade-Wide Analytics for Menus 2, 4, and 5

Upgrade **2. Checking Scores (`២. ផ្ទៀងផ្ទាត់ពិន្ទុ`)**, **4. Ranking Report (`៤. របាយការណ៍ចំណាត់ថ្នាក់`)**, and **5. Summary A–F (`៥. បូកសរុបនិទ្ទេស`)** with a unified multi-criteria filter panel supporting multi-class/grade-wide scope, semester & track filtering, student/performance filters, subject focus mode, combined rankings with per-class breakdown, and filter-aware exports.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> All four core product choices below were confirmed during clarification. Review the recommended behavioral defaults before proceeding to implementation.

- **Confirmed Scope & Period Criteria**: Add **Grade Level** (`All Grades`, `Grade 7`–`12`), **Class** (`All Classes`, `All — Grade X`, or any individual room), **Semester** (`All`, `Semester 1`, `Semester 2`), and **Curriculum Track** (`All Tracks`, `General`, `Science`, `Social`) across all three menus.
- **Confirmed Student & Performance Filters**: Add **Gender** (`All`, `Male`, `Female`), **Student Name / ID Search**, **Mention Grade** (`All`, `A`–`F`), **Pass / Fail Status** (`All`, `Passed ≥25`, `Failed <25`, `No Score`), **Top-N Rank** (`All`, `Top 3`, `Top 5`, `Top 10`), and **Subject Filter** (`All Subjects` or focus on a single subject).
- **Confirmed Multi-Class Aggregation**: When viewing `All Classes` or `All — Grade X` in **Ranking Report** and **Summary A–F**, compute a **combined ranking across all selected classes** alongside a dedicated **per-class comparison breakdown table**.
- **Confirmed Export Behavior**: CSV, Excel (`.xlsx`), Google Sheets, and Print views will export **only the currently filtered dataset**, including active filter criteria in the report header/metadata so printed or shared sheets remain self-documenting.
- **Recommended Default — Subject Focus Mode**: When a single **Subject** is selected (instead of `All Subjects`), Menu 2 highlights and sorts by that subject's score/mention, Menu 4 ranks students by that subject's score (using MoEYS 50-point subject mention scale) and updates KPIs/charts to reflect that subject, and Menu 5 filters the A–F matrix and charts to that subject (plus its per-class breakdown when multiple classes are selected).

---

## 1. Overview & Core Concept

- **What It Does**: Brings the rich multi-criteria filtering already available in Menu 3 (Score Audit) into Menus 2, 4, and 5, while adding performance-oriented filters (Mention, Pass/Fail, Top-N, Subject focus) and grade-wide/school-wide multi-class aggregation.
- **Target Audience / Persona**: Principals, administrators, registrars, and homeroom/subject teachers who need to verify scores, identify top performers or at-risk students across an entire grade or track, inspect a single subject across multiple rooms, and export targeted reports for official MoEYS submissions or parent meetings.
- **Key Value**: Eliminates the tedious workflow of opening classes one by one—staff can slice an entire grade (e.g., all Grade 12 Science female students with Mention A/B, or Top 10 in Mathematics across Grade 9) in two clicks and immediately print or export that exact slice.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Multi-Criteria Filtering (Consistent Across Menus 2, 4, and 5)**:
   - A structured filter panel sits directly below the page header with a quiet header row (`Filter Criteria`, active filter count as clean inline text, and a single `Reset Filters` button when any filter is non-default).
   - **Row 1 — Scope & Period (4 columns on desktop)**: `Grade Level`, `Class` (grouped by grade with `All Classes` and `All — Grade X` options), `Curriculum Track` (`All`, `General`, `Science`, `Social`), and `Semester` (`All`, `Semester 1`, `Semester 2`) paired with `Exam Period` (automatically scoped to the chosen semester, while still supporting Semester 1/2 Aggregate & Annual periods).
   - **Row 2 — Student & Performance Filters (4 columns on desktop)**: `Subject Focus`, `Gender`, `Mention Grade (A–F)`, and `Pass / Fail Status`.
   - **Row 3 — Precision Controls**: Live `Student Name / ID Search` input (with clear button) alongside a segmented `Top-N Rank` selector (`All` | `Top 3` | `Top 5` | `Top 10`).
   - Selecting a Grade or Track automatically narrows the Class dropdown and preserves valid selections without jarring dead states.

2. **Menu 2 — Checking Scores (`២. ផ្ទៀងផ្ទាត់ពិន្ទុ`)**:
   - In **Single-Class Mode**: Keeps the full subject-by-subject matrix and official 2-Panel Honor Roll view, now dynamically narrowed by Gender, Mention, Pass/Fail, Top-N, Subject Focus, and Search. Clicking any student still opens their printable Individual Report Card.
   - In **Multi-Class / Grade-Wide Mode**: Adds a `Class` column next to student identity, dynamically computes the union of enabled subjects across selected classes (showing `—` where a subject does not apply to a class's track), computes combined competition ranks across the selected cohort, and adapts the 2-Panel Honor Roll header to display the grade/track scope.
   - When a **Single Subject** is selected: Highlights that subject column (or switches to a clean focused view showing `Rank`, `Class`, `ID`, `Name`, `Gender`, `Subject Score / Max`, `Mention`, `Result`), making subject teacher verification effortless.

3. **Menu 4 — Ranking Report (`៤. របាយការណ៍ចំណាត់ថ្នាក់`)**:
   - **5-Metric KPI Strip**: Dynamically updates to reflect the active filtered cohort (Total Students, Passed count & %, Failed count & %, Females Passed count & %, Cohort Avg / Highest — switching cleanly to subject score metrics when a single subject is focused).
   - **3 Visual Charts**: Mention A–F Distribution, Subject Mean Scores (or Per-Class Mean Scores when a single subject is selected across multiple classes!), and Pass / Fail Ratio—all reacting live to active filters.
   - **Combined Ranking Table**: Displays combined competition rank (`#1`, `#2`, ...), `Class` column (shown automatically in multi-class mode), Student ID, Khmer Name, Gender, Total (or focused Subject Score), Average, Mention, and Result.
   - **Per-Class Breakdown Section (Multi-Class Mode)**: Positioned directly above or below the combined ranking table—summarizes each included class side-by-side (`Class`, `Track`, `Total`, `Females`, `Passed`, `Failed`, `Pass Rate %`, `Class Avg`, `Highest Avg`, `Top Student`) with click-to-drill-down into any single class.

4. **Menu 5 — Summary A–F (`៥. បូកសរុបនិទ្ទេស`)**:
   - **Cohort Summary Charts**: Per-subject stacked A–F distribution chart and overall A–F doughnut chart calculated strictly over the filtered student cohort.
   - **Per-Subject A–F Matrix**: Shows `Total` and `Female` counts across Grades A–F for each subject (or the single selected subject when Subject Focus is active) plus the `Overall Summary` footer row.
   - **Per-Class A–F Breakdown Table (Multi-Class Mode)**: Summarizes every included class's overall (or focused-subject) A–F distribution (`Class`, `Evaluated`, `A (Tot/F)` through `F (Tot/F)`, `Pass Rate %`) so principals can compare room performance at a glance.

5. **Filter-Aware Exports**:
   - Every export action (`CSV`, `Excel`, `Google Sheets` with confirmation modal, and `Print`) reads directly from the filtered rows/summary currently on screen.
   - Export filenames and sheet headers include the active scope and filter summary (e.g., `Grade 12 · Science · Female · Top 10`) so exported records are unambiguous.

### Visual Identity & Theme

- **Aesthetic Direction**: Clean, high-density academic SaaS dashboard aligned seamlessly with the school's existing emerald-and-slate identity and Khmer + English bilingual clarity.
- **Color Palette & Mood**: Preserves the established 60-30-10 neutral canvas (`#FFFFFF` surfaces on cool slate background), hairline `1px` borders (`border-slate-200`), emerald primary accents (`#059669`) strictly for active controls and pass indicators, amber (`#D97706`) for mid-tier mentions, and rose/crimson (`#DC2626`) for fail/alert states—always paired with explicit text labels (never color alone).
- **Typography & Hierarchy**: Preserves the existing Khmer (`Noto Sans Khmer`) and display/body pairing with strict tabular numerals (`font-mono tabular-nums`) on all scores, ranks, averages, percentages, and A–F counts for rock-solid vertical alignment.
- **Component Styling & Layout**: Single-elevation flat cards with subtle `1px` borders (no cards-within-cards, no thick left accent stripes). Metadata in headers and filter summaries renders as clean unboxed inline text separated by `·` rather than pill clusters; interactive controls (such as the `Top-N` segmented selector and `Reset Filters` button) use crisp single-line button states (`whitespace-nowrap shrink-0`).
- **Interactive Feedback & States**: Smooth sub-200ms client-side filter recalculation; dedicated loading state when fetching multi-class score sheets; informative empty states when a filter combination matches 0 students—always including a one-click `Reset Filters` recovery action.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Client-Side Multi-Class Computation vs. Backend Aggregation**
  - *Chosen Approach*: Load score sheets once per academic year (using the existing bounded single-class or multi-class Firestore query) and compute per-class MoEYS metrics, combined competition rankings, per-class breakdowns, and A–F summaries reactively in memoized client hooks.
  - *Why*: Filter changes (Gender, Mention, Pass/Fail, Top-N, Subject, Search) respond instantaneously (`< 20ms`) with zero extra Firestore reads or latency, and existing `/scores` security rules already authorize viewing without schema changes.
  - *Alternatives Considered*: Server-side query per filter combination—rejected because Firestore cannot combine inequality filters across dynamic student score maps and would multiply read costs on every dropdown click.

- **Decision 2: True Per-Class MoEYS Divisor Preservation in Combined Grade-Wide Rankings**
  - *Chosen Approach*: Even when combining multiple classes (e.g., Grade 12 Science and Grade 12 Social, or rooms with different inputted subject counts), compute each student's `Total`, `Average`, and `Mention` using **their own class's curriculum and active subject tracking divisor**, then assign combined competition ranks (`1, 2, 2, 4`) across the merged cohort by `Average` (or focused subject score).
  - *Why*: Ensures mathematical fairness under MoEYS grading rules—a Science student's average out of 50 remains directly comparable to a Social student's average out of 50 without distorting totals.
  - *Alternatives Considered*: Using a single shared divisor across all classes—rejected because Grade 12 Science and Social tracks have different subject caps and coefficients.

- **Decision 3: Rank Calculation Before vs. After Display Filters**
  - *Chosen Approach*: Compute competition ranks across the selected **scope** (Grade / Class / Track / Period / Subject) first, then apply **student/performance filters** (Gender, Mention, Pass/Fail, Search, Top-N). When `Top-N` is selected (e.g. `Top 10`), keep rows whose rank `≤ N` (preserving ties cleanly), and show a subtle note in the header indicating the active rank scope.
  - *Why*: Filtering for "Female students" or searching a student's name should still show their true rank in the class/grade rather than renumbering them `#1`, while `Top 10` naturally surfaces the top-ranked students within the active cohort.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```text
┌───────────────────────────────────────────────────────────────────────────┐
│                      Firestore Data Layer (/scores)                       │
│   Single-Class Query (classCode)  │  Multi-Class Query (academicYear)     │
└───────────────────┬───────────────┴───────────────────┬───────────────────┘
                    │                                   │
                    ▼                                   ▼
┌───────────────────────────────────────────────────────────────────────────┐
│           Shared Exam Criteria & Multi-Class Calculation Engine           │
│  ┌──────────────────────────┐   ┌──────────────────────────────────────┐  │
│  │ Unified Filter State     │   │ Per-Class MoEYS Metric Evaluator     │  │
│  │ • Grade / Class / Track  │──▶│ • Resolves curriculum per class      │  │
│  │ • Semester / Exam Period │   │ • Computes monthly / S1 / S2 / Ann   │  │
│  │ • Subject / Gender       │   │ • Computes combined competition rank │  │
│  │ • Mention / Pass-Fail    │   │ • Builds per-class summary breakdown │  │
│  │ • Top-N / Student Search │   │ • Applies performance & text filters │  │
│  └──────────────────────────┘   └──────────────────┬───────────────────┘  │
└────────────────────────────────────────────────────┼──────────────────────┘
                                                     │
        ┌────────────────────────────────────────────┼──────────────────────┐
        ▼                                            ▼                      ▼
┌───────────────────────┐               ┌────────────────────────┐  ┌───────────────────────┐
│ Menu 2: Checking      │               │ Menu 4: Ranking Report │  │ Menu 5: Summary A–F   │
│ Scores View           │               │                        │  │                       │
│ • Shared Filter Bar   │               │ • Shared Filter Bar    │  │ • Shared Filter Bar   │
│ • KPI Strip           │               │ • 5 Dynamic KPI Cards  │  │ • Stacked & Doughnut  │
│ • Matrix / 2-Panel    │               │ • 3 Reactive Charts    │  │   Charts              │
│ • Subject Focus Mode  │               │ • Combined Rank Table  │  │ • Per-Subject Matrix  │
│ • Filtered CSV/Sheets │               │ • Class Breakdown Card │  │ • Class A–F Breakdown │
│ • Printable Roll/Card │               │ • Filtered CSV/Sheets  │  │ • Filtered CSV/Excel  │
└───────────────────────┘               └────────────────────────┘  └───────────────────────┘
```

### Data Model & State

- **Scope Criteria State**: `gradeFilter ('ALL' | number)`, `classSelection ('ALL' | 'ALL_GRADE_<N>' | classCode)`, `trackFilter ('ALL' | 'general' | 'science' | 'social')`, `semesterFilter ('ALL' | 1 | 2)`, `termId (string)`.
- **Performance & Student Filter State**: `subjectFilter ('ALL' | subjectCode)`, `genderFilter ('ALL' | 'M' | 'F')`, `mentionFilter ('ALL' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F')`, `passFailFilter ('ALL' | 'pass' | 'fail' | 'no_score')`, `topNFilter ('ALL' | 3 | 5 | 10)`, `studentSearch (string)`.
- **Derived Multi-Class Cohort Model**:
  - `targetClasses`: Filtered subset of role-authorized classes matching `gradeFilter`, `trackFilter`, and `classSelection`.
  - `scopedRows`: Every active student in `targetClasses` evaluated against their own class's curriculum & divisor (including Semester 1, Semester 2, and Annual aggregates), enriched with `classCode`, `track`, `overallRank`, `subjectScore`, `subjectMax`, `subjectMention`, and `activeRank` (either overall average rank or focused-subject rank).
  - `filteredRows`: `scopedRows` narrowed by `genderFilter`, `mentionFilter`, `passFailFilter`, `studentSearch`, and `topNFilter`.
  - `classBreakdownRows`: Per-class aggregation over `filteredRows` (counts, female counts, pass/fail rates, class average, highest score, top student, and per-class A–F mention totals).

### Interactive Component & State Mapping

- **Cascading Scope Synchronization**:
  - Changing `Grade Level` updates `Class` to `ALL_GRADE_<N>` (or `ALL` when reset) and prunes invalid track options.
  - Changing `Track` filters available classes in the dropdown and automatically switches selection to a valid group if the previously selected single room does not match.
  - Changing `Semester` narrows `Exam Period` options to Semester 1 (`Nov–Feb`, `Sem 1 Exam`, `Sem 1 Result`) or Semester 2 (`Apr–Jul`, `Sem 2 Exam`, `Sem 2 Result`), while `All Semesters` exposes all periods including `Annual Result`.
  - Changing `Class` / `Grade` / `Track` refreshes available `Subject Focus` options to the union of enabled subjects across `targetClasses`, resetting `subjectFilter` to `'ALL'` if the old subject no longer exists in the new scope.
- **Role-Based Access Preservation**:
  - Teachers only ever see classes they are assigned to (via profile or linked Teacher Directory); `All Classes` and `All — Grade X` strictly aggregate within their authorized `visibleClasses` so unauthorized rooms are never exposed.
- **Per-Class Breakdown Drill-Down**:
  - Clicking any class row in the multi-class breakdown table sets `classSelection` to that specific room for immediate single-class inspection, with a one-click return via the Class dropdown or `Reset Filters`.
- **Export Pipeline Integration**:
  - **CSV & Excel (`.xlsx`)**: Include a `Class` column whenever multiple classes are active, adapt columns when a single subject is focused, and append a filter-summary subtitle line.
  - **Google Sheets**: Reuse the existing confirmation modal (updating its confirmation text to clearly state the active scope, active filter summary, and exact student row count before calling the Sheets API) and pass `filteredRows` and focused/union subjects to the exporter.
  - **Print**: Print headers display the active scope (Grade/Class/Track), Exam Period, Subject Focus (if any), and active filter criteria cleanly.
