import { expect, type Page } from "@playwright/test";
import { rootDb } from "./qa.ts";
export async function qaCourseCard(
  page: Page,
  f: { courseId: string; intakeId: string; admin: { id: string } },
) {
  const { data, error } = await rootDb
    .from("courses")
    .select("id,code,intake_id,created_by")
    .eq("id", f.courseId)
    .single();
  if (
    error ||
    !data ||
    data.intake_id !== f.intakeId ||
    data.created_by !== f.admin.id ||
    !data.code.startsWith("QA-")
  )
    throw new Error("Blocked: course is not owned by this QA fixture");
  const card = page.locator(`[data-course-id="${f.courseId}"]`);
  await expect(card).toHaveCount(1);
  if (!(await card.isVisible())) {
    const row = page.getByRole("region", { name: "Danh sách khóa học" }).locator("tr", {
      has: page.getByRole("button", { name: "Chi tiết", exact: true }),
    }).filter({ hasText: data.code });
    await row.getByRole("button", { name: "Chi tiết", exact: true }).click();
    await expect(card).toBeVisible();
  }
  return card;
}
export async function openQaCourse(
  page: Page,
  f: { courseId: string; intakeId: string; admin: { id: string } },
  staff = false,
) {
  // Verify ownership before following an explicit entity route.
  const { data, error } = await rootDb
    .from("courses")
    .select("id,code,intake_id,created_by")
    .eq("id", f.courseId)
    .single();
  if (
    error ||
    !data ||
    data.intake_id !== f.intakeId ||
    data.created_by !== f.admin.id ||
    !data.code.startsWith("QA-")
  )
    throw new Error("Blocked: non-QA navigation target");
  await page.goto(
    `${staff ? "/quan-tri" : "/hoc-vien"}/khoa-hoc/${f.courseId}`,
  );
  await expect(page.locator("main h1")).toBeVisible();
}
