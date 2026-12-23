export const materialModes = ['download', 'view', 'hidden'] as const;
export type MaterialAccess = typeof materialModes[number];
export const materialLabels: Record<MaterialAccess, string> = {
  download: 'Xem và tải xuống',
  view: 'Chỉ xem',
  hidden: 'Tạm ẩn tệp',
};

export type MaterialPreview = {
  page: number;
  pages: number;
} & ({ kind: 'image'; jpeg: string } | { kind: 'text'; text: string });
