import { useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Panel } from '../common/UiPrimitives';
import { PanelTitle } from '../v4/Primitives';
import type { UserProfile } from '../../types/lms';

export function PersonCell({user, name}: {user?: UserProfile; name?: string}) {
  const fullName = user?.name || name || 'Học viên';
  const initials = fullName.trim().split(/\s+/).slice(-2).map(part => part[0]).join('').toUpperCase();
  return <div className="att-person">
    <span aria-hidden="true">{initials}</span>
    <div>{fullName}<small>{user?.code || user?.username}</small>
      {user?.username !== user?.code && <span className="sr-only">{user?.username}</span>}
    </div>
  </div>;
}

const pageSize = 15;
export function AttendanceTable<T extends {id: string}>({title, columns, rows, renderRow, selectedId, toolbar}: {
  title: string;
  columns: string[];
  rows: T[];
  renderRow: (row: T) => ReactNode;
  selectedId?: string;
  toolbar?: ReactNode;
}) {
  const [page, setPage] = useState(() => Math.max(0, Math.floor(rows.findIndex(row => row.id === selectedId) / pageSize)));
  const total = Math.max(1, Math.ceil(rows.length / pageSize));
  const index = Math.min(page, total - 1);
  const start = index * pageSize;
  const visible = rows.slice(start, start + pageSize);
  return <Panel className={toolbar ? "att-panel attendance-review" : "att-panel"}>
    <PanelTitle title={title}/>
    {toolbar}
    <div role="region" aria-label={title} className="att-scroll" tabIndex={0}>
      <table>
        <thead><tr>{columns.map(col => <th scope="col" key={col}>{col}</th>)}<th scope="col"><span className="sr-only">Thao tác</span></th></tr></thead>
        <tbody>{visible.length ? visible.map(renderRow) :
          <tr><td colSpan={columns.length + 1} className="att-empty">Không có dữ liệu phù hợp.</td></tr>}
        </tbody>
      </table>
    </div>
    <footer>
      <span aria-live="polite">Hiển thị {total > 1 && (start+1) + '–' + (start + visible.length) + ' / '}{rows.length} bản ghi</span>
      <div>
        {total > 1 && <button className="v4-btn" disabled={!index} aria-label="Trang trước" onClick={() => setPage(index - 1)}><ChevronLeft size={16}/></button>}
        Trang {index + 1} / {total}
        {total > 1 && <button className="v4-btn" disabled={index + 1 >= total} aria-label="Trang sau" onClick={() => setPage(index + 1)}><ChevronRight size={16}/></button>}
      </div>
    </footer>
  </Panel>;
}
