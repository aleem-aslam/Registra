// Grading scale (must match grade_point() / letter_grade() in the SQL migration)
export const GRADE_SCALE = [
  { min: 85, letter: 'A', points: 4.0 },
  { min: 80, letter: 'A-', points: 3.67 },
  { min: 75, letter: 'B+', points: 3.33 },
  { min: 71, letter: 'B', points: 3.0 },
  { min: 68, letter: 'B-', points: 2.67 },
  { min: 64, letter: 'C+', points: 2.33 },
  { min: 61, letter: 'C', points: 2.0 },
  { min: 58, letter: 'C-', points: 1.67 },
  { min: 54, letter: 'D+', points: 1.33 },
  { min: 50, letter: 'D', points: 1.0 },
  { min: 0, letter: 'F', points: 0 },
];

export const GRADE_ORDER = GRADE_SCALE.map((g) => g.letter);

export function gradeFor(marks) {
  if (marks === null || marks === undefined || marks === '') return null;
  const m = Number(marks);
  if (!Number.isFinite(m)) return null;
  for (const g of GRADE_SCALE) {
    if (m >= g.min) return { letter: g.letter, points: g.points };
  }
  return { letter: 'F', points: 0 };
}

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** GPA over items [{ marks, creditHours }]; ungraded items (marks null) are ignored. */
export function computeGpa(items) {
  let credits = 0;
  let weighted = 0;
  for (const item of items) {
    const g = gradeFor(item.marks);
    if (!g) continue;
    credits += item.creditHours;
    weighted += g.points * item.creditHours;
  }
  return { gpa: credits ? round2(weighted / credits) : null, credits };
}

/** Academic standing label for a CGPA. */
export function standing(cgpa) {
  if (cgpa === null || cgpa === undefined) return null;
  if (cgpa >= 3.5) return 'Excellent';
  if (cgpa >= 3.0) return 'Good';
  if (cgpa >= 2.0) return 'Satisfactory';
  return 'Probation';
}

/** Sort key for terms like "Spring 2025" / "Fall 2025". */
export function termSortKey(term) {
  const m = /^(Spring|Summer|Fall) (\d{4})$/.exec(term || '');
  if (!m) return 0;
  return Number(m[2]) * 10 + { Spring: 1, Summer: 2, Fall: 3 }[m[1]];
}
