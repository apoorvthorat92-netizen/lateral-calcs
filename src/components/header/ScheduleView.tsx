import { useState } from 'react';
import { Copy, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  DEFAULT_INPUT,
  EXPOSURE_OPTIONS,
  FLOOR_TRIB_OPTIONS,
  ROOF_SNOW_OPTIONS,
  ROOF_TRIB_OPTIONS,
  SPAN_OPTIONS,
} from '../../lib/header/constants';
import { lookupHeader } from '../../lib/header/lookup';
import { createId, nextSuggestedMark } from '../../lib/header/storage';
import type { ProjectInfo, ScheduleItem, WindExposure } from '../../lib/header/types';

interface ScheduleViewProps {
  project: ProjectInfo;
  items: ScheduleItem[];
  onChangeProject: (project: ProjectInfo) => void;
  onAddItem: (item: ScheduleItem) => void;
  onUpdateItem: (item: ScheduleItem) => void;
  onDuplicateItem: (id: string) => void;
  onDeleteItem: (id: string) => void;
  onClearAll: () => void;
}

interface EditorState {
  mode: 'add' | 'edit';
  item: ScheduleItem;
}

export function ScheduleView({
  project,
  items,
  onChangeProject,
  onAddItem,
  onUpdateItem,
  onDuplicateItem,
  onDeleteItem,
  onClearAll,
}: ScheduleViewProps) {
  const [editor, setEditor] = useState<EditorState | null>(null);

  const openAdd = () => {
    setEditor({
      mode: 'add',
      item: {
        id: createId(),
        mark: nextSuggestedMark(items),
        qty: 1,
        exposure: DEFAULT_INPUT.exposure,
        span_ft: DEFAULT_INPUT.span_ft,
        roof_trib_ft: DEFAULT_INPUT.roof_trib_ft,
        floor_trib_ft: DEFAULT_INPUT.floor_trib_ft,
        roof_snow: DEFAULT_INPUT.roof_snow,
        note: '',
      },
    });
  };

  const openEdit = (item: ScheduleItem) => {
    setEditor({ mode: 'edit', item: { ...item } });
  };

  const handleSaveEditor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor) return;
    const cleanItem: ScheduleItem = {
      ...editor.item,
      mark: editor.item.mark.trim() || nextSuggestedMark(items),
      qty: Number.isFinite(editor.item.qty) && editor.item.qty >= 1 ? Math.floor(editor.item.qty) : 1,
      note: editor.item.note?.trim() || '',
    };
    if (editor.mode === 'add') {
      onAddItem(cleanItem);
    } else {
      onUpdateItem(cleanItem);
    }
    setEditor(null);
  };

  const editorPreview = editor
    ? lookupHeader({
        exposure: editor.item.exposure,
        span_ft: editor.item.span_ft,
        roof_trib_ft: editor.item.roof_trib_ft,
        floor_trib_ft: editor.item.floor_trib_ft,
        roof_snow: editor.item.roof_snow,
      })
    : null;

  const totalOpenings = items.reduce((sum, i) => sum + i.qty, 0);
  const engCount = items.filter(
    (i) =>
      lookupHeader({
        exposure: i.exposure,
        span_ft: i.span_ft,
        roof_trib_ft: i.roof_trib_ft,
        floor_trib_ft: i.floor_trib_ft,
        roof_snow: i.roof_snow,
      }).kind === 'ENGINEERING_REQUIRED'
  ).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <section className="panel" aria-labelledby="project-info-heading">
        <div className="panel-header">
          <h2 id="project-info-heading" className="panel-title">
            Project Information
          </h2>
          <span className="field-hint">Saved locally on this device</span>
        </div>
        <div className="panel-body">
          <div className="meta-grid">
            <div className="field-group">
              <label htmlFor="proj-name" className="field-label">
                Project name
              </label>
              <input
                id="proj-name"
                type="text"
                className="text-input"
                value={project.name}
                onChange={(e) => onChangeProject({ ...project, name: e.target.value })}
                placeholder="e.g., Boulder Creek Residence"
              />
            </div>

            <div className="field-group">
              <label htmlFor="proj-address" className="field-label">
                Address
              </label>
              <input
                id="proj-address"
                type="text"
                className="text-input"
                value={project.address}
                onChange={(e) => onChangeProject({ ...project, address: e.target.value })}
                placeholder="Street, City, CO"
              />
            </div>

            <div className="field-group">
              <label htmlFor="proj-designer" className="field-label">
                Designer
              </label>
              <input
                id="proj-designer"
                type="text"
                className="text-input"
                value={project.designer}
                onChange={(e) => onChangeProject({ ...project, designer: e.target.value })}
                placeholder="Name / initials"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="schedule-list-heading">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '12px', flexWrap: 'wrap' }}>
            <h2 id="schedule-list-heading" className="panel-title">
              Opening Schedule
            </h2>
            <span className="field-hint">
              {items.length} line{items.length === 1 ? '' : 's'} · {totalOpenings} opening
              {totalOpenings === 1 ? '' : 's'}
              {engCount > 0 ? ` · ${engCount} engineering required` : ''}
            </span>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {items.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  if (window.confirm('Remove all openings from this schedule?')) {
                    onClearAll();
                  }
                }}
              >
                Clear All
              </button>
            )}
            <button type="button" className="btn btn-primary btn-sm" onClick={openAdd}>
              <Plus size={15} />
              Add Opening
            </button>
          </div>
        </div>

        {items.length === 0 ? (
          <div className="empty-state">
            <p>No openings added yet. Add one here or send a result from the Calculator.</p>
            <button type="button" className="btn btn-primary" onClick={openAdd}>
              <Plus size={16} />
              Add First Opening
            </button>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mark</th>
                  <th className="center-cell">Qty</th>
                  <th className="center-cell">Exp</th>
                  <th className="num-cell">Span (ft)</th>
                  <th className="num-cell">Roof (ft)</th>
                  <th className="num-cell">Floor (ft)</th>
                  <th className="num-cell">Snow</th>
                  <th>Header</th>
                  <th className="center-cell">Members</th>
                  <th className="center-cell">Trimmers</th>
                  <th className="center-cell">King Studs</th>
                  <th className="center-cell">Row</th>
                  <th className="center-cell">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const res = lookupHeader({
                    exposure: item.exposure,
                    span_ft: item.span_ft,
                    roof_trib_ft: item.roof_trib_ft,
                    floor_trib_ft: item.floor_trib_ft,
                    roof_snow: item.roof_snow,
                  });
                  const rowClass =
                    res.kind === 'ENGINEERING_REQUIRED'
                      ? 'row-eng'
                      : res.kind === 'NOT_FOUND'
                        ? 'row-missing'
                        : '';
                  return (
                    <tr key={item.id} className={rowClass}>
                      <td className="mono-cell" style={{ fontWeight: 700 }}>
                        {item.mark}
                      </td>
                      <td className="center-cell mono-cell">{item.qty}</td>
                      <td className="center-cell mono-cell">{item.exposure}</td>
                      <td className="num-cell">{item.span_ft}</td>
                      <td className="num-cell">{item.roof_trib_ft}</td>
                      <td className="num-cell">{item.floor_trib_ft}</td>
                      <td className="num-cell">{item.roof_snow}</td>
                      <td className={res.kind === 'OK' ? 'mono-cell' : ''}>
                        {res.kind === 'OK' ? (
                          res.description
                        ) : (
                          <strong>
                            {res.kind === 'ENGINEERING_REQUIRED'
                              ? 'Engineering required'
                              : 'Not in schedule'}
                          </strong>
                        )}
                      </td>
                      <td className="center-cell mono-cell">
                        {res.kind === 'OK' ? res.members : '—'}
                      </td>
                      <td className="center-cell mono-cell">
                        {res.kind === 'OK' ? res.trimmers : '—'}
                      </td>
                      <td className="center-cell mono-cell">
                        {res.kind === 'OK'
                          ? res.kingStuds
                          : res.kind === 'ENGINEERING_REQUIRED'
                            ? `${res.kingStuds} (ref)`
                            : '—'}
                      </td>
                      <td className="center-cell mono-cell">
                        {res.kind === 'NOT_FOUND' ? '—' : res.sourceRow}
                      </td>
                      <td className="center-cell">
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-icon"
                            onClick={() => openEdit(item)}
                            title={`Edit ${item.mark}`}
                            aria-label={`Edit ${item.mark}`}
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-icon"
                            onClick={() => onDuplicateItem(item.id)}
                            title={`Duplicate ${item.mark}`}
                            aria-label={`Duplicate ${item.mark}`}
                          >
                            <Copy size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger-ghost btn-icon"
                            onClick={() => onDeleteItem(item.id)}
                            title={`Delete ${item.mark}`}
                            aria-label={`Delete ${item.mark}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editor && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="editor-title"
          onClick={() => setEditor(null)}
        >
          <form
            className="modal-card"
            onSubmit={handleSaveEditor}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-header">
              <h3 id="editor-title" className="panel-title">
                {editor.mode === 'add' ? 'Add Opening' : `Edit ${editor.item.mark}`}
              </h3>
              <button
                type="button"
                className="btn btn-secondary btn-icon"
                onClick={() => setEditor(null)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="modal-body">
              <div className="modal-grid">
                <div className="field-group">
                  <label htmlFor="ed-mark" className="field-label">
                    Mark
                  </label>
                  <input
                    id="ed-mark"
                    type="text"
                    className="text-input mono"
                    value={editor.item.mark}
                    onChange={(e) =>
                      setEditor({ ...editor, item: { ...editor.item, mark: e.target.value } })
                    }
                    required
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="ed-qty" className="field-label">
                    Quantity
                  </label>
                  <input
                    id="ed-qty"
                    type="number"
                    min={1}
                    step={1}
                    className="number-input mono"
                    value={editor.item.qty}
                    onChange={(e) =>
                      setEditor({
                        ...editor,
                        item: { ...editor.item, qty: Number.parseInt(e.target.value, 10) || 1 },
                      })
                    }
                    required
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="ed-exp" className="field-label">
                    Wind exposure
                  </label>
                  <select
                    id="ed-exp"
                    className="select-input mono"
                    value={editor.item.exposure}
                    onChange={(e) =>
                      setEditor({
                        ...editor,
                        item: { ...editor.item, exposure: e.target.value as WindExposure },
                      })
                    }
                  >
                    {EXPOSURE_OPTIONS.map((v) => (
                      <option key={v} value={v}>
                        Exposure {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-group">
                  <label htmlFor="ed-span" className="field-label">
                    Span (ft)
                  </label>
                  <select
                    id="ed-span"
                    className="select-input mono"
                    value={editor.item.span_ft}
                    onChange={(e) =>
                      setEditor({
                        ...editor,
                        item: { ...editor.item, span_ft: Number.parseInt(e.target.value, 10) },
                      })
                    }
                  >
                    {SPAN_OPTIONS.map((v) => (
                      <option key={v} value={v}>
                        {v} ft
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-group">
                  <label htmlFor="ed-roof" className="field-label">
                    Roof tributary (ft)
                  </label>
                  <select
                    id="ed-roof"
                    className="select-input mono"
                    value={editor.item.roof_trib_ft}
                    onChange={(e) =>
                      setEditor({
                        ...editor,
                        item: { ...editor.item, roof_trib_ft: Number.parseInt(e.target.value, 10) },
                      })
                    }
                  >
                    {ROOF_TRIB_OPTIONS.map((v) => (
                      <option key={v} value={v}>
                        {v} ft
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-group">
                  <label htmlFor="ed-floor" className="field-label">
                    Floor tributary (ft)
                  </label>
                  <select
                    id="ed-floor"
                    className="select-input mono"
                    value={editor.item.floor_trib_ft}
                    onChange={(e) =>
                      setEditor({
                        ...editor,
                        item: {
                          ...editor.item,
                          floor_trib_ft: Number.parseInt(e.target.value, 10),
                        },
                      })
                    }
                  >
                    {FLOOR_TRIB_OPTIONS.map((v) => (
                      <option key={v} value={v}>
                        {v} ft
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-group">
                  <label htmlFor="ed-snow" className="field-label">
                    Roof snow load
                  </label>
                  <select
                    id="ed-snow"
                    className="select-input mono"
                    value={editor.item.roof_snow}
                    onChange={(e) =>
                      setEditor({
                        ...editor,
                        item: { ...editor.item, roof_snow: Number.parseInt(e.target.value, 10) },
                      })
                    }
                  >
                    {ROOF_SNOW_OPTIONS.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-group">
                  <label htmlFor="ed-note" className="field-label">
                    Note (optional)
                  </label>
                  <input
                    id="ed-note"
                    type="text"
                    className="text-input"
                    value={editor.item.note ?? ''}
                    onChange={(e) =>
                      setEditor({ ...editor, item: { ...editor.item, note: e.target.value } })
                    }
                    placeholder="e.g., Garage door"
                  />
                </div>
              </div>

              {editorPreview && (
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border)',
                    background:
                      editorPreview.kind === 'ENGINEERING_REQUIRED'
                        ? 'var(--danger-bg)'
                        : editorPreview.kind === 'NOT_FOUND'
                          ? 'var(--warn-bg)'
                          : 'var(--surface-inset)',
                    color:
                      editorPreview.kind === 'ENGINEERING_REQUIRED'
                        ? 'var(--danger)'
                        : editorPreview.kind === 'NOT_FOUND'
                          ? 'var(--warn)'
                          : 'var(--ink)',
                    fontSize: '0.86rem',
                  }}
                >
                  {editorPreview.kind === 'OK' && (
                    <span>
                      <strong>{editorPreview.description}</strong> · {editorPreview.members} mem ·{' '}
                      {editorPreview.trimmers} trim · {editorPreview.kingStuds} king (Exp{' '}
                      {editorPreview.exposure}) · row {editorPreview.sourceRow}
                    </span>
                  )}
                  {editorPreview.kind === 'ENGINEERING_REQUIRED' && (
                    <span>
                      <strong>{editorPreview.message}</strong> · {editorPreview.kingStuds} king
                      (ref) · row {editorPreview.sourceRow}
                    </span>
                  )}
                  {editorPreview.kind === 'NOT_FOUND' && (
                    <strong>{editorPreview.message}</strong>
                  )}
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setEditor(null)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                {editor.mode === 'add' ? 'Add Opening' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
