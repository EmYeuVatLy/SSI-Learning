const courseNameOrder = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });

/** Keep numbered courses in learning order on web and existing Android clients. */
export function orderCourses<T extends { id: string; name: string; code: string }>(courses: readonly T[]): T[] {
  return [...courses].sort((a, b) =>
    courseNameOrder.compare(a.name, b.name) ||
    courseNameOrder.compare(a.code, b.code) ||
    a.id.localeCompare(b.id)
  );
}
