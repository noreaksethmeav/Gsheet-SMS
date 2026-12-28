# 🧠 Requirements & Algorithm Review: Sok An Tram Knar High School Auto-Timetable

**Scope:** Functional School Requirements, Mathematical Capacity Feasibility & Scheduling Algorithm Design  
**Context:** វិទ្យាល័យ សុខអាន ត្រាំខ្នារ • Sok An Tram Knar High School (39 Sections, Grades 7–12, 14 MoEYS Subjects)

---

## 1. Executive Summary

Your system captures the core operational model of a Cambodian secondary/high school very well—including 2 semesters, active/suspended classes, hybrid **Manual Lock + Auto-Assign** teacher workflows, and Saturday afternoon closure.

However, from a **requirements and algorithmic perspective**, there are **two mathematical capacity bottlenecks** in the current school rules and **four algorithmic limitations** in how sessions are placed that will cause unscheduled classes once all 39 sections are fully populated.

---

## 2. Mathematical Capacity & Requirement Feasibility Audit

Before any algorithm can find a valid timetable, total **demand** must not exceed total **time/room supply**. Auditing your current rules reveals two critical feasibility gaps:

### 🔴 Gap A: Morning-Shift Capacity Deficit (Grades 7–9)
- **Current Supply (AM Shift):** 4 periods/day (`07:00–11:00`) $\times$ 6 days (`Mon–Sat`) = **$24\text{ hours/week}$** maximum per AM-only class.
- **Current Demand (14 MoEYS Subjects):** Summing the default weekly hours across all 14 subjects gives:
  $$6 + 6 + 2 + 2 + 2 + 1 + 2 + 2 + 2 + 1 + 2 + 2 + 1 + 1 = 32\text{ hours/week}$$
- **Result:** $32 > 24$. It is **mathematically impossible** to fit a full 14-subject curriculum into an AM-only Secondary class (`G7–G9`) under the current 4-period morning model.
- **Requirement Options to Resolve:**
  1. Extend Morning shift to **5 periods/day** (`07:00–11:30` or `45–50 min` periods $\Rightarrow 30\text{ periods/week}$), **or**
  2. Allow Grades 7–9 to use **Both Shifts** (`AM` + `PM` = $24 + 10 = 34\text{ hours/week}$), **or**
  3. Define **grade-specific active subject lists** so G7–G9 total $\le 24\text{ hours/week}$.

### 🔴 Gap B: Computer Lab Bottleneck (ICT)
- **Current Supply:** 2 Computer Labs (`LAB_1`, `LAB_2`) $\times$ $34\text{ open hours/week}$ (`Mon–Sat AM` + `Mon–Fri PM`) = **$68\text{ lab-hours/week}$** total capacity.
- **Current Demand (if all 39 classes take 2h ICT):**
  $$39\text{ classes} \times 2\text{ hours/week} = 78\text{ lab-hours/week}$$
- **Result:** $78 > 68$. Even with a perfect algorithm, at least **5 classes** will always fail to get a Computer Lab slot unless:
  - ICT is restricted to specific grades (e.g., High School `G10–G12` only: $21 \times 2 = 42 \le 68$), **or**
  - A 3rd lab is added, **or**
  - Some ICT hours are allowed in Homerooms (theory vs. lab split).

### 🟠 Gap C: Science vs. Social Stream Curriculum Rules (Grades 11–12)
- Your sections distinguish **Science** vs. **Social** streams in High School (`G10–G12`), which matches Cambodian MoEYS practice.
- **Missing Requirement:** Weekly subject hours are currently configured only by **Grade (`G7–G12`)**, not by **(Grade + Stream)**. In Cambodia's national curriculum, Grade 11–12 **Science** students take heavier Math/Physics/Chemistry/Biology hours, while **Social** students take heavier Khmer/History/Geography/Morals hours.

### 🟠 Gap D: Teacher Weekly Hour Caps & Daily Fatigue Limits
- There is currently no **maximum weekly hours cap** per teacher (e.g., MoEYS standard $16\text{–}18\text{ hrs/week}$ for High School teachers, $18\text{–}20\text{ hrs/week}$ for Secondary teachers) and no **maximum consecutive hours/day** rule.

---

## 3. Audit of Hard Constraints (Currently Enforced)

Your requirement rules enforce **9 strict hard constraints**:

| # | Hard Constraint | Status | Notes |
| :---: | :--- | :---: | :--- |
| 1 | Zero Teacher Double-Booking | ✅ Enforced | One teacher cannot be in two classes at the same hour. |
| 2 | Zero Class Double-Booking | ✅ Enforced | One class cannot have two subjects at the same hour. |
| 3 | Zero Room / Lab Double-Booking | ✅ Enforced | One room/lab cannot host two classes simultaneously. |
| 4 | Teacher Working Days & Shift | ✅ Enforced | Respects each teacher's `Mon–Sat` availability & `AM/PM/BOTH`. |
| 5 | Class Shift & Active Status | ✅ Enforced | Skips `SUSPENDED` classes; respects `AM/PM/BOTH` shift. |
| 6 | Saturday Afternoon FREE | ✅ Enforced | Permanently blocks `Sat 14:00–16:00`. |
| 7 | No Lunch-Crossing Blocks | ✅ Enforced | A 2-hour block cannot span `M4` (10–11) into `A1` (14–15). |
| 8 | No Same-Day Subject Repeat | ✅ Enforced | Max 1 block per subject per day per class ($4\text{h} = 2+2$ on 2 days; $6\text{h} = 2+2+2$ on 3 days). |
| 9 | Hybrid Manual Protection | ✅ Enforced | `Manual Lock` teachers and `Pinned` slots act as immovable obstacles. |

> **Edge-Case Conflict to Watch:** If an admin assigns a teacher who only works **2 days/week** (e.g., `Mon`, `Wed`) to a **6h/week** subject (`2+2+2` = 3 blocks), Constraint #4 (working days) and Constraint #8 (max 1 block/day) directly contradict each other and guarantee 1 unplaced block. A **Pre-Check Validator** should warn the admin before scheduling.

---

## 4. Scheduling Algorithm Deep-Dive

### How the Current Algorithm Works
The system currently uses a **Static-Ordered Greedy First-Fit Heuristic**:
1. **Fixed Obstacles:** Locks all `Manual Lock` teacher slots and `Pinned` slots first.
2. **Static Sorting:** Sorts remaining workloads by `(requiresLab DESC, weeklyHours DESC)`.
3. **Block Decomposition:** Splits hours into $2\text{h}$ chunks + $1\text{h}$ remainder ($6 \to [2,2,2]$, $4 \to [2,2]$, $2 \to [2]$, $1 \to [1]$).
4. **Linear Scan Placement:** For each block, scans `Mon → Sat` and `M1 → A2` linearly and places it in the **first valid slot** found. If none is valid, the block is skipped.

### Four Algorithmic Weaknesses

1. **No Backtracking or Swap Recovery (Dead-End Failures)**
   - Because it is strictly greedy, an earlier easy-to-place subject can occupy the *only* slot that a tightly constrained teacher (e.g., a 3-day teacher or Lab subject) needed later.
   - Without backtracking or a **1-step / Kempe-chain swap** (moving a blocking session to another free slot), the solver gives up even when a 100% conflict-free solution exists.

2. **Front-Loading Bias (Unbalanced Week)**
   - Scanning `Mon → Sat` in fixed order packs Monday, Tuesday, and Wednesday to 100% while leaving Friday and Saturday nearly empty.
   - Students get exhausted early in the week, and teachers end up with 5–6 hours on Monday and 0 hours on Friday.

3. **Incomplete MRV (Minimum Remaining Values) Prioritization**
   - Sorting only by `(requiresLab, weeklyHours)` misses the biggest bottleneck in real schools: **teacher tightness**.
   - A teacher who works only 3 days (`Mon/Wed/Fri`) and teaches 12 classes is far more constrained than a 6-day teacher teaching 2 classes, and must be scheduled first.

4. **Rigid Block Splitting**
   - Always splitting $6\text{h} \to 2+2+2$ works well, but if a class only has two $1\text{h}$ gaps left on different days, the algorithm cannot optionally fall back to splitting a $2\text{h}$ block into $1+1$ (if allowed by policy).

---

## 5. Missing Soft Constraints (Timetable Quality)

Even when a timetable has **0 hard conflicts**, administrators and teachers judge quality by **soft constraints** (preferences scored by penalty points):

| Soft Constraint | Why It Matters in a Real School |
| :--- | :--- |
| **1. Minimize Teacher Idle Gaps** | Avoids giving a teacher `M1` (07:00) and `M4` (10:00) with 2 wasted hours waiting at school. |
| **2. Daily Load Balancing (Classes & Teachers)** | Spreads hours evenly across `Mon–Sat` instead of packing `Mon–Wed`. |
| **3. Subject Time-of-Day Preference** | Places **PE / Sports** in `M1` (07:00) or `A2` (15:00) to avoid Cambodia's midday heat, and heavy core subjects (**Math, Khmer**) in morning peak-focus hours. |
| **4. Student Cognitive Load** | Avoids stacking 3 heavy exam subjects (e.g., `Math + Physics + Chemistry`) consecutively on the same morning. |
| **5. Max Consecutive Hours** | Prevents a teacher from teaching 4–6 straight hours without a break. |

---

## 6. Recommended Algorithm & Requirement Roadmap

If you want this system to handle a full **39-section school at 100% curriculum load**, here is the ideal 3-stage upgrade path:

1. **Stage 1 — Pre-Schedule Feasibility Audit (Requirement Guard):**
   - Before running the solver, automatically check and alert the admin if:
     - Any class's required hours exceed its shift capacity ($> 24\text{h}$ for AM-only, $> 34\text{h}$ for Both).
     - Total lab-subject hours exceed available lab capacity ($> 68\text{h}$ for 2 labs).
     - Any teacher's assigned blocks exceed their available working days/hours.
2. **Stage 2 — Dynamic MRV + Balanced Day Selection + Repair Swaps (Core Algorithm):**
   - **Dynamic MRV Ordering:** Always pick the next block with the **fewest legal remaining time slots** (automatically prioritizes lab subjects, 3-day teachers, and heavy sections).
   - **Least-Loaded Day Scoring:** Instead of scanning `Mon → Sat` linearly, score candidate slots by `(dayLoadForClass + dayLoadForTeacher + teacherGapPenalty)` and pick the lowest-penalty slot.
   - **Conflict-Directed Swap / Backtracking:** If a block has 0 free slots, attempt to move one blocking unpinned session to an alternative free slot to make room.
3. **Stage 3 — Stream-Specific Curriculum Profiles (MoEYS Fidelity):**
   - Allow weekly subject hours to be defined by **(Grade + Stream)** so Grade 11–12 **Science** and **Social** classes automatically follow official MoEYS hour allocations.