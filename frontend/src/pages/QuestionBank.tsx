import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive, ArchiveRestore, BookOpenCheck, CheckSquare, Copy, Pencil, Plus, RefreshCw, Search, Tag, Trash2, XCircle, Layers,
} from 'lucide-react';
import { questionsApi, taxonomyApi } from '../services/endpoints';
import { useAuth } from '../state/AuthContext';
import { Alert, Badge, ConfirmModal, EmptyState, Field, Modal, PageHeader, Pagination, SkeletonRows, useToast } from '../components/ui';
import QuestionEditorModal from '../components/QuestionEditor';
import {
  DIFFICULTY_LABEL, QUESTION_TYPES, QUESTION_TYPE_LABEL, fmtDate, questionTypeMeta,
  type CategoryDto, type QuestionDto, type QuestionListResult,
} from '../types';

export default function QuestionBank() {
  const toast = useToast();
  const { hasPerm } = useAuth();
  const canManage = hasPerm('questions.manage');
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [data, setData] = useState<QuestionListResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [type, setType] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState<string[]>([]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<QuestionDto | null>(null);
  const [del, setDel] = useState<QuestionDto | null>(null);
  const [busy, setBusy] = useState(false);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulk, setBulk] = useState({ primaryCategoryId: '', addTags: '' });

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      setData(await questionsApi.list({
        search: search || undefined, categoryId: categoryId || undefined, type: type || undefined,
        difficulty: difficulty || undefined, archived: showArchived || undefined, page, pageSize: 12,
      }));
    } catch (e: any) { setError(e?.message || 'فشل تحميل بنك الأسئلة'); }
    finally { setLoading(false); }
  }, [search, categoryId, type, difficulty, showArchived, page]);

  useEffect(() => { taxonomyApi.categories().then(setCategories).catch(() => {}); }, []);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useEffect(() => { setSelected([]); }, [page, search, categoryId, type, difficulty, showArchived]);

  const items = data?.items || [];
  const allChecked = items.length > 0 && items.every(q => selected.includes(q.id));

  const toggle = (id: string) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);

  const openCreate = () => { setEditing(null); setEditorOpen(true); };
  const openEdit = (q: QuestionDto) => { setEditing(q); setEditorOpen(true); };

  const archive = async (q: QuestionDto) => {
    try { await questionsApi.archive(q.id); toast.success('تمت أرشفة السؤال'); await load(); }
    catch (e: any) { toast.error(e?.message || 'فشل الإجراء'); }
  };
  const restore = async (q: QuestionDto) => {
    try { await questionsApi.restore(q.id); toast.success('تم استعادة السؤال'); await load(); }
    catch (e: any) { toast.error(e?.message || 'فشل الإجراء'); }
  };
  const duplicate = async (q: QuestionDto) => {
    try { await questionsApi.duplicate(q.id); toast.success('تم نسخ السؤال'); await load(); }
    catch (e: any) { toast.error(e?.message || 'فشل النسخ'); }
  };
  const doDelete = async () => {
    if (!del) return;
    setBusy(true);
    try { await questionsApi.remove(del.id); toast.success('تم حذف السؤال'); setDel(null); await load(); }
    catch (e: any) { toast.error(e?.message || 'فشل الحذف'); }
    finally { setBusy(false); }
  };
  const applyBulk = async () => {
    if (!bulk.primaryCategoryId && !bulk.addTags.trim()) { toast.error('اختر تصنيفًا رئيسيًا أو أضف وسومًا'); return; }
    setBusy(true);
    try {
      await questionsApi.bulkClassify({
        questionIds: selected, primaryCategoryId: bulk.primaryCategoryId || null, secondaryCategoryIds: null,
        addTags: bulk.addTags.split(/[،,]/).map(t => t.trim()).filter(Boolean),
      });
      toast.success(`تم تحديث تصنيف ${selected.length} سؤال`); setBulkOpen(false); setSelected([]); setBulk({ primaryCategoryId: '', addTags: '' }); await load();
    } catch (e: any) { toast.error(e?.message || 'فشل التحديث الجماعي'); }
    finally { setBusy(false); }
  };

  const roots = useMemo(() => categories.filter(c => !c.parentId), [categories]);
  const childrenOf = (id: string) => categories.filter(c => c.parentId === id);

  return (
    <>
      <PageHeader title="بنك الأسئلة" icon={<BookOpenCheck size={22} />} sub="مستودع مركزي قابل لإعادة الاستخدام مع إصدارات محفوظة وتصنيف متعدد"
        actions={<>
          <button className="btn btn-outline" onClick={load}><RefreshCw size={16} />تحديث</button>
          {canManage && <button className="btn btn-primary" onClick={openCreate}><Plus size={16} />سؤال جديد</button>}
        </>} />

      <div className="card card-pad mb-3">
        <div className="row-wrap">
          <div style={{ position: 'relative', width: 'min(280px, 100%)' }}>
            <Search size={16} style={{ position: 'absolute', insetInlineStart: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)' }} />
            <input className="input" style={{ paddingInlineStart: 36 }} placeholder="بحث في الأسئلة..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <select className="select" style={{ width: 170 }} value={categoryId} onChange={e => { setCategoryId(e.target.value); setPage(1); }}>
            <option value="">كل التصنيفات</option>
            {roots.map(r => (
              <React.Fragment key={r.id}>
                <option value={r.id}>{r.name}</option>
                {childrenOf(r.id).map(c => <option key={c.id} value={c.id}>— {c.name}</option>)}
              </React.Fragment>
            ))}
          </select>
          <select className="select" style={{ width: 150 }} value={type} onChange={e => { setType(e.target.value); setPage(1); }}>
            <option value="">كل الأنواع</option>
            {QUESTION_TYPES.map(t => <option key={t.type} value={t.type}>{t.label}</option>)}
          </select>
          <select className="select" style={{ width: 120 }} value={difficulty} onChange={e => { setDifficulty(e.target.value); setPage(1); }}>
            <option value="">كل المستويات</option>
            {Object.entries(DIFFICULTY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <label className="checkbox"><input type="checkbox" checked={showArchived} onChange={e => { setShowArchived(e.target.checked); setPage(1); }} />المؤرشفة</label>
          <span className="text-sm muted" style={{ marginInlineStart: 'auto' }}>{data ? `${data.total} سؤال` : ''}</span>
        </div>
        {selected.length > 0 && (
          <div className="row-wrap mt-2" style={{ paddingTop: 10, borderTop: '1px solid var(--line)' }}>
            <Badge color="blue"><CheckSquare size={12} /> تم تحديد {selected.length}</Badge>
            {canManage && <button className="btn btn-soft btn-sm" onClick={() => setBulkOpen(true)}><Layers size={14} />تصنيف جماعي</button>}
            <button className="btn btn-ghost btn-sm" onClick={() => setSelected([])}><XCircle size={14} />إلغاء التحديد</button>
          </div>
        )}
      </div>

      {error && <Alert kind="error">{error}</Alert>}
      {loading ? <SkeletonRows rows={6} /> : items.length === 0 ? (
        <div className="card"><EmptyState icon={<BookOpenCheck size={26} />} title="لا توجد أسئلة مطابقة" text="أضف أسئلة جديدة إلى البنك أو عدّل الفلاتر، أو استورد أسئلة من مستنداتك عبر مركز الاستيراد الذكي."
          action={canManage ? <button className="btn btn-primary mt-2" onClick={openCreate}><Plus size={16} />إضافة سؤال</button> : undefined} /></div>
      ) : (
        <div className="table-wrap">
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: 34 }}><input type="checkbox" checked={allChecked} onChange={e => setSelected(e.target.checked ? items.map(q => q.id) : [])} aria-label="تحديد الكل" /></th>
                  <th>السؤال</th><th>النوع</th><th>التصنيفات</th><th>الصعوبة</th><th>الإصدار</th><th>الاستخدام</th><th>المصدر</th><th>آخر تحديث</th><th></th>
                </tr>
              </thead>
              <tbody>
                {items.map(q => (
                  <tr key={q.id} style={{ opacity: q.isArchived ? 0.6 : 1 }}>
                    <td><input type="checkbox" checked={selected.includes(q.id)} onChange={() => toggle(q.id)} aria-label="تحديد" /></td>
                    <td style={{ maxWidth: 330 }}>
                      <div className="fw-bold" style={{ lineHeight: 1.5 }}>{q.title}</div>
                      <div className="row-wrap mt-1">
                        {q.isArchived && <Badge color="red">مؤرشف</Badge>}
                        {q.isAiGenerated && <Badge color="purple">{q.isApproved ? 'ذكاء اصطناعي (معتمد)' : 'ذكاء اصطناعي (غير معتمد)'}</Badge>}
                        {q.tags.slice(0, 3).map(t => <Badge key={t.id}><Tag size={10} />{t.name}</Badge>)}
                      </div>
                    </td>
                    <td><Badge color="teal">{QUESTION_TYPE_LABEL[q.type] || q.type}</Badge></td>
                    <td>
                      <div className="text-sm">{q.primaryCategoryName || <span className="muted">بدون</span>}</div>
                      {q.categories.filter(c => !c.isPrimary).length > 0 && <div className="text-xs muted">+{q.categories.filter(c => !c.isPrimary).length} تصنيف ثانوي</div>}
                    </td>
                    <td><Badge color={q.difficulty === 'Easy' ? 'green' : q.difficulty === 'Hard' ? 'red' : 'amber'}>{DIFFICULTY_LABEL[q.difficulty] || q.difficulty}</Badge></td>
                    <td className="num text-sm">v{q.versionNumber}</td>
                    <td className="num text-sm">{q.usageCount} نموذج</td>
                    <td className="text-xs muted">{q.sourceDocumentId ? 'مستند مستورد' : 'يدوي'}</td>
                    <td className="text-xs muted nowrap">{fmtDate(q.updatedAt || q.createdAt)}</td>
                    <td>
                      <div className="actions">
                        {canManage && <button className="btn btn-soft btn-sm btn-icon" title="تعديل" onClick={() => openEdit(q)}><Pencil size={14} /></button>}
                        {canManage && <button className="btn btn-outline btn-sm btn-icon" title="نسخ" onClick={() => duplicate(q)}><Copy size={14} /></button>}
                        {canManage && (q.isArchived
                          ? <button className="btn btn-outline btn-sm btn-icon" title="استعادة" onClick={() => restore(q)}><ArchiveRestore size={14} /></button>
                          : <button className="btn btn-outline btn-sm btn-icon" title="أرشفة" onClick={() => archive(q)}><Archive size={14} /></button>)}
                        {canManage && <button className="btn btn-danger-soft btn-sm btn-icon" title="حذف" onClick={() => setDel(q)}><Trash2 size={14} /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />}
        </div>
      )}

      <QuestionEditorModal open={editorOpen} initial={editing} categories={categories} onClose={() => setEditorOpen(false)} onSaved={() => { load(); }} />

      <Modal open={bulkOpen} title={`تصنيف جماعي (${selected.length} سؤال)`} icon={<Layers size={18} />} onClose={() => setBulkOpen(false)}
        footer={<><button className="btn btn-outline" onClick={() => setBulkOpen(false)} disabled={busy}>إلغاء</button><button className="btn btn-primary" onClick={applyBulk} disabled={busy}>تطبيق</button></>}>
        <Field label="تعيين تصنيف رئيسي">
          <select className="select" value={bulk.primaryCategoryId} onChange={e => setBulk({ ...bulk, primaryCategoryId: e.target.value })}>
            <option value="">— بدون تغيير —</option>
            {roots.map(r => (
              <React.Fragment key={r.id}>
                <option value={r.id}>{r.name}</option>
                {childrenOf(r.id).map(c => <option key={c.id} value={c.id}>— {c.name}</option>)}
              </React.Fragment>
            ))}
          </select>
        </Field>
        <Field label="إضافة وسوم" hint="تُضاف لكل الأسئلة المحددة — افصل بفاصلة"><input className="input" value={bulk.addTags} onChange={e => setBulk({ ...bulk, addTags: e.target.value })} placeholder="مثال: مراجعة-2026، أولوية" /></Field>
      </Modal>

      <ConfirmModal open={!!del} title="حذف السؤال" danger busy={busy} confirmText="حذف"
        message={<>سيتم حذف السؤال <b>{del?.title}</b>. إذا كان مستخدمًا في نماذج أو له سجلات إجابات فسيُمنع الحذف — استخدم الأرشفة بدلًا من ذلك.</>}
        onConfirm={doDelete} onClose={() => setDel(null)} />
    </>
  );
}
