import {useEffect, useRef, useState} from 'preact/hooks';
import {importExistingMappings, loadMaterialMappings, saveMaterialMapping} from '../order-export/materialMappings';
import {errorMessage} from '../errorMessage';

const empty = {sku: '', code: '', name: ''};

export default function MaterialMappingsPanel({active}) {
  const [catalog, setCatalog] = useState(null);
  const [draft, setDraft] = useState(empty);
  const [editing, setEditing] = useState(false);
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(25);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const locked = useRef(false);

  async function run(action) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (e) {
      setNotice('');
      setError(errorMessage(e));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  async function refresh() {
    const latest = await loadMaterialMappings(shopify);
    setCatalog(latest);
  }
  useEffect(() => {
    if (active) void run(refresh);
  }, [active]);

  function resetForm() {
    setDraft(empty);
    setEditing(false);
  }

  function save() {
    void run(async () => {
      const sku = draft.sku.trim();
      if (!editing && catalog.materials.has(sku)) throw new Error('这个 SKU 已有映射，请在列表中点击「编辑」。');
      const row = await saveMaterialMapping(shopify, draft);
      const materials = new Map(catalog.materials);
      materials.set(row.sku, row);
      setCatalog({...catalog, materials});
      resetForm();
      setNotice('已保存 ' + row.sku + '。下次生成金蝶 Excel 时生效。');
    });
  }

  function migrate() {
    void run(async () => {
      await importExistingMappings(shopify, (done, total) => setNotice(`正在导入已有映射（${done}/${total}）…`));
      await refresh();
      resetForm();
      setNotice('已有映射已导入 Shopify。');
    });
  }

  if (!active) return null;
  const mappings = catalog ? [...catalog.materials.values()] : [];
  const needle = search.trim().toLowerCase();
  const visible = mappings.filter(row => [row.sku, row.code, row.name].some(value => value.toLowerCase().includes(needle)))
    .sort((a, b) => a.sku.localeCompare(b.sku));
  return <>
    <s-section heading={editing ? '编辑映射' : '新增映射'}>
      <s-stack gap="base">
        {error && <s-banner tone="critical">{error}</s-banner>}
        {notice && <s-paragraph>{notice}</s-paragraph>}
        <s-text-field label="Shopify SKU" required value={draft.sku} disabled={busy || editing}
          onInput={e => setDraft({...draft, sku: e.currentTarget.value})} />
        <s-text-field label="金蝶物料编码" required value={draft.code} disabled={busy}
          onInput={e => setDraft({...draft, code: e.currentTarget.value})} />
        <s-text-field label="金蝶物料名称" required value={draft.name} disabled={busy}
          onInput={e => setDraft({...draft, name: e.currentTarget.value})} />
        <s-stack direction="inline" gap="small">
          <s-button variant="primary" disabled={busy || !catalog || !draft.sku.trim() || !draft.name.trim() || !draft.code.trim()} onClick={save}>保存映射</s-button>
          {editing && <s-button disabled={busy} onClick={resetForm}>取消编辑</s-button>}
        </s-stack>
      </s-stack>
    </s-section>
    {!editing && <s-section heading="映射列表">
      <s-stack gap="base">
        <s-text-field label="搜索 SKU、物料编码或名称" value={search}
          onInput={e => {setSearch(e.currentTarget.value); setLimit(25);}} />
        <s-stack direction="inline" gap="small">
          <s-button disabled={busy} onClick={() => run(refresh)}>刷新列表</s-button>
          {catalog && !catalog.imported && <s-button disabled={busy} onClick={migrate}>将已有映射导入 Shopify</s-button>}
        </s-stack>
        {catalog && !catalog.imported && <s-paragraph>已有映射可直接用于导出。导入后可在店铺元对象中统一维护，已保存的修改会保留。</s-paragraph>}
        {catalog && visible.length > 0 && <s-table>
          <s-table-header-row>
            <s-table-header listSlot="primary">Shopify SKU</s-table-header>
            <s-table-header>金蝶物料编码</s-table-header><s-table-header>金蝶物料名称</s-table-header><s-table-header>操作</s-table-header>
          </s-table-header-row>
          <s-table-body>{visible.slice(0, limit).map(row => <s-table-row key={row.sku}>
            <s-table-cell>{row.sku}</s-table-cell><s-table-cell>{row.code}</s-table-cell><s-table-cell>{row.name}</s-table-cell>
            <s-table-cell><s-button disabled={busy} onClick={() => {setEditing(true); setDraft(row); setError(''); setNotice('');}}>编辑</s-button></s-table-cell>
          </s-table-row>)}</s-table-body>
        </s-table>}
        {visible.length > limit && <s-button onClick={() => setLimit(limit + 25)}>显示更多（共 {visible.length} 条）</s-button>}
        {catalog && !visible.length && <s-paragraph>{search ? '没有匹配的映射。' : '店铺里还没有物料映射。'}</s-paragraph>}
        {busy && !catalog && <s-paragraph>正在读取店铺映射…</s-paragraph>}
      </s-stack>
    </s-section>}
  </>;
}
