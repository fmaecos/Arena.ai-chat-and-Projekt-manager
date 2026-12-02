import { useEffect, useState } from 'react';
import { Check, CircleDashed, Ellipsis, Eraser, Folder, ListFilter, ListTodo, MessageSquare, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { api } from '../api.js';
import { Button, Empty, ErrorLine, formatDate, Menu, MenuItem, PlatformIcon, ProjectSymbol } from '../components/ui.jsx';
import { Heading } from './Workspace.jsx';

const sourceNames = { manual: 'Manuell angelegt', agent: 'Aus einem Archivlauf' };

function TaskRow({ task, project, chat, busy, onToggle, onEdit, onDelete, onOpenChat }) {
  const done = task.status === 'done';
  return <div className={`item-row task-row${done ? ' task-done' : ''}`}>
    <button type="button" className="task-check" aria-pressed={done} disabled={busy} onClick={() => onToggle(task)}
      title={done ? 'Aufgabe wieder öffnen' : 'Als erledigt markieren'} aria-label={done ? `${task.title} wieder öffnen` : `${task.title} als erledigt markieren`}>
      {done ? <Check size={14} /> : <CircleDashed size={14} />}
    </button>
    <span className="item-copy"><strong>{task.title}</strong>
      <span>{task.notes ? task.notes.split('\n')[0] : 'Keine Notizen'} <i>·</i> {sourceNames[task.source] || 'Aufgabe'}</span></span>
    {chat && <button type="button" className="task-chat" title={`Verknüpfter Chat: ${chat.title}`} onClick={() => onOpenChat(chat)}><PlatformIcon small platform={chat.platform} /></button>}
    {project && <span className="project-tag"><ProjectSymbol color={project.color} dot />{project.name}</span>}
    <span className="item-date">{formatDate(done ? task.completedAt || task.updatedAt : task.updatedAt)}</span>
    <Menu icon={Ellipsis} label="Aufgaben-Optionen">{(close) => <>
      {chat && <MenuItem icon={MessageSquare} onClick={() => { close(); onOpenChat(chat); }}>Verknüpften Chat öffnen</MenuItem>}
      <MenuItem icon={Pencil} onClick={() => { close(); onEdit(task); }}>Bearbeiten</MenuItem>
      <MenuItem icon={Trash2} danger onClick={() => { close(); onDelete(task); }}>Löschen</MenuItem>
    </>}</Menu>
  </div>;
}

export function TasksView({ data, view, navigate, dialog, notify, reload }) {
  const [query, setQuery] = useState(view.q || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const project = view.projectId || '';
  const status = view.status || 'open';
  useEffect(() => { if (typeof view.q === 'string') setQuery(view.q); }, [view.q]);
  const update = (patch) => navigate({ ...view, ...patch });
  const open = data.tasks.filter((task) => task.status === 'open').length;
  const done = data.tasks.length - open;
  const needle = query.trim().toLowerCase();
  const matching = data.tasks.filter((task) => (status === 'all' || task.status === status)
    && (!project || project === (task.projectId ?? 'none')) && `${task.title} ${task.notes}`.toLowerCase().includes(needle));
  async function toggle(task) {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const next = await api(`/tasks/${task.id}`, 'PATCH', { status: task.status === 'done' ? 'open' : 'done' });
      await reload();
      notify(next.status === 'done' ? 'Aufgabe als erledigt markiert.' : 'Aufgabe wieder geöffnet.');
    } catch (failure) { setError(failure.message); } finally { setBusy(false); }
  }
  const scope = data.projects.find((item) => item.id === project);
  return <section className="workspace-page collection-page">
    <Heading icon={ListTodo} kicker="Arbeitsbereich" title={scope ? `Aufgaben · ${scope.name}` : 'Aufgaben'}
      description="Offene Arbeit am Archiv – selbst notiert oder vom Archiv-Agenten vorgeschlagen."
      actions={<>{done > 0 && <Button icon={Eraser} onClick={() => dialog({ kind: 'cleanup', projectId: scope?.id })}>Erledigte löschen</Button>}<Button icon={Plus} variant="primary" onClick={() => dialog({ kind: 'task', task: undefined, projectId: scope?.id })}>Neue Aufgabe</Button></>} />
    <div className="collection-toolbar">
      <label className="filter-input"><Search size={16} /><input aria-label="Aufgaben filtern" placeholder="Aufgaben filtern …" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <label className="select-filter"><Folder size={15} /><select aria-label="Nach Projekt filtern" value={project} onChange={(event) => update({ projectId: event.target.value })}><option value="">Alle Projekte</option><option value="none">Ohne Projekt</option>{data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className="select-filter"><ListFilter size={15} /><select aria-label="Nach Status filtern" value={status} onChange={(event) => update({ status: event.target.value })}><option value="open">Nur offene</option><option value="all">Offene und erledigte</option><option value="done">Nur erledigte</option></select></label>
    </div>
    <ErrorLine>{error}</ErrorLine>
    <div className="section-caption"><h2>{status === 'open' ? 'Offene Aufgaben' : status === 'done' ? 'Erledigte Aufgaben' : 'Alle Aufgaben'}</h2>
      <span>{matching.length} {matching.length === 1 ? 'Aufgabe' : 'Aufgaben'} · {open} offen · {done} erledigt</span></div>
    {matching.length ? <div className="item-list">{matching.map((task) => <TaskRow key={task.id} task={task} busy={busy}
      project={data.projects.find((item) => item.id === task.projectId)} chat={data.chats.find((item) => item.id === task.chatId)}
      onToggle={toggle} onEdit={(item) => dialog({ kind: 'task', task: item })} onDelete={(item) => dialog({ kind: 'delete', type: 'task', item })}
      onOpenChat={(chat) => navigate({ page: 'archive', id: chat.id, from: { page: 'tasks' } })} />)}</div>
      : <div className="card"><Empty icon={ListTodo} title={data.tasks.length ? 'Keine passenden Aufgaben' : 'Noch keine Aufgaben'} compact
        footer={data.tasks.length && status === 'open' && done > 0 ? <Button onClick={() => update({ status: 'all' })}>{done} erledigte anzeigen</Button> : undefined}>
        {data.tasks.length ? 'Ändere die Filter oder lege eine neue Aufgabe an.' : 'Lege eine Aufgabe selbst an. Nach einem Archivlauf schlägt der Archiv-Agent zusätzlich Follow-ups vor.'}</Empty></div>}
  </section>;
}
