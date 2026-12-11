import {useRef, useState} from 'preact/hooks';
import {useLocation} from 'preact-iso';
import {generateKingdeeExcel, generateNativeExcel} from '../orderExcel';
import {buildSearch, filterLabels, filterValues} from '../order-export/filters';
import MaterialMappingsPanel from './MaterialMappingsPage.jsx';
import PageTabs from './PageTabs.jsx';

const mappingsUrl = '/order-export?tab=materials';
const tabs = [
  {label: '生成 Excel', url: '/order-export'},
  {label: '物料映射（Metaobjects）', url: mappingsUrl},
];

export default function OrderExportPage({active}) {
  const {query} = useLocation();
  const showMappings = query.tab === 'materials';
  const running = useRef(false);
  const nextId = useRef(0);
  const [filters, setFilters] = useState([]);
  const [advanced, setAdvanced] = useState('');
  const [generating, setGenerating] = useState('');
  const busy = Boolean(generating);
  const [file, setFile] = useState(null);
  const [nativeFile, setNativeFile] = useState(null);
  const [message, setMessage] = useState('');

  function clearResult() {
    setFile(null);
    setNativeFile(null);
    setMessage('');
  }
  function edit(id, changes) {
    clearResult();
    setFilters(previous => previous.map(f => f.id === id ? {...f, ...changes} : f));
  }
  function addFilter() {
    clearResult();
    setFilters(previous => [...previous, {id:nextId.current++, field:'name', comparison:'', value:'', metaKey:''}]);
  }
  async function generate(kind) {
    if (running.current) return;
    running.current = true;
    setGenerating(kind);
    const saveResult = kind === 'kingdee' ? setFile : setNativeFile;
    const exportExcel = kind === 'kingdee' ? generateKingdeeExcel : generateNativeExcel;
    saveResult(null);
    setMessage('正在读取订单…');
    try {
      const result = await exportExcel(shopify, buildSearch(filters, advanced),
        (orders, rows) => setMessage(`已读取 ${orders} 笔订单、${rows} 行商品明细…`));
      saveResult(result);
      setMessage(result ? '' : '当前条件下没有可导出的订单。');
    } catch (error) {
      setMessage(`生成失败：${error instanceof Error ? error.message : '请稍后重试'}`);
    } finally {
      running.current = false;
      setGenerating('');
    }
  }

  if (!active) return null;
  return <>
    <PageTabs tabs={tabs} selected={showMappings ? mappingsUrl : '/order-export'} />
    <MaterialMappingsPanel active={showMappings} />
    {!showMappings && <>
      <s-section heading="筛选订单">
        {filters.map(f => <s-box key={f.id} padding="base" border="base" borderRadius="base">
          <s-stack gap="small">
            <s-select label="筛选字段" value={f.field} disabled={busy}
              onChange={e => edit(f.id, {field:e.currentTarget.value, value:'', comparison:'', metaKey:''})}>
              {Object.entries(filterLabels).map(([key, label]) => <s-option key={key} value={key}>{label} · {key}</s-option>)}
            </s-select>
            {f.field === 'metafields' && <s-text-field label="元字段 namespace.key" value={f.metaKey}
              placeholder="custom.channel" disabled={busy} onInput={e => edit(f.id,{metaKey:e.currentTarget.value})} />}
            <s-stack direction="inline" gap="small" alignItems="end">
              {f.field !== 'default' && !filterValues[f.field] && <s-select label="比较方式" value={f.comparison}
                disabled={busy} onChange={e => edit(f.id,{comparison:e.currentTarget.value})}>
                <s-option value="">等于或匹配</s-option><s-option value=">">大于</s-option><s-option value=">=">大于等于</s-option>
                <s-option value="<">小于</s-option><s-option value="<=">小于等于</s-option>
              </s-select>}
              {filterValues[f.field]
                ? <s-select label="筛选值" value={f.value} disabled={busy} onChange={e => edit(f.id,{value:e.currentTarget.value})}>
                    <s-option value="">请选择</s-option>
                    {filterValues[f.field].map(v => <s-option key={v} value={v}>{v}</s-option>)}
                  </s-select>
                : <s-text-field label="筛选值" value={f.value} disabled={busy}
                    placeholder={f.field.endsWith('_at') ? '2026-12-10' : undefined}
                    onInput={e => edit(f.id,{value:e.currentTarget.value})} />}
              <s-button disabled={busy} onClick={() => {clearResult(); setFilters(filters.filter(row => row.id !== f.id));}}>移除</s-button>
            </s-stack>
          </s-stack>
        </s-box>)}
        <s-button disabled={busy} onClick={addFilter}>添加条件</s-button>
        <s-text-field label="Shopify 搜索语法（可选）" value={advanced} disabled={busy}
          placeholder="financial_status:paid AND (sku:NW-STAND OR sku:NW-TRAY)"
          details="多个条件取交集。可直接输入 Shopify orders 搜索表达式；留空且未添加条件时，导出全部可读取订单。"
          onInput={e => {setAdvanced(e.currentTarget.value); clearResult();}} />
      </s-section>
      <s-section heading="生成 Excel">
        <s-paragraph>按 SKU 筛选时保留整笔订单的全部商品。</s-paragraph>
        <s-stack direction="inline" gap="base">
          <s-button variant="primary" loading={generating === 'kingdee'} disabled={busy} onClick={() => generate('kingdee')}>生成两份金蝶 Excel</s-button>
          <s-button loading={generating === 'native'} disabled={busy} onClick={() => generate('native')}>生成 Shopify 原生明细</s-button>
        </s-stack>
        {message && <s-paragraph>{message}</s-paragraph>}
      </s-section>
      {nativeFile && <s-section heading={`Shopify 原生明细 · ${nativeFile.orderCount} 笔订单，${nativeFile.rowCount} 行商品明细`}>
        <s-button href={nativeFile.native.href} download={nativeFile.native.filename}>下载 Shopify 原生明细</s-button>
        {nativeFile.unavailable.length > 0 && <s-paragraph>当前授权未开放的关联字段：{nativeFile.unavailable.join('、')}。</s-paragraph>}
      </s-section>}
      {file && <s-section heading={`金蝶下载 · ${file.orderCount} 笔订单，${file.rowCount} 行商品明细`}>
        <s-stack gap="base">
          <s-button href={file.kingdee.href} download={file.kingdee.filename}>第一笔：深圳巢匠 → 香港大象</s-button>
          <s-button href={file.kingdeeSecond.href} download={file.kingdeeSecond.filename}>第二笔：香港大象 → 巢匠 Shopify</s-button>
          {file.unmappedMaterialRows > 0 && <s-paragraph>有 {file.unmappedMaterialRows} 行缺少物料映射。请按分录备注中的 SKU 到<s-link href={mappingsUrl}>物料映射</s-link>补录，再重新生成 Excel。</s-paragraph>}
          {file.unmappedCountryOrders > 0 && <s-paragraph>有 {file.unmappedCountryOrders} 笔订单的收货国家未能匹配，请补填金蝶模板中的「国家」和「国家204」。</s-paragraph>}
          {file.missingPhoneOrders > 0 && <s-paragraph>有 {file.missingPhoneOrders} 笔订单缺少电话，请在导入前补填 BR 列。</s-paragraph>}
          {file.missingUsdPriceRows > 0 && <s-paragraph>第一笔有 {file.missingUsdPriceRows} 行缺少计算所需的美元商品金额或运费，请补填单价。</s-paragraph>}
          {file.secondMissingUsdPriceRows > 0 && <s-paragraph>第二笔有 {file.secondMissingUsdPriceRows} 行缺少美元金额，请补填对应商品或运费的单价。</s-paragraph>}
        </s-stack>
      </s-section>}
    </>}
  </>;
}
