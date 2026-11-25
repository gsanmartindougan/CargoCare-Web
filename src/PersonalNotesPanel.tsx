import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ReactMarkdown from 'react-markdown';
import { api, ApiError, type Note, type NoteFolder } from './api';
import './personal-notes.css';

type Language = 'es' | 'en';
type FolderFilter = 'all' | 'unfiled' | string;
type MobileView = 'reader' | 'notes';
type FolderDialog = { parentId: string | null; folder?: NoteFolder };

export default function PersonalNotesPanel({ language }: { language: Language }) {
  const es = language === 'es';
  const rootRef = useRef<HTMLElement>(null);
  const contentInput = useRef<HTMLTextAreaElement>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [folders, setFolders] = useState<NoteFolder[]>([]);
  const [folderId, setFolderId] = useState<FolderFilter>('all');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [readerExpanded, setReaderExpanded] = useState(false);
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [openFolderMenu, setOpenFolderMenu] = useState<{ folderId: string; top: number; left: number } | null>(null);
  const folderMenuRef = useRef<HTMLDivElement>(null);
  const [mobileView, setMobileView] = useState<MobileView>('notes');
  const [compact, setCompact] = useState(typeof window !== 'undefined' && window.matchMedia('(max-width: 800px)').matches);
  const [search, setSearch] = useState('');
  const [editor, setEditor] = useState<Note | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [editorMode, setEditorMode] = useState<'split' | 'source' | 'preview'>('split');
  const [folderDialog, setFolderDialog] = useState<FolderDialog | null>(null);
  const [folderName, setFolderName] = useState('');
  const [pendingDelete, setPendingDelete] = useState<NoteFolder | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editorError, setEditorError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [allNotes, allFolders] = await Promise.all([
        (async () => {
          const rows: Note[] = [];
          const seen = new Set<string>();
          let cursor: string | null = null;
          do {
            const page = await api.notes(folderId === 'all' ? undefined : folderId, cursor ?? undefined);
            rows.push(...page.notes);
            cursor = page.next_cursor;
            if (cursor) {
              if (seen.has(cursor)) throw new Error('pagination_loop');
              seen.add(cursor);
            }
          } while (cursor);
          return rows;
        })(),
        (async () => {
          const rows: NoteFolder[] = [];
          const seen = new Set<string>();
          let cursor: string | null = null;
          do {
            const page = await api.noteFolders(cursor ?? undefined);
            rows.push(...page.folders);
            cursor = page.next_cursor;
            if (cursor) {
              if (seen.has(cursor)) throw new Error('pagination_loop');
              seen.add(cursor);
            }
          } while (cursor);
          return rows;
        })(),
      ]);
      setNotes(allNotes);
      setFolders(allFolders);
    } catch {
      setError(es ? 'No se pudieron cargar las notas.' : 'Could not load notes.');
    } finally {
      setLoading(false);
    }
  }, [es, folderId]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(entries => setCompact(entries[0]?.contentRect.width < 900));
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!openFolderMenu) return;
    const dismissOutside = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('[data-folder-menu-trigger]')) return;
      if (!folderMenuRef.current?.contains(event.target as Node)) setOpenFolderMenu(null);
    };
    const dismiss = () => setOpenFolderMenu(null);
    const dismissOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') dismiss(); };
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('keydown', dismissOnEscape);
    window.addEventListener('scroll', dismiss, true);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('keydown', dismissOnEscape);
      window.removeEventListener('scroll', dismiss, true);
    };
  }, [openFolderMenu]);

  const visibleNotes = useMemo(() => {
    const matchesFolder = (note: Note) => folderId === 'all'
      || (folderId === 'unfiled' ? note.folder_id === null : note.folder_id === folderId);
    const query = search.trim().toLocaleLowerCase();
    return notes.filter(note => matchesFolder(note) && (!query
      || note.title.toLocaleLowerCase().includes(query)
      || note.content_markdown.toLocaleLowerCase().includes(query)))
      .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  }, [folderId, notes, search]);

  useEffect(() => {
    if (selectedNoteId && !visibleNotes.some(note => note.id === selectedNoteId)) {
      setSelectedNoteId(null);
    }
  }, [selectedNoteId, visibleNotes]);

  const selectedNote = notes.find(note => note.id === selectedNoteId) ?? null;
  const foldersByParent = useMemo(() => {
    const map = new Map<string | null, NoteFolder[]>();
    for (const folder of folders) {
      const parent = folder.parent_folder_id ?? null;
      map.set(parent, [...(map.get(parent) ?? []), folder]);
    }
    for (const children of map.values()) children.sort((a, b) => a.name.localeCompare(b.name));
    return map;
  }, [folders]);

  const folderPath = (id: string | null) => {
    const path: string[] = [];
    const seen = new Set<string>();
    let current = id;
    while (current && !seen.has(current)) {
      seen.add(current);
      const folder = folders.find(item => item.id === current);
      if (!folder) break;
      path.unshift(folder.name);
      current = folder.parent_folder_id ?? null;
    }
    return path;
  };
  const folderLabel = (id: string | null) => folderPath(id).join(' / ') || (es ? 'Sin carpeta' : 'Unfiled');

  const openEditor = (note?: Note) => {
    setEditor(note ?? null);
    setEditorOpen(true);
    setTitle(note?.title ?? '');
    setContent(note?.content_markdown ?? '');
    setSelectedFolder(note?.folder_id ?? (folderId !== 'all' && folderId !== 'unfiled' ? folderId : null));
    setEditorMode(compact ? 'source' : 'split');
    setEditorError('');
  };
  const closeEditor = () => {
    if (busy) return;
    setEditorOpen(false);
    setEditorError('');
  };

  const replaceContent = (value: string, start: number, end: number) => {
    setContent(value);
    requestAnimationFrame(() => {
      contentInput.current?.focus();
      contentInput.current?.setSelectionRange(start, end);
    });
  };
  const wrapSelection = (before: string, after = before, placeholder = 'texto') => {
    const input = contentInput.current;
    const start = input?.selectionStart ?? content.length;
    const end = input?.selectionEnd ?? content.length;
    const selected = content.slice(start, end) || placeholder;
    const lineBreak = start > 0 && content[start - 1] !== '\n' ? '\n' : '';
    replaceContent(
      `${content.slice(0, start)}${lineBreak}${before}${selected}${after}${content.slice(end)}`,
      start + lineBreak.length + before.length,
      start + lineBreak.length + before.length + selected.length,
    );
  };
  const prefixLines = (prefix: string) => {
    const input = contentInput.current;
    const start = input?.selectionStart ?? content.length;
    const end = input?.selectionEnd ?? content.length;
    const nextBreak = content.indexOf('\n', end);
    const lineEnd = nextBreak < 0 ? content.length : nextBreak;
    const targetEnd = end > start ? end : lineEnd;
    const selected = content.slice(start, targetEnd);
    const text = selected || 'texto';
    const formatted = text.split('\n').map(line => `${prefix}${line}`).join('\n');
    const lineBreak = start > 0 && content[start - 1] !== '\n' ? '\n' : '';
    const selectionStart = start + lineBreak.length + prefix.length;
    const selectionEnd = selected
      ? start + lineBreak.length + formatted.length
      : selectionStart + text.length;
    replaceContent(`${content.slice(0, start)}${lineBreak}${formatted}${content.slice(targetEnd)}`, selectionStart, selectionEnd);
  };

  const saveNote = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setEditorError('');
    try {
      const input = { title: title.trim(), content_markdown: content, folder_id: selectedFolder };
      const response = editor
        ? await api.updateNote(editor.id, input)
        : await api.createNote(input);
      setNotes(current => [...current.filter(note => note.id !== response.note.id), response.note]);
      setSelectedNoteId(response.note.id);
      setMobileView('reader');
      setEditorOpen(false);
      const nextFolder = response.note.folder_id ?? 'unfiled';
      if (folderId === nextFolder) await load();
      else setFolderId(nextFolder);
    } catch (cause) {
      const code = cause instanceof ApiError ? cause.code : '';
      setEditorError(code === 'network_error'
        ? (es ? 'Sin conexión. Revisa la red y vuelve a intentarlo.' : 'Offline. Check your connection and retry.')
        : (es ? 'No se pudo guardar la nota. Tus cambios siguen aquí.' : 'Could not save the note. Your changes are still here.'));
    } finally { setBusy(false); }
  };

  const removeNote = async () => {
    if (!editor || !window.confirm(es ? '¿Eliminar esta nota? Esta acción no se puede deshacer.' : 'Delete this note? This cannot be undone.')) return;
    setBusy(true); setEditorError('');
    try { await api.deleteNote(editor.id); setEditorOpen(false); setSelectedNoteId(null); setMobileView('notes'); await load(); }
    catch { setEditorError(es ? 'No se pudo eliminar la nota.' : 'Could not delete the note.'); }
    finally { setBusy(false); }
  };

  const saveFolder = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!folderDialog || !folderName.trim()) return;
    setBusy(true); setError('');
    try {
      let savedFolder: NoteFolder;
      if (folderDialog.folder) {
        const response = await api.updateNoteFolder(folderDialog.folder.id, folderName.trim());
        savedFolder = response.folder;
      } else {
        const response = await api.createNoteFolder(folderName.trim(), folderDialog.parentId);
        savedFolder = response.folder;
      }
      if (folderId === savedFolder.id) await load();
      else setFolderId(savedFolder.id);
      if (savedFolder.parent_folder_id) setExpandedFolders(current => new Set(current).add(savedFolder.parent_folder_id!));
      setFolderDialog(null); setFolderName('');
    } catch {
      setError(es ? 'No se pudo guardar la carpeta. Comprueba si ya existe otra con ese nombre.' : 'Could not save the folder. Check whether another folder already uses that name.');
    } finally { setBusy(false); }
  };

  const beginFolderEdit = (folder?: NoteFolder, parentId: string | null = null) => {
    setFolderDialog({ parentId: folder ? folder.parent_folder_id ?? null : parentId, folder });
    setFolderName(folder?.name ?? '');
  };

  const deleteFolder = async () => {
    if (!pendingDelete) return;
    const folder = pendingDelete;
    setBusy(true); setError('');
    try {
      await api.deleteNoteFolder(folder.id);
      setPendingDelete(null);
      if (folderId === folder.id) setFolderId(folder.parent_folder_id ?? 'all');
      await load();
    } catch {
      setError(es ? 'No se pudo eliminar la carpeta.' : 'Could not delete the folder.');
    } finally { setBusy(false); }
  };

  const toggleFolder = (id: string) => setExpandedFolders(current => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const folderActions = (folder: NoteFolder) => (
    <div className="pn-folder-actions">
      <button type="button" className="pn-action-trigger" data-folder-menu-trigger aria-haspopup="menu" aria-expanded={openFolderMenu?.folderId === folder.id}
        aria-label={es ? `Acciones de ${folder.name}` : `${folder.name} actions`}
        aria-controls={openFolderMenu?.folderId === folder.id ? `pn-folder-menu-${folder.id}` : undefined}
        onClick={event => {
          if (openFolderMenu?.folderId === folder.id) { setOpenFolderMenu(null); return; }
          const rect = event.currentTarget.getBoundingClientRect();
          const width = 210, height = 150, margin = 8;
          const left = Math.max(margin, Math.min(rect.right - width, window.innerWidth - width - margin));
          const below = rect.bottom + 4;
          const top = below + height <= window.innerHeight - margin ? below : Math.max(margin, rect.top - height - 4);
          setOpenFolderMenu({ folderId: folder.id, top, left });
        }}>
        <span aria-hidden="true">⋮</span>
      </button>
      {openFolderMenu?.folderId === folder.id && createPortal(
        <div id={`pn-folder-menu-${folder.id}`} ref={folderMenuRef} className="pn-action-menu pn-action-menu-portal" role="menu" style={{ top: openFolderMenu.top, left: openFolderMenu.left }}>
          <button role="menuitem" type="button" onClick={() => { setOpenFolderMenu(null); beginFolderEdit(undefined, folder.id); }}>{es ? 'Nueva subcarpeta' : 'New subfolder'}</button>
          <button role="menuitem" type="button" onClick={() => { setOpenFolderMenu(null); beginFolderEdit(folder); }}>{es ? 'Renombrar' : 'Rename'}</button>
          <button role="menuitem" type="button" className="danger" onClick={() => { setOpenFolderMenu(null); setPendingDelete(folder); }}>{es ? 'Eliminar…' : 'Delete…'}</button>
        </div>, document.body,
      )}
    </div>
  );

  const renderFolder = (folder: NoteFolder, level: number): React.ReactNode => {
    const children = foldersByParent.get(folder.id) ?? [];
    const expanded = expandedFolders.has(folder.id);
    return <li role="none" key={folder.id}>
      <div className="pn-tree-row" role="treeitem" aria-level={level} aria-expanded={children.length ? expanded : undefined} aria-selected={folderId === folder.id}>
        <button type="button" className="pn-tree-expand" aria-label={children.length
          ? (expanded ? (es ? `Contraer ${folder.name}` : `Collapse ${folder.name}`) : (es ? `Expandir ${folder.name}` : `Expand ${folder.name}`))
          : (es ? `${folder.name}, sin subcarpetas` : `${folder.name}, no subfolders`)}
          aria-expanded={children.length ? expanded : undefined} disabled={!children.length} onClick={() => toggleFolder(folder.id)}>
          <span aria-hidden="true">{children.length ? (expanded ? '⌄' : '›') : '·'}</span>
        </button>
        <button type="button" className="pn-tree-name" aria-current={folderId === folder.id ? 'page' : undefined} onClick={() => { setFolderId(folder.id); setMobileView('notes'); }}>
          <svg className="pn-folder-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H10l2 2h7.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" /></svg>{folder.name}
        </button>
        {folderActions(folder)}
      </div>
      {children.length > 0 && expanded && <ul role="group">{children.map(child => renderFolder(child, level + 1))}</ul>}
    </li>;
  };

  const folderTree = <ul className="pn-tree" role="tree" aria-label={es ? 'Carpetas de notas' : 'Note folders'}>
    {(foldersByParent.get(null) ?? []).map(folder => renderFolder(folder, 1))}
  </ul>;

  const notesList = <div className="pn-note-list">
    <label className="pn-search">
      <span aria-hidden="true">⌕</span>
      <span className="sr-only">{es ? 'Buscar en notas' : 'Search notes'}</span>
      <input value={search} onChange={event => setSearch(event.target.value)} placeholder={es ? 'Buscar en notas' : 'Search notes'} />
    </label>
    {loading && !notes.length ? <p className="pn-empty-list" role="status">{es ? 'Cargando notas…' : 'Loading notes…'}</p> : visibleNotes.length ? visibleNotes.map(note => (
      <button type="button" className="pn-note-row" key={note.id} aria-current={selectedNoteId === note.id ? 'true' : undefined}
        onClick={() => { setSelectedNoteId(note.id); setMobileView('reader'); }}>
        <strong>{note.title || (es ? 'Sin título' : 'Untitled')}</strong>
        <small>{folderLabel(note.folder_id)} · {new Date(note.updated_at).toLocaleDateString(es ? 'es-ES' : 'en-US', { day: 'numeric', month: 'short' })}</small>
        <span>{note.content_markdown.replace(/[#>*_`~-]/g, '').trim().slice(0, 120)}</span>
      </button>
    )) : <div className="pn-empty-list">
      <p>{search ? (es ? 'No hay notas que coincidan.' : 'No notes match this search.') : (es ? 'No hay notas en esta ubicación.' : 'No notes in this location.')}</p>
      {!search && <button type="button" className="secondary" onClick={() => openEditor()}>{es ? 'Crear una nota' : 'Create a note'}</button>}
    </div>}
  </div>;

  const reader = <section className="pn-reader" aria-label={es ? 'Lectura de la nota' : 'Note reader'}>
    {selectedNote ? <>
      <header className="pn-reader-head">
        <div><p className="pn-kicker">{folderLabel(selectedNote.folder_id)}</p><h2>{selectedNote.title || (es ? 'Sin título' : 'Untitled')}</h2>
          <p className="pn-meta">{es ? 'Actualizada' : 'Updated'} {new Date(selectedNote.updated_at).toLocaleString(es ? 'es-ES' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' })}</p>
        </div>
        <div className="pn-reader-actions">
          <button type="button" className="pn-icon-button" aria-label={es ? 'Ampliar lectura' : 'Expand reading view'}
            title={es ? 'Ampliar lectura' : 'Expand reading view'} onClick={() => setReaderExpanded(true)}>⤢</button>
          <button type="button" className="primary" onClick={() => openEditor(selectedNote)}>{es ? 'Editar' : 'Edit'}</button>
        </div>
      </header>
      <article className="pn-markdown"><ReactMarkdown>{selectedNote.content_markdown || (es ? '_Sin contenido_' : '_No content_')}</ReactMarkdown></article>
    </> : <div className="pn-empty-reader">
      <span aria-hidden="true">▤</span>
      <h2>{loading ? (es ? 'Cargando notas…' : 'Loading notes…') : (es ? 'Aún no hay una nota abierta' : 'No note selected')}</h2>
      <p>{es ? 'Elige una nota de la lista o crea una nueva para empezar.' : 'Choose a note from the list or create one to get started.'}</p>
      {!loading && <button type="button" className="primary" onClick={() => openEditor()}>{es ? 'Nueva nota' : 'New note'}</button>}
    </div>}
  </section>;

  const expandedReaderDialog = readerExpanded && selectedNote ? createPortal(
    <div className="pn-modal-backdrop pn-reader-modal-backdrop" role="presentation"
      onMouseDown={event => { if (event.currentTarget === event.target) setReaderExpanded(false); }}>
      <section className="pn-reader-modal" role="dialog" aria-modal="true" aria-labelledby="pn-expanded-note-title">
        <header>
          <div><p className="pn-kicker">{folderLabel(selectedNote.folder_id)}</p><h2 id="pn-expanded-note-title">{selectedNote.title || (es ? 'Sin título' : 'Untitled')}</h2>
            <p className="pn-meta">{es ? 'Actualizada' : 'Updated'} {new Date(selectedNote.updated_at).toLocaleString(es ? 'es-ES' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' })}</p>
          </div>
          <button type="button" className="pn-close" aria-label={es ? 'Cerrar lectura' : 'Close reading view'} onClick={() => setReaderExpanded(false)}>×</button>
        </header>
        <article className="pn-markdown"><ReactMarkdown>{selectedNote.content_markdown || (es ? '_Sin contenido_' : '_No content_')}</ReactMarkdown></article>
      </section>
    </div>, document.body,
  ) : null;

  const editorDialog = editorOpen ? <div className="pn-modal-backdrop" role="presentation" onMouseDown={event => { if (event.currentTarget === event.target) closeEditor(); }}>
    <section className="pn-editor-modal" role="dialog" aria-modal="true" aria-labelledby="pn-editor-title">
      <header><div><h2 id="pn-editor-title">{editor ? (es ? 'Editar nota' : 'Edit note') : (es ? 'Nueva nota' : 'New note')}</h2>
        <p>{es ? 'Markdown' : 'Markdown'} · {title.trim() || (es ? 'Sin título' : 'Untitled')}</p></div>
        <button type="button" className="pn-close" onClick={closeEditor} aria-label={es ? 'Cerrar editor' : 'Close editor'}>×</button>
      </header>
      <form onSubmit={saveNote}>
        <label className="pn-field">{es ? 'Título' : 'Title'}<input value={title} maxLength={200} onChange={event => setTitle(event.target.value)} required autoFocus /></label>
        <label className="pn-field">{es ? 'Carpeta' : 'Folder'}
          <select value={selectedFolder ?? ''} onChange={event => setSelectedFolder(event.target.value || null)}>
            <option value="">{es ? 'Sin carpeta' : 'Unfiled'}</option>
            {folders.map(folder => <option value={folder.id} key={folder.id}>{folderLabel(folder.id)}</option>)}
          </select>
        </label>
        <div className="pn-editor-toolbar">
          <span>{es ? 'Formato Markdown' : 'Markdown formatting'}</span>
          <div className="pn-editor-mode pn-wide-mode" aria-label={es ? 'Vista del editor' : 'Editor view'}>
            <button type="button" aria-pressed={editorMode === 'split'} onClick={() => setEditorMode('split')}>{es ? 'Dividida' : 'Split'}</button>
            <button type="button" aria-pressed={editorMode === 'source'} onClick={() => setEditorMode('source')}>{es ? 'Solo editor' : 'Editor only'}</button>
          </div>
          <div className="pn-editor-mode pn-mobile-mode" aria-label={es ? 'Vista del editor' : 'Editor view'}>
            <button type="button" aria-pressed={editorMode !== 'preview'} onClick={() => setEditorMode('source')}>{es ? 'Escribir' : 'Write'}</button>
            <button type="button" aria-pressed={editorMode === 'preview'} onClick={() => setEditorMode('preview')}>{es ? 'Vista previa' : 'Preview'}</button>
          </div>
        </div>
        <div className={`pn-editor-layout mode-${editorMode}`}>
          {editorMode !== 'preview' && <div className="pn-source-pane">
            <label htmlFor="pn-markdown-source">{es ? 'Markdown fuente' : 'Markdown source'}</label>
            <div className="pn-format-buttons" role="toolbar" aria-label={es ? 'Formato del texto' : 'Text formatting'}>
              <button type="button" onClick={() => wrapSelection('**')} aria-label={es ? 'Negrita' : 'Bold'} title={es ? 'Negrita' : 'Bold'}><strong>B</strong></button>
              <button type="button" onClick={() => wrapSelection('*')} aria-label={es ? 'Cursiva' : 'Italic'} title={es ? 'Cursiva' : 'Italic'}><em>I</em></button>
              <button type="button" onClick={() => prefixLines('## ')} aria-label={es ? 'Encabezado' : 'Heading'} title={es ? 'Encabezado' : 'Heading'}>H2</button>
              <button type="button" onClick={() => prefixLines('- ')} aria-label={es ? 'Lista con viñetas' : 'Bullet list'} title={es ? 'Lista con viñetas' : 'Bullet list'}>•</button>
              <button type="button" onClick={() => prefixLines('1. ')} aria-label={es ? 'Lista numerada' : 'Numbered list'} title={es ? 'Lista numerada' : 'Numbered list'}>1.</button>
              <button type="button" onClick={() => prefixLines('- [ ] ')} aria-label={es ? 'Lista de tareas' : 'Task list'} title={es ? 'Lista de tareas' : 'Task list'}>☐</button>
              <button type="button" onClick={() => wrapSelection('[', '](url)', es ? 'enlace' : 'link')} aria-label={es ? 'Enlace' : 'Link'} title={es ? 'Enlace' : 'Link'}>↗</button>
              <button type="button" onClick={() => wrapSelection('`', '`', es ? 'código' : 'code')} aria-label={es ? 'Código' : 'Code'} title={es ? 'Código' : 'Code'}>&lt;/&gt;</button>
            </div>
            <textarea id="pn-markdown-source" ref={contentInput} value={content} onChange={event => setContent(event.target.value)}
              rows={18} maxLength={100000} aria-label={es ? 'Contenido Markdown' : 'Markdown content'}
              placeholder={es ? 'Escribe aquí…' : 'Write here…'} />
          </div>}
          {editorMode !== 'source' && <article className="pn-preview-pane" aria-label={es ? 'Vista previa de la nota' : 'Note preview'}>
            <p className="pn-kicker">{es ? 'VISTA PREVIA' : 'PREVIEW'}</p>
            <ReactMarkdown>{content || (es ? '_Sin contenido_' : '_No content_')}</ReactMarkdown>
          </article>}
        </div>
        {editorError && <p className="pn-error" role="alert">{editorError}</p>}
        <footer className="pn-editor-footer">
          {editor && <button type="button" className="text-link danger" onClick={() => void removeNote()} disabled={busy}>{es ? 'Eliminar nota' : 'Delete note'}</button>}
          <span className="pn-unsaved" aria-live="polite">{busy ? (es ? 'Guardando…' : 'Saving…') : (es ? 'Los cambios se guardan al pulsar Guardar.' : 'Changes save when you select Save.')}</span>
          <button type="button" className="secondary" onClick={closeEditor} disabled={busy}>{es ? 'Cancelar' : 'Cancel'}</button>
          <button type="submit" className="primary" disabled={busy || !title.trim()}>{es ? 'Guardar' : 'Save'}</button>
        </footer>
      </form>
    </section>
  </div> : null;

  return <section ref={rootRef} data-mobile-view={compact ? mobileView : undefined} className={`personal-notes ${compact ? 'is-compact' : 'is-wide'}`} aria-labelledby="personal-notes-title">
    <header className="pn-heading">
      <div><h2 id="personal-notes-title">{es ? 'Notas' : 'Notes'}</h2><p>{es ? 'Tu espacio personal' : 'Your personal space'}</p></div>
      <div className="pn-heading-actions">
        {compact && mobileView === 'reader' && <button type="button" className="secondary" onClick={() => setMobileView('notes')}>{es ? 'Lista de notas' : 'Note list'}</button>}
      </div>
    </header>
    {error && <div className="pn-error-banner" role="alert"><span>{error}</span><button type="button" className="secondary" onClick={() => void load()}>{es ? 'Reintentar' : 'Retry'}</button></div>}
    {loading && !notes.length ? <div className="pn-loading" role="status">{es ? 'Cargando notas…' : 'Loading notes…'}</div> : <div className="pn-workspace">
      <aside className="pn-navigation-pane" aria-label={es ? 'Carpetas y notas' : 'Folders and notes'}>
        <section className="pn-folders">
          <div className="pn-pane-head"><h3>{es ? 'Carpetas' : 'Folders'}</h3></div>
          <div className="pn-folder-filters">
            <button type="button" className="pn-folder-filter" aria-label={es ? 'Todas las notas' : 'All notes'} aria-pressed={folderId === 'all'} onClick={() => { setFolderId('all'); setMobileView('notes'); }}>{es ? 'Todas' : 'All'}</button>
            <button type="button" className="pn-folder-filter" aria-label={es ? 'Notas libres' : 'Unfiled notes'} aria-pressed={folderId === 'unfiled'} onClick={() => { setFolderId('unfiled'); setMobileView('notes'); }}>{es ? 'Libres' : 'Unfiled'}</button>
            <button type="button" className="pn-folder-filter" aria-label={es ? 'Crear carpeta' : 'Create folder'} onClick={() => beginFolderEdit()} disabled={busy}>{es ? '+ Crear' : '+ Create'}</button>
          </div>
          {folderTree}
        </section>
        <section className="pn-list-pane" aria-label={es ? 'Lista de notas' : 'Note list'}>
          <div className="pn-pane-head"><h3>{folderId === 'all' ? (es ? 'Todas las notas' : 'All notes') : folderId === 'unfiled' ? (es ? 'Notas libres' : 'Unfiled notes') : folderLabel(folderId)}</h3><button type="button" className="pn-icon-button" aria-label={es ? 'Crear nota' : 'Create note'} onClick={() => openEditor()} disabled={busy}>+</button><span>{visibleNotes.length}</span></div>
          {notesList}
        </section>
      </aside>
      <div className="pn-reader-pane">{reader}</div>
    </div>}
    {folderDialog && <div className="pn-modal-backdrop pn-folder-modal-backdrop" role="presentation" onMouseDown={event => { if (event.currentTarget === event.target && !busy) setFolderDialog(null); }}>
      <section className="pn-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="pn-folder-title">
        <form onSubmit={saveFolder}>
          <h2 id="pn-folder-title">{folderDialog.folder ? (es ? 'Renombrar carpeta' : 'Rename folder') : folderDialog.parentId ? (es ? 'Nueva subcarpeta' : 'New subfolder') : (es ? 'Nueva carpeta' : 'New folder')}</h2>
          {folderDialog.parentId && <p>{es ? `Dentro de «${folderLabel(folderDialog.parentId)}»` : `Inside “${folderLabel(folderDialog.parentId)}”`}</p>}
          <label className="pn-field">{es ? 'Nombre' : 'Name'}<input value={folderName} maxLength={80} autoFocus onChange={event => setFolderName(event.target.value)} /></label>
          <footer><button type="button" className="secondary" onClick={() => setFolderDialog(null)} disabled={busy}>{es ? 'Cancelar' : 'Cancel'}</button><button type="submit" className="primary" disabled={busy || !folderName.trim()}>{busy ? '…' : (es ? 'Guardar' : 'Save')}</button></footer>
        </form>
      </section>
    </div>}
    {pendingDelete && <div className="pn-modal-backdrop pn-folder-modal-backdrop" role="presentation" onMouseDown={event => { if (event.currentTarget === event.target && !busy) setPendingDelete(null); }}>
      <section className="pn-confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="pn-delete-title" aria-describedby="pn-delete-description">
        <h2 id="pn-delete-title">{es ? `Eliminar «${pendingDelete.name}»` : `Delete “${pendingDelete.name}”`}</h2>
        <p id="pn-delete-description">{es
          ? `Se eliminará esta carpeta. Sus notas y subcarpetas pasarán a «${pendingDelete.parent_folder_id ? folderLabel(pendingDelete.parent_folder_id) : 'Sin carpeta'}». El contenido se conservará.`
          : `This folder will be deleted. Its notes and subfolders will move to “${pendingDelete.parent_folder_id ? folderLabel(pendingDelete.parent_folder_id) : 'Unfiled'}”. Their content will be kept.`}</p>
        <footer><button type="button" className="secondary" onClick={() => setPendingDelete(null)} disabled={busy}>{es ? 'Cancelar' : 'Cancel'}</button><button type="button" className="danger-button" onClick={() => void deleteFolder()} disabled={busy}>{busy ? (es ? 'Moviendo…' : 'Moving…') : (es ? 'Mover y eliminar' : 'Move and delete')}</button></footer>
      </section>
    </div>}
    {editorDialog}
    {expandedReaderDialog}
  </section>;
}
