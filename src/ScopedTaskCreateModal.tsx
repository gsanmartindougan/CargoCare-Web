import TaskCreateModal from './TaskCreateModal';
import type { Workspace } from './api';

export default function ScopedTaskCreateModal({ language, initialDate, timezone, workspace, onClose, onCreated }: {
  language: 'es' | 'en'; initialDate: Date; timezone: string; workspace?: Workspace;
  onClose: () => void; onCreated: () => void;
}) {
  return <TaskCreateModal language={language} initialDate={initialDate} timezone={timezone} workspace={workspace} onClose={onClose} onCreated={onCreated} />;
}
